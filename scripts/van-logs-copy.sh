#!/usr/bin/env bash
# One-time copy of the van's capture and trend logs out of the launcher's support folders into
# ~/.local/state/van-sampler, run by `make deploy` before the code that reads them there lands.
# Both source folders are only read. Each is also copied to archive/<launcher>/ there; the archive is
# written last, and once it exists this script does nothing.
set -euo pipefail

target="$HOME/.local/state/van-sampler"
archive="$target/archive"
launchers=(com.abueammar.tinycast com.tinycast.app.beta)
files=(van-log.jsonl van-trends.jsonl)
source_of() { echo "$HOME/Library/Application Support/$1/extension-support/jkrumm/$2"; }
die() { echo "van-logs-copy: $*" >&2; exit 1; }
sha() { shasum -a 256 "$1" | cut -d' ' -f1; }

[ ! -e "$archive" ] || exit 0

found=0
for launcher in "${launchers[@]}"; do
  dir="$(dirname "$(source_of "$launcher" x)")"
  [ -d "$dir" ] || continue
  ls "$dir" >/dev/null || die "cannot read $dir"
  for name in "${files[@]}"; do
    [ ! -f "$dir/$name" ] || found=1
  done
done
if [ "$found" = 0 ]; then
  echo "van-logs-copy: no van logs in a launcher support folder, nothing to copy"
  exit 0
fi

if launchctl print "gui/$(id -u)/com.jkrumm.van-sampler" >/dev/null 2>&1; then
  die "the van sampler is loaded and writes these logs: make van-sampler-teardown, deploy, make van-sampler-setup"
fi

# The time of the last line that has one ("t", or "readAt" in the trends log); 0 for an empty file.
last_time() {
  [ -s "$1" ] || { echo 0; return; }
  local time
  time="$(sed -nE 's/^\{"(t|readAt)":([0-9]+).*/\2/p' "$1" | tail -n 1)"
  [ -n "$time" ] || die "no line with a time in $1"
  echo "$time"
}

# Copy to a temporary file beside the destination, compare the checksum, rename.
place() {
  local from="$1" to="$2" tmp
  tmp="$(dirname "$to")/.$(basename "$to").copy"
  cp -p "$from" "$tmp"
  [ "$(sha "$from")" = "$(sha "$tmp")" ] || die "checksum mismatch copying $from to $to"
  mv "$tmp" "$to"
}

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$target"

for name in "${files[@]}"; do
  newest="" newest_time=-1
  for launcher in "${launchers[@]}"; do
    from="$(source_of "$launcher" "$name")"
    [ -f "$from" ] || continue
    time="$(last_time "$from")"
    if [ "$time" -gt "$newest_time" ]; then
      newest="$from" newest_time="$time"
    fi
  done
  [ -n "$newest" ] || continue
  to="$target/$name"
  if [ -f "$to" ]; then
    # The new code already wrote here (a sampler run from a pulled checkout), or an earlier run was
    # cut: the source's lines first, then the target's own, no line twice.
    awk 'NR == FNR { seen[$0]; print; next } !($0 in seen)' "$newest" "$to" >"$work/$name"
    ! cmp -s "$work/$name" "$to" || continue
    place "$work/$name" "$to"
  else
    place "$newest" "$to"
  fi
  echo "van-logs-copy: $to, $(wc -l <"$to" | tr -d ' ') lines from $newest"
done

# Built aside and renamed: an archive that exists is complete.
for launcher in "${launchers[@]}"; do
  for name in "${files[@]}"; do
    from="$(source_of "$launcher" "$name")"
    [ -f "$from" ] || continue
    mkdir -p "$archive.partial/$launcher"
    place "$from" "$archive.partial/$launcher/$name"
  done
done
mv "$archive.partial" "$archive"
echo "van-logs-copy: originals archived in $archive"
