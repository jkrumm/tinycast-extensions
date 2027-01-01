# tinycast-extensions

Personal Tinycast extension: one Raycast-format extension (`extension/`, manifest name `jkrumm`) for
TickTick, Claude usage, a Netgear M2 mobile router, MacBook battery, speed test, Apple Home, Spotify, a
WalkingPad, scan and print, and a camper van's BLE power system. Never published to the Store.

**Successor:** the native Swift port in `~/SourceRoot/tinycast-native` has every feature. New work goes there; this repo
gets fixes only, and keeps the van sampler, `van-ble` and the Netgear watchdog.

**It installs on the MacBook only**: Tinycast, the router's LAN, `batt`, `networkQuality` and the van's
Bluetooth are there, not on the mini. Tinycast runs `ray build` output natively (JavaScriptCore, SwiftUI):
no SDK, no dev server, no hot reload. The target is stable Tinycast, held at 0.22.0: 0.23.0
removed the Raycast format. The app was swapped by hand, so the pinned cask still reads 0.19.1; trust `Info.plist`.

## Safety

The devices are real: a person stands on the belt, a restart cuts the mobile connection for minutes, and a
wrong Bluetooth write is irreversible.

- **Router.** Never trigger a Netgear action (reboot, connect, disconnect, SIM PIN, PUK, APN, roaming, SMS
  mark-read or delete) from a test or an unattended script. Tests use the fake router or a fake transport.
  `netgear/live-smoke.ts` only reads (`NETGEAR_LIVE=1`). `netgear/live-actions.ts`
  (`NETGEAR_LIVE_ACTIONS=1`, `reconnect` or `reboot`) is the one place a live action may run: by hand, with
  the owner's explicit go-ahead each time, never as part of a test or an agent run.
- **SIM PIN.** One automatic attempt per saved PIN, ever, and never with the last try; an attempt that does
  not end Ready deletes the saved PIN; one that sent nothing puts it back unless a newer entry exists. A
  Blocked SIM (PUK) is never tried automatically. Do not loosen this for the watchdog: a blocked SIM needs a person.
- **Watchdog reboot.** The reboot is its last resort: only with a Ready SIM, and never within 30 minutes of
  another restart.
- **Victron charger over Bluetooth.** Reads only, enforced by `victronWriteAllowed` in
  `helpers/van-ble/main.swift`: opcode `06` goes to no vreg except the keep-alive (`0x93`) and the trends
  request (`0xEC5B`). Never send `0x1030` or `0xEC5C`: they wipe the charger's stored history for good.
  Widening the allowlist is a deliberate, reviewed edit with a `--selftest` case. Read `docs/van.md` first.
- **WalkingPad.** Never send `POST /start`, `/stop`, `/speed` or `/pref/*` from a test or a proof; a proof is
  `GET /status`.
- **Scan and print.** No test or unattended script starts, submits or discards a scan, decides a review or
  prints.
- **The repo is public.** Nothing secret or identifying goes into code, fixtures or docs. Tinycast's own
  defaults domain holds AI and MCP settings: copy only hotkey, alias and favorite keys into a fixture.

## Build, check, deploy

```
make install   # bun install --frozen-lockfile
make check     # Swift lint and typecheck, helpers, bun check (types), eslint, prettier, vitest, e2e: green is the bar
               # a helper is rebuilt and selftested only when its main.swift or scripts/swiftc-flags is newer
make deploy    # MacBook: build, copy into the installed extension, restart Tinycast if the manifest changed or its store holds a password
               # first run only: copies the van logs to their folder (scripts/van-logs-copy.sh, docs/van.md)
make version   # the commit the installed extension came from (asks the MacBook when run elsewhere)
make status    # deployed vs built, background state, watchdog and sampler logs
```

- **Every change ends with `make deploy` on the MacBook, run by the agent.** From the mini, after landing:
  `ssh iumac 'zsh -lc "cd ~/SourceRoot/tinycast-extensions && git pull --ff-only https://github.com/jkrumm/tinycast-extensions.git master && make deploy"'`.
  The pull names the HTTPS address because an ssh session there has no GitHub key.
- "Add from folder" in Tinycast is only for the first install; re-adding the folder does not update the
  installed copy.
- Swift follows basalt-config's standard (`basalt-swift-standard write`, never edit the base): this repo's
  exceptions and their reasons are in `.swiftlint.yml`. Warnings are errors in `make swift-typecheck` only, not
  in a build: the MacBook compiles the helpers on `make deploy` with its own compiler.
- `make check` leaves out `ray lint`: its owner check asks raycast.com and always fails for an unpublished
  extension.
- The checks prove that the React tree renders and the data is sane, not how Tinycast paints it. After a
  visual change look at `make previews` and at the command in Tinycast.
