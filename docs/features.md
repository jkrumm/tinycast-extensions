# Rules of the smaller features

Read the section of a feature before changing its code. Van Power, Netgear, Claude usage and charts have their own docs; TickTick is in `.claude/skills/ticktick-api/SKILL.md`.

## Battery

`$(brew --prefix)/opt/batt/bin/batt status --json` (charge,
limit, rate) + `ioreg -rn AppleSmartBattery` parsed with a targeted regex,
not `plutil -convert json` — a couple of unrelated huge-integer fields in
the real device tree make plutil's JSON conversion fail outright
(`battery/parse.ts`). `~/.config/batt/pause-until` for the auto-reset
pause state. Limit changes shell out to
`~/SourceRoot/dotfiles/launcher/battery-limit.sh`. The sleep switch
(`battery/sleep.ts`) reads `SleepDisabled` from `pmset -g` and admin
membership from `dseditgroup -o checkmember` (the directory, not the
process: Tinycast predates a temporary grant), shown as the metrics row's
Lid closed and Admin cards; flipping it runs `pmset -a disablesleep 0|1` through
`osascript … with administrator privileges` (the password dialog), refused
up front without admin rights — the MDM grants admin only temporarily.
`disablesleep 1` is the one switch that keeps a closed, undocked lid awake,
and it holds on battery too.

## Speed Test

`/usr/bin/networkQuality` (`speed-test/run.ts`), quick
(`-c -M 4 -u`, download-only, ~4s/~15MB) or full (`-c`, ~10-20s/~170MB).
Last 20 results persisted in `LocalStorage`.

## Home

`home/run.ts` spawns `~/.local/bin/home`, which ssh-es to the mini. Views paint the LocalStorage caches
(`home-cache`, `home-status`) first, then refresh.

- Writes of the "Nami zu Hause" switch are coordinated across runtimes by a `home-nami-write` LocalStorage
  marker: a read that overlaps a write is discarded, and a marker that never settles expires after twice the
  spawn timeout. Known limit: two writes from two runtimes inside one timeout window can cache the state from
  before the write until the next refresh (display only).
- `mergeClimate` fills missing climate values from the last known ones; switches are never back-filled.
- Climate History tells an age against the clock and takes no "now" value from a point over an hour older
  than the fetch.
- Running a scene or setting Nami's presence by name is a launcher custom command, not an extension command:
  Tinycast's `customCommands`, kept in dotfiles (`config/tinycast/defaults.json`).

## Spotify

The view and **Play on MacBook** run `home audio …` through the same spawn. The other one-key Spotify actions
are launcher custom commands in dotfiles. **Play on MacBook** is `home audio release`, then
`tell application "Spotify" to play`. That the desktop app resumes locally is unverified, and macOS may ask
once for Automation permission for Spotify.

## Runner

`runner-menu-bar` spawns `~/.local/bin/runner-mode` (dotfiles, status schema 2, `docs/macbook.md` § Runner
mode there). The icon alone carries the state: filled serves software-factory steps, orange is blocked or
unreadable, an empty ring is off.

## WalkingPad

