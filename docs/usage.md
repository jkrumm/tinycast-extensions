# Claude usage

Where each number of `claude-usage`, `claude-usage-menu-bar` and the hub tile comes from. Code: `extension/src/usage/`.

## Accounts

two Max accounts (`iu` 20x primary, `me` 5x).
Primary source: Argo `GET /agents/overview` (agent-gateway is loopback-only
and pushes its overview to Argo ≤10 min) → `latest.quota.accounts`, 5 s
timeout, mapped in the pure `usage/accounts.ts`; per account the verdict
(`freshness`: fresh ≤ 10 min, aging ≤ 30 min, stale beyond, none without a sample), judged again
by the age of min(`updated_at`, `receivedAt`) because a stalled push keeps its last verdict. The cut-offs are claude-account's (`freshnessOf`), duplicated as `freshnessOfAge` in `accounts.ts`: change both together. Disabled accounts hidden. Any Argo failure or
a payload without `quota` falls back to the local picker (below). With ≥ 2 accounts every surface reads `usage/summary.ts` (below); with one
account the old single-quota views stay. The top-level
quota buckets stay the primary account's.

## Routing view

routing is **per machine**, so the views keep
both sides: the mini's accounts from Argo (above) and this Mac's from
`claude-account usage --json` plus `claude-account pick --lane <lane> --dry --why`
for the six lanes (`usage/local.ts`: binary `~/.local/bin/claude-account`, explicit
`PATH` with `/opt/homebrew/bin` for its `env bun` shebang, 8 s timeout; `--dry`
neither refreshes the quota cache nor writes a pick-log line, and the extension
never refreshes anything itself). `usage/routing.ts` merges them per id (fresher
numbers win, **auth and exhaustion are this Mac's**) into `quota.accounts`, keeps
both raw sides in `quota.routing = { local, argo, picks }`, restates the picker's
eligibility (enabled ∧ auth_ok ∧ not exhausted ∧ 5h < 85 ∧ 7d < 90 ∧ sample < 6 h,
`docs/claude-accounts.md` in dotfiles) so a view can say *why* an account is out, and
flags where the machines disagree. Argo's `snapshot.quota.picks = {lane: {picked, reason, stale}}` (agent-gateway,
refreshed every 10 min) is the mini's real pick per lane: parsed by
`routing.parseArgoPicks` into `routing.argoPicks`. The Detail's lane table then shows
This Mac next to Mini per lane group, and a divergence is flagged when the **picks**
differ (`divergences`, same account for another reason does not count). On a payload
without the field the views fall back to eligibility-only comparison and say so.
A pick's `reason=spill` with a real account means *home was full and the other account
took it*; only `picked=spill` (reason `no-eligible-account`) is no room (`routing.isSpill`).

## Sessions health

