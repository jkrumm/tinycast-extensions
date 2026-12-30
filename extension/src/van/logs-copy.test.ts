// scripts/van-logs-copy.sh (run by `make deploy`) against two temporary launcher
// support folders: HOME is a tmp dir, `launchctl` a stub on PATH.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnSync } from "child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";

const SCRIPT = join(__dirname, "../../../scripts/van-logs-copy.sh");
const STABLE = "com.abueammar.tinycast";
const BETA = "com.tinycast.app.beta";

let home = "";
const source = (launcher: string, name: string) =>
  join(
    home,
    "Library/Application Support",
    launcher,
    "extension-support/jkrumm",
    name,
  );
const target = (name: string) => join(home, ".local/state/van-sampler", name);
const archived = (launcher: string, name: string) =>
  target(join("archive", launcher, name));
const read = (path: string) => readFileSync(path, "utf8");
const put = (path: string, content: string) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
};
const stub = (name: string, body: string) => {
  put(join(home, "bin", name), `#!/bin/sh\n${body}\n`);
  chmodSync(join(home, "bin", name), 0o755);
};
const run = () =>
  spawnSync("bash", [SCRIPT], {
    encoding: "utf8",
    env: {
      ...process.env,
      HOME: home,
      PATH: `${join(home, "bin")}:${process.env.PATH}`,
    },
  });

const log = (...times: number[]) =>
  times.map((t) => `{"t":${t},"source":"open"}\n`).join("");
const trends = (...times: number[]) =>
  times.map((t) => `{"readAt":${t},"A":[]}\n`).join("");

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "van-logs-copy-"));
  stub("launchctl", "exit 113"); // the sampler is not loaded
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe("scripts/van-logs-copy.sh", () => {
  function seed() {
    put(source(STABLE, "van-log.jsonl"), log(1, 2));
    put(source(BETA, "van-log.jsonl"), log(1, 2, 3));
    put(source(STABLE, "van-trends.jsonl"), trends(10, 20));
    put(source(BETA, "van-trends.jsonl"), trends(5));
  }
  const sourcesUnchanged = () => {
    expect(read(source(STABLE, "van-log.jsonl"))).toBe(log(1, 2));
    expect(read(source(BETA, "van-log.jsonl"))).toBe(log(1, 2, 3));
    expect(read(source(STABLE, "van-trends.jsonl"))).toBe(trends(10, 20));
    expect(read(source(BETA, "van-trends.jsonl"))).toBe(trends(5));
  };

  it("takes the newest content of each file, archives every original and then does nothing", () => {
    seed();
    expect(run().status).toBe(0);
    expect(read(target("van-log.jsonl"))).toBe(log(1, 2, 3));
    expect(read(target("van-trends.jsonl"))).toBe(trends(10, 20));
    expect(read(archived(STABLE, "van-log.jsonl"))).toBe(log(1, 2));
    expect(read(archived(BETA, "van-trends.jsonl"))).toBe(trends(5));
    sourcesUnchanged();

    put(source(STABLE, "van-log.jsonl"), log(9));
    stub("launchctl", "exit 0"); // a loaded sampler no longer matters
    expect(run().status).toBe(0);
    expect(read(target("van-log.jsonl"))).toBe(log(1, 2, 3));
  });

  it("keeps a target's new lines behind the old ones", () => {
    seed();
    put(target("van-log.jsonl"), log(7, 8));
    expect(run().status).toBe(0);
    expect(read(target("van-log.jsonl"))).toBe(log(1, 2, 3, 7, 8));
  });

  it("repeats a run cut before the archive without double lines, also after a source grew", () => {
    seed();
    expect(run().status).toBe(0);
    rmSync(target("archive"), { recursive: true });
    expect(run().status).toBe(0);
    expect(read(target("van-log.jsonl"))).toBe(log(1, 2, 3));

    rmSync(target("archive"), { recursive: true });
    put(source(BETA, "van-log.jsonl"), log(1, 2, 3, 4));
    expect(run().status).toBe(0);
    expect(read(target("van-log.jsonl"))).toBe(log(1, 2, 3, 4));
  });

  it("stops on a wrong checksum, leaving no target and no archive", () => {
    seed();
    stub("cp", 'for last; do :; done; echo broken > "$last"');
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("checksum mismatch");
    expect(existsSync(target("van-log.jsonl"))).toBe(false);
    expect(existsSync(target("archive"))).toBe(false);
    sourcesUnchanged();
  });

  it("stops while the sampler job is loaded", () => {
    seed();
    stub("launchctl", "exit 0");
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("van-sampler-teardown");
    expect(existsSync(target("van-log.jsonl"))).toBe(false);
  });

  it("says so and succeeds without a source folder", () => {
    const r = run();
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("nothing to copy");
    expect(existsSync(target("archive"))).toBe(false);
  });
});
