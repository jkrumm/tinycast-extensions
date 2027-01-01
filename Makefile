.PHONY: swift-lint swift-typecheck help install van-sampler-build van-sampler-spike van-sampler-notify-test van-sampler-setup van-sampler-teardown van-sampler-status watchdog-setup watchdog-teardown watchdog-status build helper deploy check test lint typecheck clean secrets secrets-clear icons status e2e e2e-live fake-router previews van-eval tinycast-version van-sampler-check hyper-sheet version

EXT_DIR := extension
RAY := node_modules/.bin/ray

SECRETS_SERVICE := tinycast-extensions
API_TOKEN_REF := op://common/api/SECRET
NETGEAR_PASSWORD_REF := op://Private/Netgear M2 Jo/Admin Passwort
VICTRON_KEY_REF := op://Private/Solar Camper Victron/Instant Readout Key
OP_ACCOUNT := tkrumm

help: ## Show this help
	@grep -E '^[a-zA-Z0-9_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-12s\033[0m %s\n", $$1, $$2}'

install: ## Install dependencies (frozen lockfile)
	cd $(EXT_DIR) && bun install --frozen-lockfile

# One compiler flag list for both builds of a helper (scripts/van-sampler-build.sh reads it too).
SWIFTC_FLAGS_FILE := scripts/swiftc-flags
SWIFTC_FLAGS := $(shell cat $(SWIFTC_FLAGS_FILE))

HELPER_SRC := $(EXT_DIR)/helpers/van-ble/main.swift
HELPER_BIN := $(EXT_DIR)/assets/van-ble
LLM_SRC := $(EXT_DIR)/helpers/apple-llm/main.swift
LLM_BIN := $(EXT_DIR)/assets/apple-llm

# The Van Power BLE helper (Swift, CoreBluetooth + CommonCrypto, no deps) is
# spawned by the extension from environment.assetsPath. Tinycast is the
# TCC-responsible process, so this stays a bare binary — no .app, no agent.
helper: $(HELPER_BIN) $(LLM_BIN) ## Compile and --selftest the Swift helpers whose main.swift is newer than the binary

# Built aside, moved into place only after its selftest, which guards the Bluetooth write allowlist.
# The temporary file keeps the binary's name (swiftc signs under it) and stays outside assets/.
HELPER_TMP := $(EXT_DIR)/.helper-build

define build-helper
@mkdir -p $(@D) $(HELPER_TMP)
swiftc -O $(SWIFTC_FLAGS) -o $(HELPER_TMP)/$(@F) $<
@printf '$(@F) selftest: ' && $(HELPER_TMP)/$(@F) --selftest
@mv $(HELPER_TMP)/$(@F) $@
endef

$(HELPER_BIN): $(HELPER_SRC) $(SWIFTC_FLAGS_FILE)
	$(build-helper)

$(LLM_BIN): $(LLM_SRC) $(SWIFTC_FLAGS_FILE)
	$(build-helper)

build: helper ## Build the extension for Tinycast/Raycast "Add from folder"
	cd $(EXT_DIR) && $(RAY) build -e dist -o build
	@echo ""
	@echo "Built to $(EXT_DIR)/build/ — run 'make deploy' to update Tinycast (first install: Add from folder → $(CURDIR)/$(EXT_DIR)/build)"

# "Add from folder" is a one-time copy and re-adding does not reliably
# replace it, so deploy does that copy itself: package.json, built commands
# and assets/, never source maps. Tinycast reads a command's JS on each run and
# rescans manifests only at launch (scripts/tinycast-install.sh restarts it then).
deploy: build ## Build and copy straight into Tinycast's installed extension
	@scripts/tinycast-install.sh "$(CURDIR)/$(EXT_DIR)/build"
	@launchctl print gui/$$(id -u)/com.jkrumm.netgear-watchdog >/dev/null 2>&1 || echo "note: com.jkrumm.netgear-watchdog is not loaded — expected while parked (docs/netgear-m2.md, The view, the watchdog job and the log). Re-arm: make watchdog-setup"
	@mkdir -p "$(dir $(DEPLOYED_SHA))" && git rev-parse HEAD > "$(DEPLOYED_SHA)"

# The commit the installed extension was built from; `make version` reads it.
DEPLOYED_SHA := $(HOME)/.local/state/tinycast-extensions/deployed-sha

