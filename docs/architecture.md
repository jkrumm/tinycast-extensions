# Architecture

One Tinycast/Raycast extension (`extension/`, manifest name `jkrumm`), eleven
commands across six features that share the argo proxy (TickTick, Claude
usage) and the secrets chain (TickTick, Netgear, Victron) where useful.

## Commands → modules → data sources

| Command | Mode | Entry | Feature modules | Data source |
|-|-|-|-|-|
| `my-tasks` | view | `src/my-tasks.tsx` | `ticktick/{client,types,format,search,create-task}.ts(x)` | argo `/ticktick/*` |
| `quick-add` | view | `src/quick-add.tsx` | `ticktick/{client,types,format,parse}.ts` | argo `/ticktick/*` |
| `ticktick-menu-bar` | menu-bar | `src/ticktick-menu-bar.tsx` | `ticktick/{client,types,format}.ts` | argo `/ticktick/*` |
| `claude-usage` | view | `src/claude-usage.tsx` | `usage/{quota,limits,spend,aggregate,format,heroes,types}.ts`, `lib/svg.ts` | `claude-account usage --json` (`usage/local.ts`) + argo `/agents/overview`, `/usage/*` |
| `claude-usage-menu-bar` | menu-bar, `interval: 5m` | `src/claude-usage-menu-bar.tsx` | `usage/{quota,limits,spend,aggregate,format,types}.ts` | same as above |
| `netgear` | view | `src/netgear.tsx` | `netgear/{client,transport,types,session,flows,pin-store,wifi,status-view,action-lock,internet-probe,apn-model,signal,signal-view,ping}.ts`, sub-views `netgear/{sim-forms,apn,sms,devices,watchdog-view,signal-meter}.tsx` (test/dev only: `netgear/fake-router.ts`), `lib/svg.ts` | Netgear MR2100 HTTP API (`netgearHost` pref) |
| `netgear-watchdog` | no-view, `interval: 1m` | `src/netgear-watchdog.tsx` | `netgear/{watchdog,watchdog-storage,internet-probe,action-lock,session}.ts` | same Netgear HTTP API + `curl` captive-portal probe + `LocalStorage` |
| `battery` | view | `src/battery.tsx` | `battery/{collect,parse,heroes,types}.ts`, `lib/svg.ts` | `batt status --json` + `ioreg -rn AppleSmartBattery` |
| `speed-test` | view | `src/speed-test.tsx` | `speed-test/{run,parse,heroes,types}.ts`, `lib/svg.ts` | `/usr/bin/networkQuality` + `LocalStorage` history |
| `van-power` | view | `src/van-power.tsx` | `van/{run,load,parse,history,victron-history,victron-trends,consumption,soc-estimate,capture-log,sampler,sampler-storage,store,legacy,runtime,format,heroes,storage,types}.ts`, `lib/svg.ts` | `assets/van-ble` (Swift BLE helper: Ective BMS notify + Victron Instant Readout advert, Victron GATT history/trends) + the file store (`~/.local/state/van-sampler/`, 72 h history) + the `van-log.jsonl` / `van-trends.jsonl` logs (14-day consumption) |
| `van-sampler` | launchd `com.jkrumm.van-sampler`, 15 min, `jobrun` | `extension/scripts/van-sampler.ts` | `van/{sampler-runner,sampler,sampler-storage,store,runtime,notify,load,run}.ts` | signed `~/.local/libexec/van-sampler/van-ble` (launchd program, `--supervise`; Bluetooth TCC: `docs/van-sampler-tcc.md`) + files in `~/.local/state/van-sampler/` (shared with the view) + `osascript` low-battery notification |
| `shortcuts` | view (List) | `src/shortcuts.tsx` | `shortcuts/{load,parse,format,fixtures}.ts` | `/usr/bin/defaults export com.abueammar.tinycast -` (hotkeys, `launcherAliases`, `favoriteApps`, Hyper Key settings) + `defaults read com.apple.HIToolbox` (keyboard layout) + an Info.plist scan of the app folders (bundle id → app name + path) + the installed `package.json` command titles and icons |
| `home` | view (List) | `src/home.tsx` | `home/{run,parse,format,types}.ts` | `~/.local/bin/home scenes\|status\|trigger\|set\|doctor --json` (ssh to the mini → HomeClaw) + `LocalStorage` `home-cache`, `home-status` |
| `home-menu-bar` | menu-bar, `interval: 5m` | `src/home-menu-bar.tsx` | `home/{run,actions,format,parse,types}.ts` | same `home` CLI + the two caches |
| `runner-menu-bar` | menu-bar, `interval: 15s` | `src/runner-menu-bar.tsx` | `runner/{run,parse,menu}.ts`, `lib/svg.ts` | `~/.local/bin/runner-mode status --json\|on\|auto\|off\|home set` (dotfiles) |
| `home-climate` | view (Detail) | `src/home-climate.tsx` | `home/{run,climate,climate-view,heroes}.ts`, `lib/svg.ts` | `~/.local/bin/home climate <hours> --json` + `home status --json` |
| `scene-*`, `nami-comes-along`, `nami-stays-home` | no-view (11) | `src/scene-<name>.tsx`, `src/nami-*.tsx` | `home/{scene-command,actions,run}.ts` | `home trigger <name>` / `home set "Nami zu Hause" power <bool>` |
| `spotify` | view (Detail) | `src/spotify.tsx` | `spotify/{run,parse,actions,types}.ts` | `~/.local/bin/home audio [now\|toggle\|next\|prev\|volume\|take\|release]` (ssh to the mini → Spotify Soloist "Mine") + `LocalStorage` `spotify-state`; Play on MacBook adds `osascript` |
| `spotify-*` | no-view (7) | `src/spotify-<name>.tsx` | `spotify/{command,actions,run}.ts` | same `home audio` calls, HUD with the result |
| `walkingpad` | view (Detail) | `src/walkingpad.tsx` | `walkingpad/{run,parse,actions,client,config,types}.ts` | the WalkingPad host's HTTP API over the tailnet door (URL from `defaults`, token from the login Keychain, both the Mac app's) + `LocalStorage` `walkingpad-status` |
| `walkingpad-*` | no-view (8) | `src/walkingpad-<name>.tsx` | `walkingpad/{command,actions,client,config,run}.ts` | same host calls, HUD with the result |
| `scanner` | view (List) | `src/scanner.tsx` | `scan/{parse,view,view-run,fixtures}.ts` (pure: `paper scan status`, `scan check`, `GET /paper/inbox` → the Next action rows, the read-only journey steps (Progress), headline, review decisions, poll rhythm, toast, hub tile; the impure calls) | `paper scan status`, `paper scan check --mode <m>` (only when a scan is offered), `paper scan log`; actions `paper scan start/submit/discard`; argo `/paper/inbox` and `/paper/inbox/{name}/decide` (inbox list and review decisions) |
| `documents` | no-view | `src/documents.tsx` | `lib/argo.ts` (`documentsUrl`: the `baseUrl` preference without `/api`, plus `/documents`) | Argo's Documents page, opened in the browser |
| `printer` | view (List) | `src/printer.tsx` | `print/{parse,view,view-run}.ts` (pure: `paper print status` → the view, words, poll rhythm, hub tile; the impure paper calls), `print/finder.ts` (the Finder selection) | `paper print status`, `paper print cancel <id> \| --all`, `paper print <file>` |
| `print-*` | no-view (3) | `src/print-selection.tsx`, `src/print-selection-simplex.tsx`, `src/print-cancel.tsx` | `paper/command.ts` → `paper/actions.ts` (one `paper print` per Finder file, HUD the message) | the same `paper`; Finder selection through `getSelectedFinderItems` |
| `hub` | view | `src/hub.tsx` | reads every feature module above, one tile each | all of the above, loaded independently per tile |