The treadmill's Go host on the mini, reached through its tailnet
door (HTTPS, bearer token). Contract: walkingpad-mac `docs/protocol.md` §8, golden
responses copied to `walkingpad/fixtures/`. **Connection is read from the WalkingPad Mac
app's own storage, no second copy**: the URL from `defaults read com.jkrumm.walkingpad.client
hostURL`, the token from the login Keychain (`security find-generic-password -s
com.jkrumm.walkingpad.client -a host-token -w`; the first read asks the owner once, "Always
Allow" ends it), the start speed from the same domain's `startSpeed` (default 3.0). Nothing
of it is logged, cached or put in an error: failures read "Token refused", "Timed out",
"Host unreachable". Rules copied from the Swift client: `GET /status` times out after 5 s;
commands after 20 s (`POST /start` blocks 4–5 s on the belt's 3-2-1 ramp); `/speed` goes out
only when a *fresh* `/status` reads active, because the host starts a stopped belt on
`/speed` — a preset on a standing belt (or a ramping one) is `/start` with the speed instead;
faster/slower step on the 0.5 grid and send nothing at 0.5/6.0. **Never send `POST /start`,
`/stop`, `/speed` or `/pref/*` from a test or a proof** — a person stands on the belt;
tests use a fake `PadClient`/`Transport`, a proof is `GET /status` only.

The view's 3 s poll skips while a read is pending (a slow host would outdate every answer), and a cached
reading older than 5 minutes is not painted.

The extension's WalkingPad commands get **no global hotkeys**: the WalkingPad Mac app owns Hyper+W and the
speed hotkeys, and a second binding would fire twice.

## Scan and print

Scan and print go to `~/.local/bin/paper`, the inbox list and the review decisions to Argo's document routes (`GET /paper/inbox`, `POST /paper/inbox/{name}/decide`, via `lib/argo.ts`); `paper` is the only spawn (`paper/run.ts` spawns it, `paper/result.ts` reads its one JSON line, `paper/actions.ts` maps a verb). The **Scan** view polls `paper scan status`, runs `scan check` while no scan is pending, for the mode of the first scan the flow offers, and reads the inbox from Argo; `scan/view.ts` words the steps and keeps an id allowlist: an id paper does not offer is dropped, and paper's `command` strings are never executed. Each main action is its own row under Next (Enter runs that action); the Progress steps never run one. Every submit confirms with the page count. A new `lastResult` toasts once; the view's own action toasts its own result. The two print-selection commands are one-liners whose HUD shows paper's `message`; Cancel Print Jobs is a launcher custom command in dotfiles. The scanner, the CUPS queue, the inbox, the document index and their state live in the paper repo (`~/SourceRoot/paper`, `paper schema`): its AGENTS.md owns the eSCL protocol, the pending scan, the blank guard, the print options and the Safety rules for them.
The Printer view is a list over `paper print status` (`print/parse.ts` reads it defensively, `print/view.ts` has the words and poll rhythm). **Documents** opens Argo's Documents page (`<baseUrl without /api>/documents`). Which scanner, queue, inbox and brain paths apply is paper's config (`~/.config/paper/config.json`); the extension has no scan or print preference.
**Tests never scan or print.** The unit and e2e suites mock `paper/run` (`runPaper`) and `scan/view-run` (its own unit test fakes `argoFetch`); a real `paper scan start`, `submit`, `discard`, review decision or `paper print` from a test or an unattended script is out of bounds.

## Apple on-device model

`extension/helpers/apple-llm/main.swift` (built
by `make helper` into the gitignored `assets/apple-llm`, `--selftest` in
`make check`): an agnostic CLI over `SystemLanguageModel` (macOS 26+, Apple
Intelligence enabled; verified live 2026-10-20). One JSON request on stdin
(`{"mode":"check"}`, `{"mode":"prompt","prompt","instructions?"}`,
`{"mode":"translate","texts":[…],"to?"}`), ONE JSON line out
(`{ok, available, reason?, results[], error?}`), exit 0 whatever happens;
a fresh session per text. `apple-llm/run.ts` spawns it from `assetsPath`;
the SMS detail's **Translate to English** (cmd+T) is the first user. The
texts are untrusted: a small model can be talked out of translating
("ignore previous instructions…" returned "Hello"), so the original always
stays on screen next to the translation and the output is only ever shown,
never acted on. Not yet exposed over HTTP — the CLI is the interface.

## Shortcuts

`/usr/bin/defaults export com.abueammar.tinycast -` (an XML plist;
`plutil -convert json` fails on its `<data>`/`<date>` values, so `shortcuts/parse.ts`
extracts only `hotkey.<action>` strings, `launcherAliases`, `favoriteApps` and the
top-level `hyperKeyPhysicalKey`/`hyperKeyIncludesShift`) → read-only, nothing is
written back. The command is a `List` (searchable by name and key; sections
Hyper — Apps / Hyper — Commands / Tinycast / Aliases / Favorites, built by the pure
`shortcutSections`, the component is thin): icon = `{ fileIcon: <.app path> }` for apps,
the command's own `package.json` `icon` asset for this extension's commands, accessory
= one tag (`Hyper Y`). Enter launches (`open -b <bundle id>` for apps, `launchCommand`
for own commands, `load.ts` `launchTarget`); Copy as Markdown and Refresh follow.
Bindings are JSON strings (`{"combo":{"_0":{"carbonModifiers":6656,"carbonKeyCode":17}}}`);
**Hyper** is Tinycast's own Hyper Key chord ⌃⌥⌘ (6400, ⌃⌥⇧⌘ with
`hyperKeyIncludesShift`) when `hyperKeyPhysicalKey` is set and not `none`, else
Karabiner's ⌃⌥⇧ (6656). A binding with exactly that chord renders `Hyper <Key>`, a
superset `Hyper ⇧<Key>`; other kinds (`doubleTap`, `globe`, …) by their kind name. Key codes
are physical US positions; `load.ts` reads `defaults read com.apple.HIToolbox
AppleCurrentKeyboardLayoutInputSourceID` and `format.ts` swaps Y/Z for German/Swiss/Austrian
layouts (keycode 6 prints Y, 16 prints Z). App names and paths come from
one `/bin/sh` scan of every `.app`'s `CFBundleIdentifier` in `/Applications`,
`/System/Applications` and `~/Applications` (incl. Chrome PWAs) — not `mdfind`,
Spotlight is off on this Mac; unknown ids show as the id with the `Icon.AppWindow`
fallback. Command titles/icons come from the installed `package.json` next to
`assets/`. The hub tile shows the hotkey count only (no app scan).
The fixture holds only hotkey/alias/favorite keys — the real domain also has AI
connection and MCP server settings that must never enter this public repo.
