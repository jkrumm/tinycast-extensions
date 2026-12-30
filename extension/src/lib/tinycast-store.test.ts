// scripts/tinycast-store.py and scripts/tinycast-install.sh (`make deploy`),
// on temporary files: fake `security`, `pgrep`, `osascript` and `open` stand in
// for the MacBook.

import { afterAll, describe, expect, it } from "vitest";
import { spawnSync } from "child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";

const SCRIPTS = join(__dirname, "../../../scripts");
const SECRETS = ["apiToken", "netgearPassword", "victronKey"];

const dirs: string[] = [];
const tmp = () => {
  const dir = mkdtempSync(join(tmpdir(), "tinycast-store-"));
  dirs.push(dir);
  return dir;
};
afterAll(() =>
  dirs.forEach((d) => rmSync(d, { recursive: true, force: true })),
);

const STORE = {
  preferences: {
    apiToken: "value-of-token",
    netgearPassword: "value-of-router",
    victronKey: "value-of-victron",
    netgearHost: "http://router.example",
  },
  caches: { abc: { data: "über", n: 1.5 } },
  localStorage: { "home-status": "x" },
};

const store = (file: string, args: string[]) =>
  spawnSync(
    "python3",
    [join(SCRIPTS, "tinycast-store.py"), ...args, "--file", file],
    { encoding: "utf8" },
  );

describe("tinycast-store.py", () => {
  const write = (content: string) => {
    const path = join(tmp(), "jkrumm.json");
    writeFileSync(path, content);
    chmodSync(path, 0o600);
    return path;
  };

  it("drops the secrets, keeps everything else and prints no value", () => {
    const path = write(JSON.stringify(STORE));
    const listed = store(path, ["--list-secrets"]);
    const dropped = store(path, ["--drop-secrets"]);

    expect(listed.stdout).toBe(`${SECRETS.join("\n")}\n`);
    expect(dropped.status).toBe(0);
    expect(listed.stdout + dropped.stdout + dropped.stderr).not.toContain(
      "value-of",
    );
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
      ...STORE,
      preferences: { netgearHost: "http://router.example" },
    });
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(readdirSync(join(path, ".."))).toEqual(["jkrumm.json"]);
    expect(store(path, ["--list-secrets"]).stdout).toBe("");
  });

  it("fails on a file it cannot parse, without quoting or changing it", () => {
    const path = write('{"preferences":{"apiToken":"value-of-token"');
    const r = store(path, ["--drop-secrets"]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).not.toContain("value-of");
    expect(readFileSync(path, "utf8")).toContain("value-of-token");
  });

  it("has nothing to do without a store", () => {
    const r = store(join(tmp(), "none.json"), ["--list-secrets"]);
    expect([r.status, r.stdout]).toEqual([0, ""]);
  });
});

describe("tinycast-install.sh", () => {
  function install(opts: {
    missing?: string;
    running?: boolean;
    stays?: boolean;
    /** The app exits only after this many one-second waits. */
    quitsAfter?: number;
    copyFails?: boolean;
  }) {
    const home = tmp();
    const support = join(
      home,
      "Library/Application Support/com.abueammar.tinycast",
    );
    const installed = join(support, "extensions/jkrumm");
    const data = join(support, "extension-data/jkrumm.json");
    const build = join(home, "build");
    const bin = join(home, "bin");
    for (const dir of [installed, join(data, ".."), build, bin]) {
      mkdirSync(dir, { recursive: true });
    }
    writeFileSync(join(installed, "package.json"), "same");
    writeFileSync(join(build, "package.json"), "same");
    writeFileSync(join(build, "command.js"), "new");
    writeFileSync(data, JSON.stringify(STORE));
    const app = join(home, "running");
    if (opts.running) writeFileSync(app, "");
    const calls = join(home, "calls");
    const fake = (name: string, body: string) => {
      writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    };
    fake(
      "security",
      `case "$*" in *"-a ${opts.missing ?? "none"}"*) exit 44;; esac`,
    );
    fake("pgrep", `test -f '${app}'`);
    fake(
      "osascript",
      `echo quit >>'${calls}'${opts.stays || opts.quitsAfter ? "" : `; rm '${app}'`}`,
    );
    // Like the real one, it starts nothing while the app is still running
    fake(
      "open",
      `if test -f '${app}'; then echo no-op >>'${calls}'; else echo "open $*" >>'${calls}'; fi`,
    );
    const waits = join(home, "waits");
    fake(
      "sleep",
      `echo >>'${waits}'; [ $(wc -l <'${waits}') -lt ${opts.quitsAfter ?? 100000} ] || rm -f '${app}'`,
    );
    if (opts.copyFails) fake("rsync", "exit 12");
    const r = spawnSync(join(SCRIPTS, "tinycast-install.sh"), [build], {
      encoding: "utf8",
      env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}` },
    });
    return {
      status: r.status,
      output: r.stdout + r.stderr,
      calls: existsSync(calls) ? readFileSync(calls, "utf8") : "",
      preferences: Object.keys(
        JSON.parse(readFileSync(data, "utf8")).preferences,
      ),
      copied: existsSync(join(installed, "command.js")),
    };
  }

  it("quits, drops the secrets, copies and reopens in the background", () => {
    const r = install({ running: true });
    expect(r.status).toBe(0);
    expect(r.calls).toBe("quit\nopen -g -a Tinycast\n");
    expect(r.preferences).toEqual(["netgearHost"]);
    expect(r.copied).toBe(true);
    expect(r.output).not.toContain("value-of");
  });

  it("does not start an app that was not running", () => {
    const r = install({});
    expect([r.status, r.calls, r.copied]).toEqual([0, "", true]);
    expect(r.preferences).toEqual(["netgearHost"]);
  });

  it.each(SECRETS)("changes nothing when the Keychain has no %s", (key) => {
    const r = install({ running: true, missing: key });
    expect(r.status).not.toBe(0);
    expect(r.output).toContain(`no ${key}`);
    expect([r.calls, r.copied, r.preferences.length]).toEqual(["", false, 4]);
  });

  it("changes nothing when the app does not quit", () => {
    const r = install({ running: true, stays: true });
    expect(r.status).not.toBe(0);
    expect(r.calls).toBe("quit\nno-op\n");
    expect([r.copied, r.preferences.length]).toEqual([false, 4]);
  });

  it("reopens an app whose quit lands after the deploy gave up", () => {
    const r = install({ running: true, quitsAfter: 45 });
    expect(r.status).not.toBe(0);
    expect(r.calls).toBe("quit\nopen -g -a Tinycast\n");
    expect([r.copied, r.preferences.length]).toEqual([false, 4]);
  });

  it("reopens the app after a failed copy", () => {
    const r = install({ running: true, copyFails: true });
    expect(r.status).toBe(12);
    expect(r.calls).toBe("quit\nopen -g -a Tinycast\n");
  });
});
