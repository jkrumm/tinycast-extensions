# Van Power

Read this before changing `extension/src/van/`, `extension/helpers/van-ble/`, `extension/scripts/van-*.ts` or the van-sampler job. The Bluetooth write allowlist comes first because a wrong write destroys data on the charger.

## Bluetooth write allowlist

**Victron history is read-only, enforced in code.** `van-ble --victron-history`
may only write: the init bytes in § Victron on-device history, the keep-alive (vreg 0x93 exactly), the
Control credit `f9 <n>`, and GET (opcode `05`, instance 3) for vregs
`0x104F…0x106E`. `victronWriteAllowed` in `main.swift` is the allowlist and
`HistoryReader.safeWrite` the only `writeValue` call site — any other frame
aborts the session with `victron-unsafe-write-blocked`. **Never send opcode
`06` for any other vreg, and never `0x1030` (clear history — it wipes the
charger's 30 days irrecoverably).** `--selftest` (run by `make helper` /
`make check`) asserts the allowlist accepts exactly the above and rejects
`0x1030`, neighbouring vregs and other setValues. Widening it is a deliberate,
reviewed edit with a matching selftest case, never a workaround.

**The one extra write: the trends request.** `van-ble --victron-trends` and `--victron-all`
(only the modes that read trends, `victronWriteAllowed(…, trends: true)`) additionally allows GET for
`0xEC5D`, `0xEC4A…0xEC59`, `0xEC5A`, `0xEC5F` and exactly one setValues:
instance 3, vreg `0xEC5B`, bstr of exactly 6 bytes (`trend < 8`, `1…56`
samples) — VictronConnect's own request for stored trends (`vregs.json`:
"SET vreg to send parameters and retrieve data"; the app sends it for every
trends view). Its payload is a query, not a value: trend index, time reference,
sample count. Safe by use (the app issues it constantly on every user's
charger), not by device source. Still blocked and selftested: `0xEC5C` (trends
clear — wipes the store), `0xEC63`/`0xEC64` (lists), `0xEC5F` set (the app
sets the time tuple once per device boot; we never do), `0x1030`, every other
setValues, other opcodes and instances, and a trend request in any other mode.

`van-ble --victron-probe <vregs>` is a debugging mode: it may additionally send GETs for exactly the
vregs named on the command line, never `0x1030`.

## The helper

Two BLE devices read by one native helper,
`extension/helpers/van-ble/main.swift` (Foundation + CoreBluetooth +
CommonCrypto, built by `make helper` into the gitignored
`extension/assets/van-ble`) and spawned by `van/run.ts` via
`child_process.spawn(path.join(environment.assetsPath, "van-ble"))`. **In the
Van Power view, Tinycast is the TCC-responsible process** — it carries
`NSBluetoothAlwaysUsageDescription` and the user's Bluetooth grant — so that
helper is a bare binary. The **launchd sampler** (below) runs a *separately
signed* copy with the usage description embedded (`helpers/van-ble/Info.plist`,
`-sectcreate __TEXT __info_plist`) as the launchd *program*, so the grant is
attributed to it and Tinycast need not run (the spike passed on 2026-10-16);
research, spike and the `.app` fallback: `docs/van-sampler-tcc.md`. `--supervise -- <cmd>` (spawn as a
child, never `exec`) and `--tcc-probe` exist only for that. It is transport +
AES decrypt only; all field parsing is pure TS in `van/parse.ts`. Contract:
optional Victron key (32 hex chars) on **stdin** (never argv), scans ≤10 s,
exits as soon as it has both, prints ONE JSON line
(`{battery, victron, errors[]}`), exit 0 even when a device is missing
(`bluetooth-off`/`bluetooth-unauthorized` return promptly), hard 15 s
deadline (a battery connected only at the end of the scan gets 15 s from there). `--selftest` checks AES-CTR against a victron-ble test vector and
the Ective CRC/reassembly against a syssi frame.

## Ective battery

