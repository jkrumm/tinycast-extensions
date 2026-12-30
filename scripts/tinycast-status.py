#!/usr/bin/env python3
"""Debug readout for the `jkrumm` Tinycast extension.

Reads Tinycast's own persisted state — background command metadata,
the netgear-watchdog event log, the van sampler's state files and background
readings, the tail of the extension's own netgear.log, LocalStorage key sizes,
a deployed-vs-built sha1 check, and the store's size (exit 1 above the limit
in tinycast-store.py) — since `console.log` is compiled out of the
release app (see .claude/skills/tinycast/SKILL.md § Debugging). Never prints
`preferences` (may contain secrets).

stdlib only, run via `make status`.
"""

import hashlib
import importlib.util
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

EXTENSION_NAME = "jkrumm"
BUNDLE_ID = "com.abueammar.tinycast"
APPLE_EPOCH_OFFSET_SECONDS = 978307200  # 2001-01-01T00:00:00Z, unix seconds
WATCHDOG_LOG_LIMIT = 60

APP_SUPPORT = Path.home() / "Library" / "Application Support" / BUNDLE_ID
COMMANDS_FILE = APP_SUPPORT / "extension-commands.json"
DATA_FILE = APP_SUPPORT / "extension-data" / f"{EXTENSION_NAME}.json"
NETGEAR_LOG = APP_SUPPORT / "extension-support" / EXTENSION_NAME / "netgear.log"
NETGEAR_LOG_TAIL = 25
VAN_DIR = Path(os.environ.get("VAN_SAMPLER_DIR") or Path.home() / ".local/state/van-sampler")
VAN_LOG = Path(os.environ.get("VAN_SUPPORT_DIR") or VAN_DIR) / "van-log.jsonl"
VAN_LOG_TAIL = 5
INSTALLED_EXT_DIR = APP_SUPPORT / "extensions" / EXTENSION_NAME
REPO_ROOT = Path(__file__).resolve().parent.parent
BUILD_DIR = REPO_ROOT / "extension" / "build"


