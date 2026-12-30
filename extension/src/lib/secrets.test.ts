import { describe, it, expect } from "vitest";
import {
  getSecret,
  resolveSecret,
  SecretUnavailableError,
  SecretRunner,
  KeychainOnlyRunner,
} from "./secrets";

class FakeRunner implements SecretRunner {
  public calls: { bin: string; args: string[] }[] = [];

  constructor(private responses: Record<string, string | Error> = {}) {}

  async exec(bin: string, args: string[]): Promise<string> {
    this.calls.push({ bin, args });
    const key = `${bin} ${args[0]}`;
    const response = this.responses[key];
    if (response instanceof Error) throw response;
    if (response === undefined) throw new Error(`no fake response for ${key}`);
    return response;
  }
}

const REF = "op://common/api/SECRET";

describe("resolveSecret", () => {
  it("takes the Keychain answer and does not ask 1Password", async () => {
    const runner = new FakeRunner({
      "/usr/bin/security find-generic-password": "cached-token\n",
    });
    const value = await resolveSecret({ key: "apiToken", ref: REF, runner });
    expect(value).toBe("cached-token");
    expect(runner.calls.map((c) => c.bin)).toEqual(["/usr/bin/security"]);
  });

  it("falls back to 1Password when Keychain is empty, then caches it", async () => {
    const runner = new FakeRunner({
      "/usr/bin/security find-generic-password": new Error("not found"),
      "/opt/homebrew/bin/op read": "from-1password\n",
      "/usr/bin/security add-generic-password": "",
    });
    const value = await resolveSecret({ key: "apiToken", ref: REF, runner });
    expect(value).toBe("from-1password");

    const writeCall = runner.calls.find((c) =>
      c.args.includes("add-generic-password"),
    );
    expect(writeCall?.args).toEqual([
      "add-generic-password",
      "-U",
      "-s",
      "tinycast-extensions",
      "-a",
      "apiToken",
      "-w",
      "from-1password",
    ]);
  });

  it("passes --account tkrumm to op read", async () => {
    const runner = new FakeRunner({
      "/usr/bin/security find-generic-password": new Error("not found"),
      "/opt/homebrew/bin/op read": "value\n",
      "/usr/bin/security add-generic-password": "",
    });
    await resolveSecret({ key: "netgearPassword", ref: REF, runner });
    const opCall = runner.calls.find((c) => c.bin === "/opt/homebrew/bin/op");
    expect(opCall?.args).toEqual(["read", REF, "--account", "tkrumm"]);
  });

  it("throws SecretUnavailableError when all three fail", async () => {
    const runner = new FakeRunner({
      "/usr/bin/security find-generic-password": new Error("not found"),
      "/opt/homebrew/bin/op read": new Error("not signed in"),
    });
    await expect(
      resolveSecret({ key: "netgearPassword", ref: REF, runner }),
    ).rejects.toThrow(SecretUnavailableError);
    await expect(
      resolveSecret({ key: "netgearPassword", ref: REF, runner }),
    ).rejects.toThrow(/make secrets/);
  });

  it("still resolves even when the Keychain cache write fails", async () => {
    const runner = new FakeRunner({
      "/usr/bin/security find-generic-password": new Error("not found"),
      "/opt/homebrew/bin/op read": "from-1password\n",
      "/usr/bin/security add-generic-password": new Error("disk full"),
    });
    const value = await resolveSecret({ key: "apiToken", ref: REF, runner });
    expect(value).toBe("from-1password");
  });
});

describe("getSecret", () => {
  const prefs = {
    apiTokenRef: "op://v/api/field",
    netgearPasswordRef: "op://v/router/field",
    victronKeyRef: "op://v/victron/field",
  };

  it.each([
    ["apiToken", prefs.apiTokenRef],
    ["netgearPassword", prefs.netgearPasswordRef],
    ["victronKey", prefs.victronKeyRef],
  ] as const)(
    "resolves %s by its Keychain account and ref",
    async (key, ref) => {
      const runner = new FakeRunner({
        "/usr/bin/security find-generic-password": new Error("not found"),
        "/opt/homebrew/bin/op read": "from-op\n",
        "/usr/bin/security add-generic-password": "",
      });
      expect(await getSecret(key, prefs, runner)).toBe("from-op");
      expect(runner.calls[0].args).toContain(key);
      expect(runner.calls[1].args).toContain(ref);
    },
  );

  it("reads no setting: a password left in the preferences is ignored", async () => {
    const runner = new FakeRunner({
      "/usr/bin/security find-generic-password": "from-keychain\n",
    });
    const stale = { ...prefs, apiToken: "from-setting" };
    expect(await getSecret("apiToken", stale, runner)).toBe("from-keychain");
  });
});

describe("KeychainOnlyRunner", () => {
  it("refuses 1Password — an unattended run must never raise a biometric prompt", async () => {
    await expect(
      new KeychainOnlyRunner().exec("/opt/homebrew/bin/op", ["read", REF]),
    ).rejects.toThrow(/not allowed unattended/);
  });

  it("makes resolveSecret end in SecretUnavailableError when Keychain is empty", async () => {
    // a runner that behaves like the keychain-only one on an empty Keychain
    const runner: SecretRunner = {
      exec: (bin) =>
        bin === "/usr/bin/security"
          ? Promise.reject(new Error("not found"))
          : new KeychainOnlyRunner().exec(bin, []),
    };
    await expect(
      resolveSecret({ key: "victronKey", ref: REF, runner }),
    ).rejects.toBeInstanceOf(SecretUnavailableError);
  });
});
