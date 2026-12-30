#!/usr/bin/env python3
"""Cleans the launcher's store for the `jkrumm` extension.

Versions before this one had password preferences, which Tinycast keeps as
plain JSON beside its caches. The app rewrites the file whole from memory, so
edit it only while Tinycast is not running (scripts/tinycast-install.sh).

  --list-secrets        print the names it holds, one per line
  --drop-secrets        remove them, keep everything else
  --caches-over-limit   print "caches" if the file is over the limit and holds some
  --drop-caches         remove the caches entry, keep everything else

Prints key names, never values. stdlib only.
"""

import argparse
import json
import os
import sys
import tempfile
from pathlib import Path

SECRET_KEYS = ("apiToken", "netgearPassword", "victronKey")
# Every write by the extension rewrites the whole file (also read by tinycast-status.py).
STORE_LIMIT_BYTES = 500_000
STORE = Path.home() / "Library/Application Support/com.abueammar.tinycast/extension-data/jkrumm.json"


def load(path: Path):
    """The parsed store and the secret keys it holds; (None, []) without a file."""
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return None, []
    try:
        data = json.loads(text)
        preferences = data.get("preferences") or {}
        return data, [key for key in SECRET_KEYS if key in preferences]
    except (ValueError, AttributeError, TypeError):
        # No detail: a parser message can quote the file.
        sys.exit(f"tinycast-store: {path} is not the expected JSON, left as it is")


def replace(path: Path, data) -> None:
    mode = path.stat().st_mode & 0o777
    handle, temporary = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.")
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
            f.flush()
            os.fsync(f.fileno())
        os.chmod(temporary, mode)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--list-secrets", action="store_true")
    action.add_argument("--drop-secrets", action="store_true")
    action.add_argument("--caches-over-limit", action="store_true")
    action.add_argument("--drop-caches", action="store_true")
    parser.add_argument("--file", type=Path, default=STORE)
    args = parser.parse_args()

    data, found = load(args.file)
    if args.caches_over_limit:
        if data and data.get("caches") and args.file.stat().st_size > STORE_LIMIT_BYTES:
            print("caches")
        return 0
    if args.drop_caches:
        if not data or "caches" not in data:
            print("tinycast-store: no caches stored")
            return 0
        del data["caches"]
        replace(args.file, data)
        print("tinycast-store: removed the caches")
        return 0
    if args.list_secrets:
        for key in found:
            print(key)
        return 0
    if not found:
        print("tinycast-store: no secret preference stored")
        return 0
    for key in found:
        del data["preferences"][key]
    replace(args.file, data)
    print(f"tinycast-store: removed {', '.join(found)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