def store_limit_bytes() -> int:
    sys.dont_write_bytecode = True
    path = Path(__file__).with_name("tinycast-store.py")
    spec = importlib.util.spec_from_file_location("tinycast_store", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.STORE_LIMIT_BYTES


def print_store_size(data: dict) -> bool:
    """False when the store is over the limit. Prints names and sizes, never values."""
    print()
    print("== Store size ==")
    if not DATA_FILE.exists():
        print("  no store yet")
        return True
    size = DATA_FILE.stat().st_size
    limit = store_limit_bytes()
    print(f"  {size} bytes (limit {limit})")
    if size <= limit:
        return True
    entries = [
        (raw_value_size(value), f"{section}/{name}")
        for section, values in data.items()
        if isinstance(values, dict)
        for name, value in values.items()
    ]
    print("  OVER THE LIMIT, largest entries (make deploy drops the caches):")
    for entry_size, name in sorted(entries, reverse=True)[:5]:
        print(f"    {name}: {entry_size} bytes")
    return False


def apple_epoch_to_local(seconds: float) -> str:
    unix_seconds = seconds + APPLE_EPOCH_OFFSET_SECONDS
    return (
        datetime.fromtimestamp(unix_seconds, tz=timezone.utc)
        .astimezone()
        .strftime("%Y-%m-%d %H:%M:%S")
    )


def unix_ms_to_local(ms: float) -> str:
    return (
        datetime.fromtimestamp(ms / 1000, tz=timezone.utc)
        .astimezone()
        .strftime("%Y-%m-%d %H:%M:%S")
    )


def load_json(path: Path):
    if not path.exists():
        return None
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def unwrap_local_storage_value(raw):
    """LocalStorage values are sometimes wrapped as {"string":{"_0":"<json>"}}
    (a Swift enum's JSON encoding) and sometimes stored raw. Return the
    decoded JSON value, or the raw string if it doesn't parse."""
    value = raw
    if isinstance(value, dict) and "string" in value:
        inner = value["string"]
        if isinstance(inner, dict) and "_0" in inner:
            value = inner["_0"]
    if isinstance(value, str):
        try:
            return json.loads(value)
        except json.JSONDecodeError:
            return value
    return value


def raw_value_size(raw) -> int:
    """Byte size of the value as Tinycast persists it, before unwrapping."""
    return len(json.dumps(raw, ensure_ascii=False).encode("utf-8"))


def print_command_metadata():
    print("== Command metadata (extension-commands.json) ==")
    data = load_json(COMMANDS_FILE)
    commands = (data or {}).get(EXTENSION_NAME)
    if not commands:
        print(f"  no entries for extension '{EXTENSION_NAME}'")
        return
    for name, meta in sorted(commands.items()):
        last_run = meta.get("lastRun")
        last_run_str = apple_epoch_to_local(last_run) if last_run else "never"
        background = "on" if meta.get("backgroundEnabled") else "off"
        print(f"  {name}")
        print(f"    subtitle:            {meta.get('subtitle', '—')}")
        print(f"    background refresh:  {background}")
        print(f"    last run:            {last_run_str}")
        print(f"    consecutiveFailures: {meta.get('consecutiveFailures', 0)}")
        print(f"    lastError:           {meta.get('lastError') or '—'}")


WATCHDOG_DIR = Path.home() / ".local/state/netgear-watchdog"


def print_watchdog_events():
    print()
    print("== netgear-watchdog log (newest first, routine ticks collapsed) ==")
    state_file = WATCHDOG_DIR / "state.json"
    if not state_file.exists():
        print(f"  no {state_file} yet — `make watchdog-setup`, then `make watchdog-status`")
        return
    try:
        storage = json.loads(state_file.read_text())
    except (OSError, ValueError):
        print("  unreadable state.json, skipping")
        return
    if not isinstance(storage, dict):
        print("  unexpected shape, skipping")
        return
    storage["enabled"] = not (WATCHDOG_DIR / "paused").exists()
    print(f"  enabled: {storage.get('enabled')}")
    print(f"  state:   {json.dumps(storage.get('state', {}))}")
    counts = storage.get("counts") or {}
    if storage.get("since"):
        summary = " · ".join(f"{k} {v}" for k, v in sorted(counts.items()))
        print(f"  since:   {unix_ms_to_local(storage['since'])} — {summary}")
    events = storage.get("events", [])[:WATCHDOG_LOG_LIMIT]
    if not events:
        print("  no events logged yet")
        return
    for event in events:
        at = event.get("at")
        when = unix_ms_to_local(at) if at else "?"
        if event.get("firstAt"):
            when = f"{unix_ms_to_local(event['firstAt'])} – {when[-8:]}"
        times = f" ×{event['count']}" if event.get("count") else ""
        kind = f"{event.get('kind', '?')}{times}"
        print(f"  {when}  {kind:<15} {event.get('message', '')}")


def print_van_sampler():
    print()
    print("== van-sampler (launchd; state files in ~/.local/state/van-sampler) ==")
    state_file = VAN_DIR / "sampler.json"
    if not state_file.exists():
        print(f"  no {state_file} yet — the launchd job has not run")
        return
    try:
        state = json.loads(state_file.read_text())
    except (OSError, ValueError):
        print("  unreadable sampler.json, skipping")
        return
    if not isinstance(state, dict):
        print("  unexpected shape, skipping")
        return
    print(f"  paused:        {(VAN_DIR / 'paused').exists()}")
    last_run = state.get("lastRunAt")
    print(f"  last run:      {unix_ms_to_local(last_run) if last_run else 'never'}")
    print(f"  last result:   {json.dumps(state.get('lastResult'))}")
    print(f"  last trends:   {json.dumps(state.get('lastTrends'))}")
    print(f"  state mtime:   {unix_ms_to_local(state_file.stat().st_mtime * 1000)}")
    for name in ("van-history.json", "victron-history.json"):
        path = VAN_DIR / name
        size = f"{path.stat().st_size} bytes" if path.exists() else "missing"
        print(f"  {name}: {size}")
    store_log = VAN_LOG.parent / "van-store.log"
    if store_log.exists():
        tail = store_log.read_text(encoding="utf-8", errors="replace").splitlines()[-VAN_LOG_TAIL:]
        print("  van-store.log (moved-aside files):")
        for line in tail:
            print(f"    {line}")
    if not VAN_LOG.exists():
        return
    lines = []
    for line in VAN_LOG.read_text(encoding="utf-8", errors="replace").splitlines():
        try:
            entry = json.loads(line)
        except ValueError:
            continue
        if entry.get("source") == "background":
            lines.append(entry)
    print(f"  background readings (last {VAN_LOG_TAIL} of {len(lines)}, newest last):")
    for entry in lines[-VAN_LOG_TAIL:]:
        ective = entry.get("ective") or {}
        print(f"    {unix_ms_to_local(entry['t'])}  SoC {ective.get('soc')} %  {ective.get('currentA')} A")


def print_netgear_log():
    print()
    print(f"== netgear.log (last {NETGEAR_LOG_TAIL} lines, newest last) ==")
    if not NETGEAR_LOG.exists():
        print(f"  no log yet ({NETGEAR_LOG})")
        return
    lines = NETGEAR_LOG.read_text(encoding="utf-8", errors="replace").splitlines()
    if not lines:
        print("  empty")
        return
    for line in lines[-NETGEAR_LOG_TAIL:]:
        print(f"  {line}")


def print_local_storage_sizes(local_storage: dict):
    print()
    print("== LocalStorage key sizes ==")
    if not local_storage:
        print("  (empty)")
        return
    for key, raw in sorted(local_storage.items()):
        size = raw_value_size(raw)
        print(f"  {key}: {size} bytes")


def print_speed_test_history_count(local_storage: dict):
    print()
    print("== speed-test history ==")
    raw = local_storage.get("speed-test-history")
    if raw is None:
        print("  no history yet")
        return
    history = unwrap_local_storage_value(raw)
    count = len(history) if isinstance(history, list) else "?"
    print(f"  entries: {count}")


def sha1_of(path: Path) -> str:
    return hashlib.sha1(path.read_bytes()).hexdigest()


def print_deploy_check():
    print()
    print("== Deployed vs built (extension/build/*.js) ==")
    if not BUILD_DIR.exists():
        print(f"  not built yet — run 'make build' ({BUILD_DIR} missing)")
        return
    if not INSTALLED_EXT_DIR.exists():
        print(f"  not installed yet — {INSTALLED_EXT_DIR} missing")
        return

    built_js = sorted(BUILD_DIR.glob("*.js"))
    if not built_js:
        print("  no built .js files found")
        return

    stale = False
    for built_file in built_js:
        installed_file = INSTALLED_EXT_DIR / built_file.name
        if not installed_file.exists():
            print(f"  missing installed copy of {built_file.name}")
            stale = True
            continue
        if sha1_of(built_file) != sha1_of(installed_file):
            print(f"  sha1 mismatch: {built_file.name}")
            stale = True

    if stale:
        print("  deployed: STALE (run make deploy)")
    else:
        print("  deployed: up to date")


def main() -> int:
    print_command_metadata()

    data = load_json(DATA_FILE) or {}
    local_storage = data.get("localStorage", {})
    print_watchdog_events()
    print_van_sampler()
    print_netgear_log()
    print_local_storage_sizes(local_storage)
    print_speed_test_history_count(local_storage)
    print_deploy_check()
    return 0 if print_store_size(data) else 1


if __name__ == "__main__":
    sys.exit(main())