Shared: `lib/argo.ts` (bearer-authed fetch client, `prefs()`, `useAuthHeaders()`),
`lib/secrets.ts` (override → Keychain → 1Password resolution chain, pure),
`lib/svg.ts` + `lib/chart/` (chart/hero/tile SVG library, pure — see the svg-charts skill), `lib/preferences.ts` (the
`Preferences` interface, matches `package.json`'s `preferences` array).

## Data flow

```
TickTick commands
  └─ ticktick/client.ts
       └─ lib/argo.ts (argoFetch, bearer from prefs().apiToken)
            └─ {baseUrl}/ticktick/*

Claude usage commands
  ├─ usage/quota.ts
  │    └─ argo /agents/overview + usage/local.ts (claude-account usage --json)
  └─ usage/spend.ts
       └─ lib/argo.ts (argoFetch, bearer from prefs().apiToken)
            └─ {baseUrl}/usage/timeseries, {baseUrl}/usage/summary
       └─ usage/aggregate.ts (pure: today = last UTC-day bucket, 7d = sum)

Netgear command
  └─ netgear/client.ts (NetgearClient)
       └─ netgear/transport.ts (CurlNetgearHttp — NetgearHttp port)
            └─ /usr/bin/curl (cookie jar under environment.supportPath)
                 └─ {netgearHost}/api/model.json, {netgearHost}/Forms/config

Battery command
  └─ battery/collect.ts
       ├─ execFile batt status --json
       ├─ execFile ioreg -rn AppleSmartBattery → battery/parse.ts (regex, not plutil)
       └─ fs.readFile ~/.config/batt/pause-until
       (limit changes: execFile /bin/bash ~/SourceRoot/dotfiles/launcher/battery-limit.sh)

Speed Test command
  └─ speed-test/run.ts
       └─ execFile /usr/bin/networkQuality -c [-M 4 -u]
            └─ speed-test/parse.ts (pure) → LocalStorage history (last 20)

Shortcuts command
  └─ shortcuts/load.ts
       ├─ execFile /usr/bin/defaults export com.abueammar.tinycast - → shortcuts/parse.ts (pure XML plist subset)
       ├─ execFile /usr/bin/defaults read com.apple.HIToolbox … → keyboard layout (Y/Z swap)
       ├─ execFile /bin/sh: one Info.plist scan of the app folders → app names + .app paths (fallback: the id)
       ├─ fs.readFile ../package.json → command titles + icons
       ├─ shortcuts/format.ts (pure) → Hyper chord, `shortcutSections` (List rows), markdown for Copy
       └─ Enter: execFile /usr/bin/open -b <bundle id> | launchCommand({ name })
  (hub tile: hotkey count only)

Van Power command
  └─ van/load.ts → van/run.ts
       ├─ lib/secrets.ts getSecret("victronKey")   (missing key ≠ failure)
       ├─ spawn assets/van-ble (key on stdin) — CoreBluetooth, ≤10 s scan, 15 s deadline
       │    ├─ Ective BMS: connect FFE0/FFE4, reassemble + CRC a 113-byte frame
       │    └─ Victron: manufacturer-data advert, AES-128-CTR decrypt
       ├─ van/parse.ts (pure) → reading → sample
       └─ van/history.ts (pure) + van/storage.ts → `~/.local/state/van-sampler/van-history.json` (72 h)
     (that read + persist is `readAndPersist(source)` in van/load.ts, shared with the sampler)
  └─ van/load.ts loadConsumption() → van-log.jsonl + van-trends.jsonl (+ cached samples/trends)
       └─ van/consumption.ts (pure) → Ah consumed / charged per local day → van/heroes.ts bars
  (hub tile reads the last stored sample only)

Van Sampler (launchd every 15 min under jobrun, pausable from Van Power)
  └─ van-ble --supervise -- jobrun … bun scripts/van-sampler.ts → van/sampler-runner.ts
       ├─ paused (`paused` flag file in the store) → return at once
       ├─ van/load.ts readAndPersist("background") → van/run.ts readVan({ unattended })
       │    (Victron key from Keychain only — never a 1Password prompt)
       ├─ van/sampler.ts (pure): classify → subtitle, low-battery alert state (30 % / 15 %)
       └─ van/notify.ts → execFile /usr/bin/osascript display notification (never throws)

Victron on-device history (`runVictronHistory()`, API only — not wired into a command yet)
  └─ van/run.ts → spawn assets/van-ble --victron-history (no key, no stdin)
       ├─ CoreBluetooth: find the Victron (0x02E1 advert), connect, notify on
       │    Control/LastData/Data, init + keep-alive, GET 0x104F then 0x1050…
       │    (one per day, ≤ days available) — write allowlist in main.swift, read-only
       └─ van/victron-history.ts (pure) → total + days[] (date, yield, V/A/W extremes,
            bulk/absorption/float minutes, errors)

Every command's secret (TickTick/usage bearer token, Netgear admin password, Victron key)
  └─ lib/secrets.ts: resolveSecret()/getSecret()
       ├─ preference override, if set
       ├─ security find-generic-password -s tinycast-extensions -a <key>
       └─ op read <ref> --account tkrumm  (caches the result into Keychain)
```

## Why curl for Netgear, argoFetch for everything else

`argoFetch` (TickTick + usage spend) talks to `argo.jkrumm.com` over HTTPS —
plain `fetch` is fine there. The Netgear MR2100 is plain-HTTP LAN with
cookie-based session auth; Tinycast's `fetch` bridge has cookies disabled and
unconfirmed redirect/plain-HTTP behaviour (`.claude/skills/tinycast/SKILL.md`).
`netgear/transport.ts` shells out to the system `curl` instead, behind the
`NetgearHttp` port interface so `netgear/client.ts`'s parsing and
form-building logic stays unit-testable against a fake transport
(`netgear/client.test.ts`) without ever touching a real socket or curl binary.

## Why `usage/aggregate.ts` is split from `usage/spend.ts`

`@raycast/api` ships types only — no runtime module — so anything importing
it (even transitively through `lib/argo.ts`) fails to resolve under vitest.
`usage/aggregate.ts` holds the pure `aggregateSpend()` logic with zero
`@raycast/api` dependency so it can be unit-tested directly; `usage/spend.ts`
re-exports it alongside the two argo-backed fetchers used at runtime.

## Why `lib/secrets.ts` never imports `@raycast/api`

Same constraint as above, applied to `getPreferenceValues`: `lib/secrets.ts`
takes preferences and a `SecretRunner` as plain arguments instead of reading
`getPreferenceValues()` itself, so it stays fully unit-testable (a fake
runner stands in for `security`/`op`) and callers (`lib/argo.ts`,
`netgear.tsx`) are the only places that touch `@raycast/api`.

## Metadata: dropped in favour of full-width hero images

Every Detail command (`claude-usage`, `netgear`, `battery`, `speed-test`,
`van-power`)
renders **no `Detail.Metadata` sidebar**. Two things made that the better
trade once the target became stable Tinycast 0.12.x:

- A plain `Detail`'s markdown pane is the full column width minus
  the sidebar (≈489pt with the 240pt sidebar vs. ≈730pt without, at the
  750-wide `standard` window) — dropping it is a real width gain, not
  cosmetic.
- Tinycast also renders markdown tables as a real `Grid`, so
  the fields that used to justify a sidebar (state, voltage, SIM, connected
  clients, latency, …) used to sit in a markdown table below the hero images;
  now only the long-tail reference text does. The headline numbers are an SVG
  **status panel** (big numbers with a gauge, `statusPanel()`) plus one
  hairline **metrics row** (`statCards({ size: "compact" })`) in
  `lib/chart/cards.ts` — no filled boxes, since Tinycast's window is
  translucent and grey cards read like form fields — and each number is drawn
  once, so the view scans faster and fits more above the fold.

The numbers a sidebar used to carry that *are* visually prominent (quota %,
radio quality, battery %, download/upload Mbps) live in the hero SVGs
themselves (`lib/svg.ts`, sized to `HERO_COL_WIDTH` — see AGENTS.md § SVG
hero images). `netgear`'s "Connected Devices" and "SMS" sub-views are plain
`Detail`s with a table too, not `List`s, for the same reason.

## Testing boundary

Everything under `ticktick/`, `usage/`, `netgear/`, `battery/`, `speed-test/`,
`shortcuts/`, `van/`, `paper/`, `print/`, and `lib/` that doesn't import `@raycast/api` is unit-tested with vitest
(`make test`) — parsing, formatting, aggregation, the netgear client against
a fake transport, the secrets chain against a fake runner, and the SVG
toolkit's string output. The eleven command entry files (`src/*.tsx`) are the
untested seam — they wire feature modules into Raycast components and can
only really be exercised inside a built Tinycast install.
