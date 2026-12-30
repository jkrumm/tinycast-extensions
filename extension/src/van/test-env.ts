// Vitest setup (unit and e2e projects): points the van store at a throwaway
// directory — never the real ~/.local/state/van-sampler — and registers the
// fake host's paths. Test helpers `clearVanState` / `vanStatePath` reset and
// address that directory
// (the logs go to a second one).

import { environment } from "@raycast/api";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterAll } from "vitest";
import { setDefaultSecretRunner } from "../lib/secrets";
import { configureVanRuntime } from "./runtime";
import { vanDir, vanLogDir } from "./store";

const stateDir = mkdtempSync(join(tmpdir(), "van-state-"));
process.env.VAN_SAMPLER_DIR = stateDir;
const logDir = mkdtempSync(join(tmpdir(), "van-logs-"));
process.env.VAN_SUPPORT_DIR = logDir;
delete process.env.VAN_BLE_BIN;

export const TEST_VICTRON_KEY = "adeccb947395801a4dd45a2eaa44bf17";

// No test reaches the real Keychain or 1Password: this runner answers the
// Victron key lookup and fails the suite on any other call.
const unexpected: string[] = [];
setDefaultSecretRunner({
  async exec(bin, args) {
    if (args[0] === "find-generic-password" && args.includes("victronKey")) {
      return TEST_VICTRON_KEY;
    }
    unexpected.push(`${bin} ${args[0]}`);
    throw new Error(`unexpected secret lookup in a test: ${bin} ${args[0]}`);
  },
});

configureVanRuntime(() => ({
  assetsDir: environment.assetsPath,
  preferences: {
    apiTokenRef: "",
    baseUrl: "",
    netgearPasswordRef: "",
    victronKeyRef: "",
  },
}));

afterAll(() => {
  if (unexpected.length) {
    throw new Error(`unexpected secret lookups: ${unexpected.join(", ")}`);
  }
  rmSync(stateDir, { recursive: true, force: true });
  rmSync(logDir, { recursive: true, force: true });
});

export function clearVanState(): void {
  rmSync(vanDir(), { recursive: true, force: true });
  rmSync(vanLogDir(), { recursive: true, force: true });
}

export const vanStatePath = (name: string): string => join(vanDir(), name);
export const vanLogPath = (name: string): string => join(vanLogDir(), name);