**Ective LiFePO4** (Topband BMS v1; verified against
syssi/esphome-topband-bms, Apache-2.0): advertised name `NWJ…` or service
`FFE0` (an `NWJ` name is connected at once; a device that only shows `FFE0` when the 10 s scan ends without one. Two `NWJ` batteries in range: the first wins); connect, notify on characteristic `FFE4`, no auth, no writes. The
BMS pushes a 113-byte frame (SOF `0x5E`/`0x83`/`0xB0` + 112 ASCII hex chars
→ 56 bytes, CRC = sum(d[0..53]) big-endian in d[54..55]) in arbitrary
chunks; the helper reassembles and CRC-checks, then disconnects. **The
phone app may hold the only connection** — a failed connect surfaces as
"close the phone app".

## Victron advertisement

**Victron SmartSolar** (verified against keshavdv/victron-ble): passive —
the Instant Readout manufacturer-data advertisement (company `0x02E1`,
record `0x10`, readout type `0x01` = solar charger), AES-128-CTR with the
little-endian counter block from the IV, key-check byte = key[0]. Needs the
per-device Instant Readout key (`victronKey`). A charger that key does not
open (a neighbour's) does not end the search: it is reported only when no
matching one was heard by the end of the scan. The connected history session
picks the same way: it gets the key on stdin, connects the first charger the
key opens at once, and otherwise the first one heard when the scan ends (with
no key: the first one heard, at once).

## Readings

**Readings** come from opening Van Power and from the pausable background
sampler (below); each appends one sample to the file store's `van-history.json`
(72 h, samples closer than 2 min dedupe) through the one shared
`readAndPersist(source)` in `van/load.ts`. Charts (SoC; solar W vs battery
A) draw only with ≥6 samples in the window, otherwise they are omitted
silently. The hub tile shows the last stored sample and never runs BLE; past an hour the sample's age
replaces the amps.

## Background sampler

**Background sampler** (launchd `com.jkrumm.van-sampler`, 15 min, wrapped
in `jobrun`; `extension/scripts/van-sampler.ts` → `van/sampler-runner.ts`;
`launchd/com.jkrumm.van-sampler.plist.tmpl`; program = signed `van-ble
--supervise`, built by `make van-sampler-build`; **gated**: `make
van-sampler-setup` refuses until `make van-sampler-spike` has passed for the
installed binary). It moved out of Tinycast (where it ran only with no view
open and died with the app).
State is files in
`~/.local/state/van-sampler/` (`VAN_SAMPLER_DIR`) shared with the view
(`van/store.ts`, atomic tmp+rename): `sampler.json` (daemon), `paused`
(view's flag), `van-history.json` (72 h ring, both append),
`victron-history.json` (cache, both). The capture/trend logs and
`van-store.log` are in the same directory (`VAN_SUPPORT_DIR` overrides it). The helper path is
`VAN_BLE_BIN` (set by the plist). Each run is
the same **live read only** as an open (Ective frame + Victron Instant
Readout advert via `readVan`; the live read itself never opens the connected
Victron GATT session — the trends top-up below is a separate step after it),
persisted exactly like an open — a
`van-history` sample plus a `van-log.jsonl` capture line with `source:
"background"` and `estimateReason: "background"` (no Victron read, so no live
estimate). The Victron key is resolved **Keychain-only**
(`lib/secrets.ts` `KeychainOnlyRunner`): a missing entry means no solar
decode until `make secrets`, never a 1Password biometric prompt nobody can
answer. Nothing found is an outcome, not an error: no sample, no log line,
status word "Van not in range" / "Phone app holds the battery"
(BMS `battery-connect-failed`) / "Bluetooth off" / "83 % · 12:40" /
"Paused" (printed on stdout and kept in `sampler.json`; a failed read is
"Read failed", the run still exits 0 — only a crash is red to `jobrun`).
**Pause / Resume**: the `paused` flag file plus `sampler.json` `{ lastRunAt,
lastResult, lastAlert }` (default active; `van/sampler.ts` pure,
`sampler-storage.ts` glue); Van Power's **Pause / Resume Background Sampling** action flips it and
one quiet line says "Background sampling every 15 min · last 12:40" or
"paused" — a paused run returns at once, so pausing for a month costs
nothing. **Low-battery alert**: a reading at or below 30 % or 15 % posts one
macOS notification (`lib/notify.ts`, `osascript display notification` via
callback-style `execFile`, never throws: "Van battery 28 % — stop charging
devices from the van"); a threshold is latched once reported and re-armed
only after the charge is ≥ 5 points above it (`alertStep`); a reading that
jumps through both reports the lower; a notification macOS does not take is not latched (`van-store.log` gets a line) and the next low reading posts it again. **Trends top-up**: the charge-current
trend (what the consumption needs) only grows through the connected GATT
session, so after the live read, when the charger's advert was heard, the
Ective frame was read (a closed-lid Mac's ~2 s DarkWakes hear only the advert
and froze 4 of 6 top-ups mid-session) and the
cache's `updatedAt` is over 3 h old (and was set by a foreground read at
least once — pairing happens there, never unattended), the run calls the same
`loadVictronHistory` an open does (`--victron-all --since`, history only if
`victronHistoryDue`; merge, cache, `van-trends.jsonl` and the `victronRead`
start/done/failed lines all come with it; ~9–25 s, no new BLE write, the
helper allowlist untouched). Sampler state adds `lastTrendsAttemptAt` (saved
*before* the read, so a run killed mid-session still counts: one
attempt per 3 h, a failure included), `lastTrends { at, outcome: ok | failed
| pairing, detail }` and `trendsBackoffUntil` (a `victron-pairing-timeout` /
`-failed` backs off 24 h so the macOS pairing dialog never appears
unattended). `make van-sampler-check` prints `lastTrends`. The first
notification may need
allowing under System Settings → Notifications → Script Editor. Constraints:
`jobrun --timeout 420` bounds a run (the helper's own read deadline, at most 25 s,
fits; the top-up's guard is 200 s); a view open and the daemon may scan at
the same time (two writers on the store, last rename wins; the connected
Victron session is exclusive, so a clash costs one top-up). **Install** (the
MacBook, logged in): `make van-sampler-spike`, then `make van-sampler-setup`;
`make van-sampler-status` / `van-sampler-teardown`. The charge chart draws a dot per reading
only up to 30 readings, then one per 2 h plus the latest.

## Victron on-device history

**Victron on-device history** (`van-ble --victron-history`, key on stdin only to pick the charger;
parsed by `van/victron-history.ts`; Van Power reads it through
`runVictronAll()` in the same session as the trends): the charger's own 30 daily
records over a **connected GATT session** — a different protocol from the advert. Sources:
patlux/ve-smart-telemetry (decompiled VictronConnect, live-tested) + the
BlueSolar HEX protocol PDF Rev 18 § History data. Service
`306b0001-b081-4037-83dc-e59fcc3cdfd0`, chars `…0002` Control, `…0003`
LastData, `…0004` Data (notify on all three). Sequence: read Control →
write Control `fa 80 ff`, `f9 80` → LastData `01`, `03 00`, keep-alive
`06 00 82 18 93 42 10 27` (instance 0, vreg 0x93 = 10 s; repeated every 3 s)
→ `03 01`, `03 03` → ~1 s drain → GET `05 03 81 19 <vreg>` for 0x104F
(total; byte 18 = days available) and 0x1050 + N for N < days available
(0x1050 = today). Inbound: Data (0004) chunks concatenate, a LastData
(0003) chunk ends the frame; the CBOR-ish stream is read for
`08 <inst> <vreg> 58 22 <34 B>` Value records (acks `07`, instance-0
keep-alive echoes ignored); after 65 inbound chunks the helper writes
Control `f9 <n>`. Deadlines: scan ≤10 s, connect 15 s, **60 s for the
first encrypted access** (the Victron PIN — 1Password "Solar Camper
Victron" — is entered once in macOS' own passkey dialog; CoreBluetooth has
no pairing API), then 45 s of reads; the TS side only has a 150 s hang
guard. Output: `{victronHistory: {totalHex, days: [{vreg, hex}]} | null,
errors[]}`; errors `victron-not-found`, `victron-connect-failed` (the phone
app may hold the one connection), `victron-pairing-timeout`,
`victron-pairing-failed` (e.g. the first run, before pairing completed),
`victron-service-missing`, `victron-total-unreadable`,
`victron-reply-timeout`, `victron-history-timeout`, `victron-disconnected`,
`victron-write-failed`, `victron-unsafe-write-blocked`; diagnostics go to
stderr. Layout (little-endian, unsigned): day record 34 B — yield u32 ×0.01
kWh @1, consumed u32 @5 (0xFFFFFFFF = n/a → `null`), batt V max/min u16
×0.01 @9/@11, errors u8×4 @14, bulk/absorption/float min u16 @18/20/22,
max power u32 W @24, max batt A u16 ×0.1 @28, max PV V u16 ×0.01 @30, day
seq u16 @32; total 34 B (firmware ≥ 1.17; 19 B on 1.16) — errors @2–5, user
yield u32 @6, system yield u32 @10, PV V max u16 @14, batt V max u16 @16,
days available u8 @18, batt V min u16 @19. Live-verified 2026-10-05: 30 days.

## Victron stored trends

**Victron stored trends** (`van-ble --victron-trends`, same connected
session and init as the history; decoded by `van/victron-trends.ts`; ~15 s for the full 72 h stitch. **`--victron-all`**
= the daily history AND the trends in one session (one connect/pairing
check, ~22 s), output `{victronHistory, victronTrendsRaw, errors}`, a failed
part is null + an error code and the other survives; `runVictronAll()` →
`{history, trends, errors}`). **Incremental:** `--since <unixMs>` plans
requests only for samples newer than that instant (minus one step of
overlap, via the anchor), `--skip-history` drops the daily history
(`victronHistory: null`); `runVictronAll({sinceMs, history})`, then
`mergeTrends(cached, fresh, nowMs)` (dedupe by slot — closer than half the
finer step — finer step wins, tie → fresh, 72 h trim). A 1 h refresh is 22
pushes ≈ 8.6 s (12.8 s with history) vs 21 s for the full run): the 30-minute samples the
BLE module keeps for ~45 days. Source: VictronConnect 6.43's shared
`vregs.json` + `TrendsManager` (static analysis of the official Linux
AppImage, nothing run), verified live. **`0xEC20` is not trends** (it is the
BLE-network receive list). GET `0xEC5D` (16 B = 8 × u16 trend vregs; here
`EC89 EDBB EC8A EC88 ED8D ED8F` = output A, PV V, PV W, batt °C, batt V,
batt A), `0xEC4A+i` config (byte 0 subtrends, byte 1 max samples per push =
56 for 8-bit / 28 for 16-bit trends, then u16 sample-count / u16 step pairs:
(120,1) (239,30) (288,300) (2160,1800)), `0xEC52+i` time refs (4 × u32, the
newest ref of each subtrend), `0xEC5A` (u32 device clock, +1 per second),
`0xEC5F` (time tuple, unused). Then per trend the push request, setValues on
instance 3 `0xEC5B`: `06 03 82 19 ec 5b 46 <trend u8><timeRef u32 LE><n u8>`.
Reply (a Value record on `0xEC5B`, ~90 ms): `<trend u8><ref u32><n u8><step
u16><n samples>`, 1 byte (8-bit trends) or 2 bytes each, **newest first**:
sample i is at `ref − i·step`; the device aligns `ref` up to the step grid
and picks the subtrend from the timeRef's age. Invalid: `0xFF` (un8), `0x7F`
(sn8), `0xFFFF`/`0x7FFF`. Scales: V/100, batt A/10, PV W/1. The helper plans
requests from the config and time refs: per trend subtrends 3, 2, 1, each
walking back from its newest ref by `maxPush × step` until 72 h before the
anchor (a trend whose first reply is all "not available" is skipped) and prints raw hex + anchor
(`{victronTrendsRaw: {anchor, supportedHex, configsHex, timeRefsHex, pushes,
…} | null, errors[]}`); `victron-trends.ts` decodes it to `{anchor,
trends: [{vreg, segments, samples: [{t unix ms, v | null}]}]}`. **Clock:**
the device clock drifts against wall time (its 0xEC5F tuple extrapolates days
off), so times are anchored to the last `0xEC5A` read paired with the Mac's
`Date()` at the reply — never the tuple; the clock ticks 1 Hz, so only a
sub-percent rate error remains. **Cascade:** each subtrend holds what the
previous one aged out, so subtrend 3 (30 min) ends ~26 h before now;
subtrend 2 (5 min, 288 samples) covers ~2–26 h ago, subtrend 1 (30 s)
the last 2 h. `decodeTrends` stitches them: 30 s averaged to 5 min
(incomplete old buckets dropped), the finest data wins in overlaps, result
`{vreg, segments: [{stepS, fromMs, toMs, count}], samples}` time-sorted over
the last 72 h (live: 404 samples, 92 × 1800 s + 312 × 300 s, one 5-minute
hole at the 3→2 seam). Live-verified 2026-10-05.

## How Van Power uses the cache

**How Van Power uses it** (`van-power.tsx`, `van/load.ts`): the cache is
painted **first**. `loadVictronCache()` reads the file store (`victron-history.json`,
one key: `{attemptedAt, ok, updatedAt, historyAt, history, trends}`) on the
first frame — charts and bars appear at once, with one quiet line
("Victron data updated 12 min ago · reading Victron…") — and a second
`useCachedPromise` then runs `loadVictronHistory()` **only after the live read
finished** (`execute: liveDone`: the connected session blocks the charger's
advert, so they never overlap; Refresh does the live read at once and is
refused with a toast while the Victron session runs). **Every open** tops the
cache up: `runVictronAll({ sinceMs, history })` (`van-ble --victron-all
--since …`, one ~10–25 s session) fetches only trend samples newer than the
cache's lagging series, `mergeTrends` (victron-trends.ts) merges them in, and
the 30-day daily history is skipped unless it is missing, from a previous
local day or over an hour old (`victronHistoryDue`). The cache keeps just PV
power and battery voltage at native 5/30-minute resolution (`compactTrends`,
~40 KB), trimmed to 72 h. A **partial result is used**, a part a read missed
keeps its older value, and a failed read keeps the cache, leaves `updatedAt`
alone and shows at most one muted `Victron history unavailable (…)` line
(retried on the next open). Ages in that section are told against the clock, not the last live read. The first-ever read can take ~2 min behind
macOS' pairing dialog.

## The 3-day headline

**The 3-day headline** (`van/heroes.ts` `chargeChartImage`) is two charts
stacked in one image (`heroRows`) that share the x axis, a fixed 72 h window,
weekday labels at the local midnights and the **night shading** from
`van/sun.ts` (pure NOAA solar-position equations, unit-tested; place
**estimated, never configured**: latitude 45° N, longitude from the Mac's UTC
offset — good to about an hour). **Battery %** is on top, in the green
gradient style (0–100, 20 % low line, min/max/last chips): the line is an
**estimate** from `van/soc-estimate.ts`, our own Ective readings are bare
solid dots on it, and the legend says so ("estimated from charge/discharge, ●
measured"). **Solar W** (the PV-power trend, a dense yellow area) is below.
The voltage itself only appears in the panel's sub line.

## SoC estimator

**`van/soc-estimate.ts`** (pure, unit-tested) is **coulomb counting
anchored to the readings** — voltage is *not* converted to a percentage
(a LiFePO4 curve is flat from ~20 to ~90 % and a published voltage table did
not fit this pack). It integrates `dSoC/dt = (chargerA(t) − L) / capacity`
(`capacityAh` from the BMS, 100 when unknown), where `chargerA` is the
Victron's battery-current trend (0xED8F, ≥ 0 into the pack, 0 while it
sleeps at night). **The house load L is derived per interval from the energy
balance between consecutive anchors, never from an instantaneous current**
(the BMS's current at a reading is a laptop or power bank that happened to be
on; the first real night — 82 % → 54 % in 8.2 h with the charger asleep —
was 3.2 A on average while the readings said −4.9 A and −1.2 A):
`L_i = (∫chargerA dt − ΔSoC · capacity / 100) / Δt`, ≥ 0, used inside that
interval so the curve hits both anchors by construction. Anchors are every
reading and the ends of every **confirmed full** (charger voltage ≥ 13.9 V,
awake — a sleeping charger holds its last voltage — and the current tapered
below 0.03 C; the stretch is pinned to 100 %, a reading within 2 h wins).
Intervals under 2 h (two readings minutes apart) or inside one full are
"unreliable" and borrow the typical load; **before the first / after the last
anchor the typical load carries on — the median of ALL reliable intervals of
the last ~3 days, not the nearest one** (a quiet 0.5 A evening predicted
93.8 % for the next morning where the BMS said 73 %); with no reliable
interval at all the fallback is the median of the instantaneous (charger −
BMS) currents, then 0.6 A. A leftover (L clamped at 0, or the
integration clamped at 0/100) is spread linearly so both anchors are always
exact; everything is clamped to 0–100. Output `{t, soc, kind:
"measured"|"estimated"}[]`; no charger trend → only the readings; with no
trend but ≥ 6 readings the chart is the plain measured line. Free
integration far from a reading drifts: where it has to clamp at 0 or 100 the
estimate there is not to be trusted. The cache keeps PV power, battery V and
A (and PV V when pushed); a cache without the current is read in full once.
Readings exist only because the command was opened or the background sampler
ran (never a Victron GATT session in the background). Below the charts, "Solar yield · last 14 days" (daily
bars, weekday over day number, only the best day labelled, subtle dashed
average over complete days, 30-day total in the heading), then
"Consumption · last 14 days" (next bullet).

## Daily consumption

**Daily consumption** (`van/consumption.ts`, pure, unit-tested; chart in
`van/heroes.ts` `consumptionChartImage`, heading `consumptionSummaryText`):
Ah the house loads drew per **local day** and Ah the Victron charged in, with
a quality marker. A day's consumption is ∫ of the load the estimator already
infers between consecutive anchors (`intervalLoads`), an interval split across
midnight proportionally; hours outside every reliable interval (before the
first / after the last anchor, unreliable or full-pinned intervals) use the
estimator's `typicalLoadA` (the median-of-reliable-intervals fallback,
refactored out of `estimateSoc`). **The charger trend bounds what is known**
(regression 2026-10-10: the trend ended 08:46, the sampler kept reading the
Ective, the pack went 65 → 100 %, and the day came out "measured" with 0 Ah
charged because `valueAt` past the last sample read as 0 A):
`coveredSpans`/`spansCover` (soc-estimate.ts) say where the trend has samples
— one 30-min step of tolerance at its ends, no interior hole over 1 h — and an
`IntervalLoad` the trend does not fully cover has `covered: false` and is
never `reliable` (the consumption borrows the typical load there; in
`estimateSoc` it is drawn as a straight line between the two readings, and
nothing is extrapolated beyond the trend's ends). `chargedAh` = ∫ charger
current (5-min steps like `chargeBetween`), **only for a day the trend covers
for all its elapsed hours**, else `null`. `coverage` = share of the day's
elapsed hours inside reliable intervals → `quality`: **measured** ≥ 0.8,
**mixed** ≥ 0.3, else **estimated**; **pending** when the trend ends over 1 h
before the day does (waiting for Victron data: an open, or the sampler's
top-up) — faded most, excluded from the averages, noted under the chart; today
is `partial`. A day with neither a trend sample nor an anchor interval is `null`
(omitted), and with no charger-current trend at all every day is `null`.
`dailyConsumption` first **thins the readings to ≥ 2 h apart**
(`thinCaptures`): the sampler's 15-minute readings would make every interval
"unreliable". **Accuracy ~±3–5 %** on days with anchors hours apart (the SoC is
an integer %, ≈ 0.94 Ah per step on this pack); **blind spot**: charging the
Victron does not see (shore power, alternator) raises the SoC without
`chargedAh`, so it reads as *lower* consumption. Data source
(`loadConsumption` in `van/load.ts`, after the Victron read lands and from the
cache on first paint): 14 days exceed the 72 h cache, so readings come from
`van-log.jsonl` (`parseCaptureLog`/`toCaptures`) with the `van-history`
samples laid over them, trends from `van-trends.jsonl` (`parseTrendsLog`)
with the cached trends laid over (`mergeLongTrends`, no 72 h trim). The chart
is the yield chart's twin (weekday over day number, "Today / so far", dashed
average over complete measured/mixed days — also in the heading with the
average charged in): estimated days are faded (`BarItem.opacity`, mixed
slightly, pending most), a day with no data keeps its place as "—". Starts at the first
known day; fewer than two days → no chart.

## SoC estimator tuning loop

**The move out of the launcher's folder.** The logs used to live in the extension's support dir, which
goes when the extension or the launcher is removed. `make deploy` runs `scripts/van-logs-copy.sh` once:
per file it takes the launcher folder with the newest line, keeps lines already written to the new place
behind them, and copies every original to `~/.local/state/van-sampler/archive/<launcher>/`, which
nothing writes to. It never changes a source, stops while the sampler job is loaded, and does nothing
once `archive/` exists.

**SoC estimator tuning loop.** Two append-only files in the van state dir
(`vanLogDir()` in `van/store.ts`: `~/.local/state/van-sampler/`,
`VAN_SUPPORT_DIR` overrides it; written by `van/capture-log.ts` with only shim-safe fs calls, never throwing):
- `van-log.jsonl` — one line per Van Power open or background-sampler run
  (`source: "open" | "background"`, absent in older lines = open;
  `make van-eval` shows it as `src`), 60 days:
  `{ t, source, ective: { soc, currentA, voltageV, capacityAh, tempC }, victron:
  { chargeA, batteryV, pvW, state } | null, estimateAtT }`, plus, in the same
  file, one `{ t, victronRead: { phase: "start"|"done"|"failed", … } }` line
  per Victron read phase (since-when, whether the history was asked for,
  duration, new samples, helper errors / the failure reason). A `start` with
  no `done`/`failed` after it means **the read never finished** — Tinycast
  kills a closed view's JS, so a quick look at Van Power can end before the
  ~20–35 s live-then-Victron sequence does; `make van-eval` prints it as
  "cut short". A read that finds nothing newer (a sleeping charger logs
  nothing) is `done` with `newSamples 0`, not a failure. `estimateAtT` is
  what the estimator predicted for that moment **without** this reading,
  computed from the previous readings once the **Victron read has merged the
  day's charger current in** (a prediction from the hours-old cache at open
  would miss the day's solar). The open writes its line at once with
  `estimateAtT: null, estimateReason: "stale-trends"`; when the read lands a
  `{ t, estimateUpdate: { estimateAtT, reason } }` line replaces it
  (`parseCaptureLog` merges them; `"no-estimate"` = nothing to anchor or
  integrate from). If the open ends or the read fails first it stays
  `stale-trends` — never a misleading number; `make van-eval` leaves those
  (and pre-fix entries without a reason, shown as `legacy`) out of the live
  MAE and prints how many.
- `van-trends.jsonl` — the Victron's trend samples (battery A, battery V, PV W
  at native 5/30-minute resolution) appended on every read, 30 days; the view
  itself still only uses 72 h. Lines overlap by one step; readers dedupe by
  the minute (`parseTrendsLog`).
- **`make van-eval`** (`scripts/van-eval.ts` → `van/soc-eval.ts`, pure,
  read-only; `ARGS="<dir>"` or `$VAN_SUPPORT_DIR` to point elsewhere) replays
  the estimator **leave-one-out** over every reading and prints, per reading,
  measured vs predicted, the error, the hours to the nearest *other* anchor
  (reading or confirmed full), day/night, and the logged live `estimateAtT`
  with its error; then MAE / max for both, the **implied load `L` per interval
  between consecutive anchors** (readings and confirmed fulls — the table the
  estimator itself uses, flagged where an interval is too short to trust), the
  fallback load, the **Victron read log** and the current constants
  (`ESTIMATOR_CONSTANTS`: `DEFAULT_LOAD_A`, `FULL_VOLTS`, `FULL_TAPER_C`, …),
  and a **per-day table** of the last 14 days (consumed Ah, charged Ah,
  coverage, quality incl. `pending` — `van/consumption.ts`; intervals the
  Victron trend does not cover are flagged in the interval table).
  Tune a constant in `van/soc-estimate.ts`, re-run, compare MAE. It is thin
  until the log has filled: each open (and each background run) adds one reading.
