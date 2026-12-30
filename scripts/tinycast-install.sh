#!/usr/bin/env bash
# The install half of `make deploy`: copy the build into Tinycast's installed extension, drop the
# password preferences an older version left in its store, and drop its caches when the store is over
# its size limit. Tinycast rewrites that store whole from memory, so it is edited only while the app
# is gone, and one quit serves those and a changed manifest.
set -euo pipefail

build="$1"
installed="$HOME/Library/Application Support/com.abueammar.tinycast/extensions/jkrumm"
store_script="$(cd "$(dirname "$0")" && pwd)/tinycast-store.py"
service=tinycast-extensions
die() { echo "tinycast-install: $*" >&2; exit 1; }

[ -d "$installed" ] || die "not installed yet: add $build once via Settings → Extensions → Add from folder"

# The Keychain is the only place left for these: nothing is removed before all three are there.
# No -w, so no value is read. 44 is "no such item".
for key in apiToken netgearPassword victronKey; do
  status=0
  security find-generic-password -s "$service" -a "$key" >/dev/null 2>&1 || status=$?
  case $status in
    0) ;;
    44) die "the Keychain has no $key (service $service): run make secrets, nothing was changed" ;;
    *) die "cannot read the Keychain entry $key (security exit $status), nothing was changed" ;;
  esac
done

# Before the new code lands: it reads the van logs from the state dir, not the support folder
"$(dirname "$store_script")/van-logs-copy.sh"

held="$(python3 "$store_script" --list-secrets)" || die "cannot read Tinycast's store, nothing was changed"
bloated="$(python3 "$store_script" --caches-over-limit)" || die "cannot read Tinycast's store, nothing was changed"
manifest_changed=0
cmp -s "$build/package.json" "$installed/package.json" || manifest_changed=1

# 0 running, 1 not running, anything else: unknown
running() {
  local status=0
  pgrep -x Tinycast >/dev/null || status=$?
  [ "$status" -le 1 ] || die "cannot tell whether Tinycast is running (pgrep exit $status)"
  return "$status"
}

if { [ -n "$held$bloated" ] || [ "$manifest_changed" = 1 ]; } && running; then
  echo "tinycast-install: quitting Tinycast"
  osascript -e 'quit app "Tinycast"'
  # From here on every exit reopens it, also a failed copy. `open` does nothing to an app that is
  # still on its way out, so a late quit is waited for first (up to two more minutes).
  reopen() {
    local tries=0
    while pgrep -x Tinycast >/dev/null && [ "$tries" -lt 120 ]; do
      tries=$((tries + 1))
      sleep 1
    done
    open -g -a Tinycast
  }
  trap reopen EXIT
  tries=0
  while running; do
    tries=$((tries + 1))
    [ "$tries" -le 30 ] || die "Tinycast is still running, nothing was changed"
    sleep 1
  done
fi

[ -z "$held" ] || python3 "$store_script" --drop-secrets
[ -z "$bloated" ] || python3 "$store_script" --drop-caches
rsync -a --delete --exclude '*.map' "$build/" "$installed/"
echo "Deployed to $installed"