`claude-account health --json` (dotfiles) →
`{state, rows[{machine, id, check, state, detail, fix}]}`: logins, quota-sample
freshness, reach and queue on this Mac and the mini. It ssh-es to the peer (≤ ~10 s) and
exits 1 when a row fails, stdout still the JSON — `usage/local.ts`'s runner resolves on any
stdout; health gets a 30 s timeout. `usage/health-local.ts loadHealth` caches the last
reading in LocalStorage (`claude-health`) and asks again only after 5 min, so the menu bar's
2 m runs mostly read the cache; a failed ask keeps the last reading. The menu bar's
Sessions section lists non-ok rows (or "All sessions healthy") and appends `!`/`✕` to the
title (routing's marks unchanged); the Detail has a `## Sessions` table per machine. A row
with a `fix` is clickable (menu bar) / an action (Detail): `launchRelogin` spawns
`~/.local/bin/claude-relogin` with the split args, detached, then HUD "Login started,
approve in the browser". **Only `claude-relogin <id> [--machine mini|macbook]` is
accepted** (`parseFixCommand`, id `[a-z0-9-]+`); anything else is rejected, never run
through a shell.

## Summary + layout

`usage/summary.ts` turns merged accounts +
`routing` into one `UsageSummary`: the **working account** (this Mac's `interactive`
pick; without the picker, the eligible account with most capacity left, flagged
"estimated"), the **pool** (weekly use weighted by plan multiple, `max20x`=20,
`max5x`=5 — a % of a 5x plan is a quarter of a 20x %; equal weights when a plan is
unknown; `left` in plan units, "6.8x of 25x"), per-account weekly **pace**
(`limits.ts weeklyPace`), and a **severity** (spill > broken [auth, exhausted,
stale or no sample] > low [pool < 15 % left] > ok). Surfaces, one hierarchy:
menu-bar title `me 9%` = working account + its weekly use; a problem swaps the `%` for a
leading mark (`▾iu 86` low, `⚠iu 89` broken, `⊘spill`) so the title keeps its width — the bar
behind the notch is full and a wider title hides the item (ring icon = pool use); dropdown = headline line, Accounts
(weekly + pace + 5h per account; a sample past the picker's 6 h limit reads "sample 7h old — skipped"), Routing (lanes grouped by account+reason in
plain words, divergences), Spend submenu; Detail = bold headline, `capacityPanel`
(pool + one column per account, pace tick, "out Fri 14:00" / "~20% at reset" /
"not pickable: …"), `capacityMetrics` row (each account's 5h, spend today / 7 days),
`## Routing` (lane table: work → account → why; machines table), then spend charts;
hub tile `me · pool 73%`. Model caps and extra usage are not read: `claude-account usage --json`
carries neither.

## Local quota

the picker side is `claude-account usage --json` through
`usage/local.ts`: no file, no fetcher spawn. When Argo and that both fail, the view shows the
no-data error (`usage/quota.ts`). Weekly-first (a Max plan's binding limit): `usage/limits.ts`
reads `seven_day`/`five_hour`, plus the weekly pace (linear projection to the reset,
`runsOutAt` when ahead). The menu-bar title is the bare weekly percent (`14%`, same as the ring;
` · 5h 85%` appended only at ≥ 80 %). ` (stale)` is appended to the title only when every account's sample is
stale or missing (`isStaleHint`), and the dropdown says when it was fetched. The menu bar fetches the **7-day**
spend series (~65 KB; the 30-day one the detail view needs is ~360 KB, 7–15 s over the mobile
router) and a failed spend fetch is one dropdown line saying why, never a title marker.

## IU API budget

the IU employee cap: **$500 over a rolling
30 days**, judged on IU's portal (cost-overview), not on our estimates. Source is
a local file, `~/.local/share/iu-portal/latest.json` (schema 1: `fetched_at`,
`limit_usd`, `window_days`, `rolling30_usd`, `can_spend_today_usd`, `daily` (31
days ascending), `top_models` (top 10), `dropoff_next7`), written by
usage-tracker's portal scraper (headless Chrome on this Mac, triggered from the
mini about every 4 h). `usage/iu-budget.ts` reads + validates it (fs only, hand
validation, never throws) and derives percent, state (`ok` < 80 %, `warn`
80–100 %, `over` > 100 %) and freshness (`stale` > 8 h, `dead` > 48 h).
**Staleness means the portal session expired** — the old file stays, so age is
the only failure signal; a `stale` percent renders `IU ~116%`, a `dead` one `IU ?` (no number claimed).
Missing file → "run `make iu-portal-login` in usage-tracker"; another `schema` →
"unknown format". Surfaces: menu-bar section "IU API · 30 days" (title gets
`IU 116%` only in warn/over), a Detail block (daily chart against the cap/30
line in `usage/heroes.ts` `iuBudgetChart`, top-models table) and the hub tile
(percent, state colour).

## Spend

argo proxy (`{baseUrl}/usage/timeseries`,
`{baseUrl}/usage/summary`), bearer token from the secrets chain.