# Tinycast is installed on the MacBook only; the Watch runs this on the mini, so without a local record it asks the MacBook.
version: ## Print the commit sha the installed extension was deployed from (reads the MacBook's record when run elsewhere)
	@sha=$$(cat "$(DEPLOYED_SHA)" 2>/dev/null || ssh -o BatchMode=yes -o ConnectTimeout=10 iumac 'cat ~/.local/state/tinycast-extensions/deployed-sha' 2>/dev/null) || { echo "version: no deployed-sha record, here or on the MacBook: nothing was deployed" >&2; exit 1; }; \
		printf '%s\n' "$$sha" | grep -Eq '^[0-9a-f]{7,64}$$' && [ "$$(printf '%s\n' "$$sha" | wc -l)" -eq 1 ] || { echo "version: the deployed-sha record does not hold one commit sha" >&2; exit 1; }; \
		echo "$$sha"

typecheck: ## bun check: type errors of the extension and its scripts
	cd $(EXT_DIR) && bun check --no-script && bun check --no-script -p tsconfig.scripts.json

# Not `ray lint`: its manifest check looks the author up on raycast.com and
# fails for an account that doesn't exist — this extension is never published.
lint: ## eslint + prettier (what ray lint runs, minus the Store owner lookup)
	cd $(EXT_DIR) && bunx eslint src scripts && bunx prettier --check src scripts

SWIFT_DIRS := $(EXT_DIR)/helpers $(EXT_DIR)/scripts
SWIFT_STANDARD := $(EXT_DIR)/node_modules/.bin/basalt-swift-standard

swift-lint: ## swift format, SwiftLint and the shared Swift standard (basalt-config), every finding is an error
	swift format lint --strict -r $(SWIFT_DIRS)
	"$$($(SWIFT_STANDARD) tool swiftlint)" lint --strict --no-cache --quiet
	$(SWIFT_STANDARD) check

