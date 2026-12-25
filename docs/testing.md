# Testing

Read this before adding a view test or running the live harness. `make check` runs all of it except the live part.

## End-to-end render harness

Unit tests exercise pure logic; `make e2e` mounts a command's actual React tree: it renders every Detail/List/Grid command's real
component with `react-test-renderer` (no jsdom — see `src/e2e/render.ts`'s
header comment for why that's enough for React 19 here) against a fake
`@raycast/api`/`@raycast/utils` (`src/e2e/raycast-fake.tsx`,
`src/e2e/raycast-utils-fake.tsx`, aliased in by `vitest.e2e.config.ts`), with
each command's own data loaders mocked to a fixture. This is exactly the class
of bug a unit test can't see: `speed-test.tsx`'s null-record crash (see the
speed-test crash notes in `src/speed-test/parse.ts`) would have failed
`src/e2e/speed-test.e2e.test.tsx` on the spot. Fixture suites live at
`src/e2e/<command>.e2e.test.tsx`; assertions check for real content and use
`assertNoBadSubstrings()` to catch a `NaN`/`undefined`/`null` leaking into
rendered markdown.

`E2E_LIVE=1 make e2e-live` additionally runs `src/e2e/live.e2e.test.tsx`
(self-skipping without the env var) — the same harness, but against the real
router, `batt`/`ioreg`, the real quota loader, and the real argo proxy, for
netgear/battery/claude-usage/shortcuts/hub; speed-test renders whatever's already in
(fake, in-memory) history and never runs `networkQuality`. **Strictly
read-only**: netgear reconstructs its own client with a transport whose
`postForm` always throws — `getStatus()` never needs it — so nothing on this
path can mutate the router even by accident, and `lib/secrets`'s `getSecret`
is repointed to a Keychain-only lookup (no 1Password `op read` fallback) so a
live run never risks a biometric-prompt hang. Each command's rendered
markdown is written to `/tmp/tinycast-e2e/<command>.md` for a human to read
afterwards.

**The Swift renderer itself (how Tinycast actually paints this markdown/these
SVGs) is the one layer none of this touches** — `make e2e`/`e2e-live` prove
the React tree renders and the data is sane, not that it looks right on
screen; that's still a manual `make deploy` + open-in-Tinycast check (or
`@verifier` for a screenshot).