- `make watchdog-setup` and `make van-sampler-setup` load LaunchAgents on the MacBook that point at the
  checkout they run in, so run them from the main checkout. Either job may be parked (not loaded) on purpose.
- Bun only. Every direct dependency is pinned to an exact version; a bump is a deliberate edit.

## Map

Command entry files must sit at `extension/src/<command>.tsx`; everything else is in a feature directory.

```
extension/package.json       manifest: commands, preferences
extension/src/<command>.tsx  entry files, one per command
extension/src/<feature>/     ticktick usage netgear battery speed-test shortcuts van home spotify
                             walkingpad runner paper (spawn) scan print apple-llm
extension/src/lib/           shared only: argo client, secrets, notify, action log, svg + chart/
extension/src/e2e/           render harness, one suite per view command
extension/helpers/           Swift: van-ble (Bluetooth), apple-llm (on-device model)
extension/scripts/           launchd entry points (netgear-watchdog, van-sampler) and dev tools
extension/assets/src/*.svg   icon sources; the PNGs come from `make icons`
launchd/                     LaunchAgent templates for the two jobs
scripts/                     status, screenshot and van-sampler build scripts
```

## Read before you change

| Work | Read |
|-|-|
| Anything in `extension/`: runtime limits, `fs` shim, debugging, screenshots | `.claude/skills/tinycast/SKILL.md` |
| Raycast components and hooks | `.claude/skills/raycast-extension/SKILL.md` |
| `netgear/`, the watchdog, the fake router, click-testing | `docs/netgear-m2.md` |
| `van/`, `helpers/van-ble`, the van sampler, the SoC estimator and its tuning loop | `docs/van.md` |
| Bluetooth permission or signing of the van sampler | `docs/van-sampler-tcc.md` |
| `usage/`: accounts, routing, Sessions health, IU budget, spend | `docs/usage.md` |
| `battery/`, `speed-test/`, `home/`, `spotify/`, `runner/`, `walkingpad/`, `scan/`, `print/`, `paper/`, `apple-llm/`, `shortcuts/` | that section of `docs/features.md` |
| A chart, hero image, icon, or a Detail's layout (Metadata) | `docs/charts.md`, then `.claude/skills/svg-charts/SKILL.md` |
| The end-to-end render harness, `make e2e-live` | `docs/testing.md` |
| TickTick calls | `.claude/skills/ticktick-api/SKILL.md` |
| Which command uses which module and source | `docs/architecture.md` |

## Code rules

- **Keep parsing and formatting pure.** `@raycast/api` ships types only, so a file that imports it, even
  through another module, cannot run under vitest. The impure call sits in one file per feature.
- **Import `fs` functions by name.** Tinycast's shim implements a subset; `lib/tinycast-runtime.test.ts` holds
  the list. A missing one passes vitest and throws only once deployed.
- **Load data with `useCachedPromise` and `keepPreviousData`**, not `usePromise`, unless the next rule
  applies: a cold open is a blank pane otherwise. The value is plain JSON without secrets. An effect that acts on it waits for `!isLoading` and no
  `error`, so a cached value never triggers a device action (`netgear.tsx`'s auto-unlock is the reference).
- **No saved cache for menu bar items or for data that has a file**: Tinycast rewrites its whole store on
  every write. Use `usePromise`; a menu bar item shows its last value from LocalStorage first, written only
  when it changed where it can (`runner/run.ts`).
- **Nothing that must keep running lives in a Tinycast command.** A closed view's JS is killed, and background
  commands stop while any view is open; such work is a launchd job under `jobrun`.

## Secrets

`lib/secrets.ts` resolves `apiToken`, `netgearPassword` and `victronKey`: Keychain (service
`tinycast-extensions`), then `op read` on the matching `*Ref` preference, cached into the Keychain. No
preference holds a secret, because Tinycast stores preferences as plain JSON; another value goes in with
`make secrets`. `make deploy` stops unless the Keychain has all three, and removes what an older version
left in the store (`scripts/tinycast-install.sh`). Tests swap the default runner (`setDefaultSecretRunner`).
`make secrets` seeds the Keychain with one biometric pass, `make secrets-clear` drops it. The launchd jobs read
the Keychain only, because nobody can answer a prompt there. A new secret needs a `*Ref` preference with an
`op://` default and an entry in `make secrets`.

## Adding a command

1. Entry file, feature code and unit tests; an e2e suite for a view.
2. `commands[]` in `package.json` with its own icon: `assets/src/<icon>.svg`, then `make icons`.
3. A `TILES` entry and a status loader in `src/hub.tsx` (one status line, about 18 characters).
4. Heroes go into `lib/chart/production-heroes.ts`; look at `make previews`.
5. `make check`, `make deploy`, open it in Tinycast.
6. Alias and favorite live in dotfiles: `config/tinycast/defaults.json`, then `make tinycast-apply` there.