# Warnings are errors here only, never in a build: make deploy compiles on the MacBook, whose compiler may differ.
swift-typecheck: ## Typecheck every Swift file, warnings as errors
	@for file in $(EXT_DIR)/helpers/*/main.swift $(EXT_DIR)/scripts/*.swift; do \
		echo "swiftc -typecheck $$file"; \
		swiftc -typecheck $(SWIFTC_FLAGS) -warnings-as-errors "$$file" || exit 1; \
	done

test: ## Run the unit test suite
	cd $(EXT_DIR) && bun run test

e2e: ## Run the e2e render harness — mounts every command's real React tree against fixtures, catches render crashes before Tinycast does
	cd $(EXT_DIR) && bun run e2e

e2e-live: ## E2E_LIVE=1 required — also renders netgear/battery/claude-usage against real sources (read-only), writes markdown to /tmp/tinycast-e2e
	cd $(EXT_DIR) && E2E_LIVE=1 bun run e2e

fake-router: ## Run the fake Netgear M2 on 127.0.0.1:8188 (password "fake", or FAKE_ROUTER_PASSWORD) — point the netgearHost preference at it to click-test without the real router; Ctrl-C stops it
	cd $(EXT_DIR) && bun scripts/fake-router.ts

previews: ## Render every production hero + the chart gallery to /tmp/tinycast-previews/*.{dark,light}.png and sheet-*.png (ARGS="usage --coresvg" to filter / use macOS' own SVG decoder)
	cd $(EXT_DIR) && bun scripts/chart-previews.ts $(ARGS)

van-eval: ## SoC estimator tuning loop: replay the estimator leave-one-out over van-log.jsonl / van-trends.jsonl from ~/.local/state/van-sampler (ARGS="<log-dir>" to override)
	cd $(EXT_DIR) && bun scripts/van-eval.ts $(ARGS)

hyper-sheet: ## Printable Hyper key sheet from the live settings → build/hyper-sheet.{html,pdf,png} (pdf/png need Google Chrome)
	cd $(EXT_DIR) && bun scripts/hyper-sheet.ts $(CURDIR)/build

VANS_LABEL := com.jkrumm.van-sampler
VANS_PLIST := $(HOME)/Library/LaunchAgents/$(VANS_LABEL).plist
VANS_BIN := $(HOME)/.local/libexec/van-sampler/van-ble

# The signed van-ble is the launchd PROGRAM so macOS attributes Bluetooth to it, not to Tinycast
# (docs/van-sampler-tcc.md). Source and Info.plist unchanged + same identity = same file = same grant.
van-sampler-build: ## MacBook: build + sign the launchd van-ble (embedded Info.plist) into ~/.local/libexec/van-sampler
	@scripts/van-sampler-build.sh

van-sampler-spike: van-sampler-build ## MacBook, logged in, Tinycast quits itself: the Bluetooth TCC spike — prints `VAN-SAMPLER SPIKE: PASS|FAIL`, exit 0|1
	@scripts/van-sampler-spike.sh

van-sampler-notify-test: ## MacBook: post the low-battery-style notification from a launchd job (what the sampler does)
	@scripts/van-sampler-spike.sh --notify

# scripts/van-sampler-gate.sh refuses unless the spike passed for THIS binary (hash match): otherwise the daemon
# would be killed or refused on its first scan (docs/van-sampler-tcc.md has the .app fallback).
van-sampler-setup: van-sampler-build ## MacBook: render + load the 15 min van-sampler LaunchAgent (jobrun, signed van-ble) — only after a passing spike
	@test -x "$(HOME)/.local/bin/jobrun" || { echo "jobrun missing — run 'make setup' in dotfiles first"; exit 1; }
	@command -v bun >/dev/null || { echo "bun not on PATH"; exit 1; }
	@scripts/van-sampler-gate.sh
	@mkdir -p "$(HOME)/Library/LaunchAgents" "$(HOME)/Library/Logs"
	@sed -e 's|__HOME__|$(HOME)|g' -e 's|__REPO__|$(CURDIR)|g' launchd/$(VANS_LABEL).plist.tmpl > "$(VANS_PLIST).new"
	@plutil -lint "$(VANS_PLIST).new" >/dev/null
	@mv "$(VANS_PLIST).new" "$(VANS_PLIST)"
	@launchctl bootout gui/$$(id -u)/$(VANS_LABEL) 2>/dev/null || true
	@launchctl bootstrap gui/$$(id -u) "$(VANS_PLIST)"
	@echo "  ✓ $(VANS_LABEL) loaded (every 15 min); log: ~/Library/Logs/van-sampler.log"

van-sampler-teardown: ## Unload the van-sampler LaunchAgent and drop its jobrun record (state + grant kept)
	@launchctl bootout gui/$$(id -u)/$(VANS_LABEL) 2>/dev/null || true
	@rm -f "$(VANS_PLIST)" "$(HOME)/.local/state/jobs/$(VANS_LABEL).json"
	@echo "  ✓ $(VANS_LABEL) torn down (~/.local/state/van-sampler kept)"

van-sampler-status: ## Is the van-sampler loaded, what does jobrun's record say, how old is its state
	@launchctl print gui/$$(id -u)/$(VANS_LABEL) 2>/dev/null | grep -E 'state =|last exit code|runs =' || echo "  ✗ not loaded"
	@jobs-grade --table 2>/dev/null | grep van-sampler || echo "  no jobrun record yet"
	@ls -l "$(HOME)/.local/state/van-sampler/" 2>/dev/null || echo "  no state dir yet"

WATCHDOG_LABEL := com.jkrumm.netgear-watchdog
WATCHDOG_PLIST := $(HOME)/Library/LaunchAgents/$(WATCHDOG_LABEL).plist

# Rolling back to a Tinycast-hosted watchdog: run `make watchdog-teardown` first, or two watchdogs mutate the router.
# Not `ray build`/`deploy`: the watchdog is a launchd job, not part of the Tinycast bundle.
watchdog-setup: ## MacBook: render + load the 60 s netgear-watchdog LaunchAgent (wrapped in jobrun)
	@test -x "$(HOME)/.local/bin/jobrun" || { echo "jobrun missing — run 'make setup' in dotfiles first"; exit 1; }
	@command -v bun >/dev/null || { echo "bun not on PATH"; exit 1; }
	@mkdir -p "$(HOME)/Library/LaunchAgents" "$(HOME)/Library/Logs"
	@sed -e 's|__HOME__|$(HOME)|g' -e 's|__REPO__|$(CURDIR)|g' launchd/$(WATCHDOG_LABEL).plist.tmpl > "$(WATCHDOG_PLIST).new"
	@plutil -lint "$(WATCHDOG_PLIST).new" >/dev/null
	@mv "$(WATCHDOG_PLIST).new" "$(WATCHDOG_PLIST)"
	@launchctl bootout gui/$$(id -u)/$(WATCHDOG_LABEL) 2>/dev/null || true
	@launchctl bootstrap gui/$$(id -u) "$(WATCHDOG_PLIST)"
	@echo "  ✓ $(WATCHDOG_LABEL) loaded (every 60 s); log: ~/Library/Logs/netgear-watchdog.log"

watchdog-teardown: ## Unload the netgear-watchdog LaunchAgent and drop its jobrun record
	@launchctl bootout gui/$$(id -u)/$(WATCHDOG_LABEL) 2>/dev/null || true
	@rm -f "$(WATCHDOG_PLIST)" "$(HOME)/.local/state/jobs/$(WATCHDOG_LABEL).json"
	@echo "  ✓ $(WATCHDOG_LABEL) torn down (state in ~/.local/state/netgear-watchdog kept)"

watchdog-status: ## Is the watchdog loaded and what does jobrun's record say
	@launchctl print gui/$$(id -u)/$(WATCHDOG_LABEL) 2>/dev/null | grep -E 'state =|last exit code|runs =' || echo "  ✗ not loaded"
	@jobs-grade --table 2>/dev/null | grep netgear-watchdog || echo "  no jobrun record yet"

check: swift-lint swift-typecheck helper typecheck lint test e2e ## Swift lint + typecheck, helper selftest, then typecheck, lint, test, e2e

clean: ## Remove build artifacts
	rm -rf $(EXT_DIR)/dist $(EXT_DIR)/build

secrets: ## Pre-seed Keychain from 1Password (one biometric pass) so Tinycast never has to prompt
	@echo "Resolving apiToken from $(API_TOKEN_REF)…"
	@API_TOKEN=$$(op read "$(API_TOKEN_REF)" --account $(OP_ACCOUNT)) && \
		security add-generic-password -U -s $(SECRETS_SERVICE) -a apiToken -w "$$API_TOKEN"
	@echo "Resolving netgearPassword from $(NETGEAR_PASSWORD_REF)…"
	@NETGEAR_PW=$$(op read "$(NETGEAR_PASSWORD_REF)" --account $(OP_ACCOUNT)) && \
		security add-generic-password -U -s $(SECRETS_SERVICE) -a netgearPassword -w "$$NETGEAR_PW"
	@echo "Cached apiToken + netgearPassword in Keychain (service: $(SECRETS_SERVICE))."
	@echo "Resolving victronKey from $(VICTRON_KEY_REF)…"
	@VICTRON_KEY=$$(op read "$(VICTRON_KEY_REF)" --account $(OP_ACCOUNT) 2>/dev/null) && \
		security add-generic-password -U -s $(SECRETS_SERVICE) -a victronKey -w "$$VICTRON_KEY" && \
		echo "Cached victronKey in Keychain." || \
		echo "victronKey skipped — $(VICTRON_KEY_REF) not found (add the field in 1Password, then re-run make secrets)."

secrets-clear: ## Remove cached Keychain entries (forces re-resolution from 1Password next time)
	-security delete-generic-password -s $(SECRETS_SERVICE) -a apiToken
	-security delete-generic-password -s $(SECRETS_SERVICE) -a netgearPassword
	-security delete-generic-password -s $(SECRETS_SERVICE) -a victronKey
	@echo "Cleared cached secrets from Keychain (service: $(SECRETS_SERVICE))."

status: ## Debug readout: command metadata, watchdog log, LocalStorage sizes, deployed-vs-built check; fails on a store over its size limit
	python3 scripts/tinycast-status.py

NETGEAR_LOG := $(HOME)/Library/Application Support/com.abueammar.tinycast/extension-support/jkrumm/netgear.log

logs: ## Last 100 lines of the extension's own Netgear action log (console.log is dead in Tinycast)
	@test -f "$(NETGEAR_LOG)" && tail -n 100 "$(NETGEAR_LOG)" || echo "No log yet: $(NETGEAR_LOG)"

van-sampler-check: ## Judge the van-sampler background runs; ARGS="--wait 2" blocks for the next two and checks each
	@python3 scripts/van-sampler-check.py $(ARGS)

TINYCAST_APP := /Applications/Tinycast.app
TINYCAST_VERIFIED := 2026-11-24

tinycast-version: ## Installed Tinycast vs latest stable upstream release + extension-runtime commits since SINCE (default: last skill verification)
	@echo "installed: $$(defaults read '$(TINYCAST_APP)/Contents/Info' CFBundleShortVersionString)"
	@echo "latest:    $$(gh api repos/abue-ammar/tinycast/releases/latest --jq '.tag_name')"
	@echo "--- commits since $${SINCE:-$(TINYCAST_VERIFIED)} touching the extension runtime (see .claude/skills/tinycast/SKILL.md § Checking upstream)"
	@for p in Tinycast/Features/Extensions Scripts/raycast-runtime docs/features/extensions.md; do \
		gh api "repos/abue-ammar/tinycast/commits?sha=main&since=$${SINCE:-$(TINYCAST_VERIFIED)}T00:00:00Z&per_page=100&path=$$p" \
			--jq '.[]|"\(.sha[0:7]) \(.commit.author.date[0:10]) \(.commit.message|split("\n")[0])"'; \
	done | sort -u -k2,2r -k1,1

icons: ## Regenerate 512x512 PNG command icons from assets/src/*.svg via rsvg-convert
	@mkdir -p $(EXT_DIR)/assets
	@for svg in $(EXT_DIR)/assets/src/*.svg; do \
		name=$$(basename "$$svg" .svg); \
		rsvg-convert -w 512 -h 512 "$$svg" -o "$(EXT_DIR)/assets/$$name.png"; \
		echo "Generated $(EXT_DIR)/assets/$$name.png"; \
	done
