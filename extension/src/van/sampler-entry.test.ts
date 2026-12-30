// Smoke test of the launchd entry (scripts/van-sampler.ts) as a real bun
// process: a fake helper script stands in for van-ble, the state and support
// dirs are tmp. The Victron key is resolved from the Keychain only (a miss is
// "no solar decode") and goes to the fake helper's stdin, never to the output.

import { afterAll, describe, expect, it } from "vitest";
import { spawnSync } from "child_process";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { HELPER_FULL } from "./fixtures";

const hasBun = spawnSync("bun", ["--version"]).status === 0;
const ENTRY = join(__dirname, "../../scripts/van-sampler.ts");
const SECRETS = join(__dirname, "../lib/secrets.ts");
const dirs: string[] = [];
const tmp = (prefix: string) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
};
afterAll(() =>
  dirs.forEach((d) => rmSync(d, { recursive: true, force: true })),
);

function run(opts: {
  helperOutput?: unknown;
  paused?: boolean;
  noSupportDir?: boolean;
}) {
  const stateDir = tmp("van-entry-state-");
  const supportDir = tmp("van-entry-support-");
  const binDir = tmp("van-entry-bin-");
  const bin = join(binDir, "van-ble");
  const keySeen = join(binDir, "key");
  // Preloaded into the real process: it never asks the real Keychain or op.
  // (secrets.ts calls both by absolute path, so a fake on PATH would be skipped.)
  const preload = join(binDir, "fake-secrets.ts");
  writeFileSync(
    preload,
    `import { setDefaultSecretRunner } from ${JSON.stringify(SECRETS)};
setDefaultSecretRunner({ exec: async () => "fake-victron-key" });\n`,
  );
  writeFileSync(
    bin,
    `#!/bin/sh\ncat >'${keySeen}'\necho '${JSON.stringify(opts.helperOutput ?? HELPER_FULL)}'\n`,
  );
  chmodSync(bin, 0o755);
  if (opts.paused) writeFileSync(join(stateDir, "paused"), "1");
  const result = spawnSync("bun", ["--preload", preload, ENTRY], {
    encoding: "utf8",
    timeout: 60_000,
    env: {
      ...process.env,
      VAN_SAMPLER_DIR: stateDir,
      VAN_SUPPORT_DIR: opts.noSupportDir ? "" : supportDir,
      VAN_BLE_BIN: bin,
    },
  });
  return { ...result, stateDir, supportDir, keySeen };
}

describe.skipIf(!hasBun)("scripts/van-sampler.ts", () => {
  it("one run prints the subtitle, exits 0 and writes the state, the ring and the capture log", () => {
    const r = run({});
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toMatch(/^98 % · \d\d:\d\d$/);
    expect(readFileSync(r.keySeen, "utf8")).toBe("fake-victron-key");
    expect(r.stdout).not.toContain("fake-victron-key");
    expect(existsSync(join(r.stateDir, "sampler.json"))).toBe(true);
    const ring = JSON.parse(
      readFileSync(join(r.stateDir, "van-history.json"), "utf8"),
    );
    expect(ring).toHaveLength(1);
    expect(ring[0]).toMatchObject({ soc: 98 });
    expect(readFileSync(join(r.supportDir, "van-log.jsonl"), "utf8")).toContain(
      '"source":"background"',
    );
  });

  it("without VAN_SUPPORT_DIR the logs go to the state dir", () => {
    const r = run({ noSupportDir: true });
    expect(r.status).toBe(0);
    expect(existsSync(join(r.stateDir, "van-log.jsonl"))).toBe(true);
  });

  it("the pause flag file makes a run return at once", () => {
    const r = run({ paused: true });
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe("Paused");
    expect(existsSync(join(r.stateDir, "van-history.json"))).toBe(false);
  });

  it("nothing found is an outcome: exit 0, the subtitle says so, no ring file", () => {
    const r = run({
      helperOutput: { battery: null, victron: null, errors: ["bluetooth-off"] },
    });
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe("Bluetooth off");
    expect(existsSync(join(r.stateDir, "van-history.json"))).toBe(false);
  });
});
