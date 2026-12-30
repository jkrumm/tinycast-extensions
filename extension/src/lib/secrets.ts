// Resolution chain for values that must never live in this repo (it will go
// public) or sit in a preference, which the launcher stores as plain JSON:
// macOS Keychain, then 1Password (biometric),
// caching the 1Password result into Keychain so that's the last time it ever
// triggers a prompt. No `@raycast/api` import here — keeps this file (and
// its test) resolvable under vitest, same reason `usage/aggregate.ts` is
// split from `usage/spend.ts`. Callers pass in whatever `getPreferenceValues`
// gave them; this module never reaches into Raycast/Tinycast itself.

import { execFile } from "child_process";
import { promisify } from "util";
import type { Preferences } from "./preferences";

const execFileAsync = promisify(execFile);

const SECURITY_BIN = "/usr/bin/security";
const OP_BIN = "/opt/homebrew/bin/op";
const OP_ACCOUNT = "tkrumm";

// Single Keychain service for every secret this extension caches — entries
// are distinguished by account name (the secret key).
export const KEYCHAIN_SERVICE = "tinycast-extensions";

export type SecretKey = "apiToken" | "netgearPassword" | "victronKey";

export class SecretUnavailableError extends Error {
  constructor(key: SecretKey) {
    super(
      `No ${key} available (empty Keychain entry, 1Password unreachable) — run \`make secrets\` in tinycast-extensions.`,
    );
    this.name = "SecretUnavailableError";
  }
}

// Port — a shell-command runner. Production uses `SystemSecretRunner`
// (child_process); tests supply a fake so the chain runs with no real
// Keychain or 1Password call.
export interface SecretRunner {
  exec(bin: string, args: string[]): Promise<string>;
}

export class SystemSecretRunner implements SecretRunner {
  async exec(bin: string, args: string[]): Promise<string> {
    const { stdout } = await execFileAsync(bin, args, { encoding: "utf8" });
    return stdout;
  }
}

// The runner behind every lookup that does not pass its own. Replaceable so a
// test or a test process never reaches the real Keychain or 1Password.
let defaultRunner: SecretRunner = new SystemSecretRunner();

export function setDefaultSecretRunner(runner: SecretRunner): void {
  defaultRunner = runner;
}

// For unattended runs (a background command): Keychain only. 1Password's
// `op read` raises a biometric prompt nobody is there to answer, and a miss
// just means the secret is unavailable until `make secrets` has run.
export class KeychainOnlyRunner implements SecretRunner {
  exec(bin: string, args: string[]): Promise<string> {
    if (bin !== SECURITY_BIN) {
      return Promise.reject(new Error(`${bin} is not allowed unattended`));
    }
    return defaultRunner.exec(bin, args);
  }
}

async function readKeychain(
  runner: SecretRunner,
  key: SecretKey,
): Promise<string | null> {
  try {
    const value = await runner.exec(SECURITY_BIN, [
      "find-generic-password",
      "-s",
      KEYCHAIN_SERVICE,
      "-a",
      key,
      "-w",
    ]);
    return value.trim() || null;
  } catch {
    return null;
  }
}

async function writeKeychain(
  runner: SecretRunner,
  key: SecretKey,
  value: string,
): Promise<void> {
  try {
    // -U: update the existing entry in place rather than failing with a
    // duplicate-item error on the second run.
    await runner.exec(SECURITY_BIN, [
      "add-generic-password",
      "-U",
      "-s",
      KEYCHAIN_SERVICE,
      "-a",
      key,
      "-w",
      value,
    ]);
  } catch {
    // Best-effort cache — the caller already has the value either way, so a
    // Keychain write failure shouldn't fail the whole resolution.
  }
}

async function readOnePassword(
  runner: SecretRunner,
  ref: string,
): Promise<string | null> {
  try {
    const value = await runner.exec(OP_BIN, [
      "read",
      ref,
      "--account",
      OP_ACCOUNT,
    ]);
    return value.trim() || null;
  } catch {
    return null;
  }
}

export interface ResolveSecretOptions {
  key: SecretKey;
  ref: string;
  runner?: SecretRunner;
}

// (a) Keychain → (b) 1Password (cached into Keychain on hit).
export async function resolveSecret(
  opts: ResolveSecretOptions,
): Promise<string> {
  const { key, ref, runner = defaultRunner } = opts;

  const cached = await readKeychain(runner, key);
  if (cached) return cached;

  const fromOnePassword = await readOnePassword(runner, ref);
  if (fromOnePassword) {
    await writeKeychain(runner, key, fromOnePassword);
    return fromOnePassword;
  }

  throw new SecretUnavailableError(key);
}

const REF_PREFERENCE = {
  apiToken: "apiTokenRef",
  netgearPassword: "netgearPasswordRef",
  victronKey: "victronKeyRef",
} as const satisfies Record<SecretKey, keyof Preferences>;

// The convenience entry point every command uses:
// `await getSecret("apiToken", prefs())`.
export function getSecret(
  key: SecretKey,
  preferences: Pick<Preferences, (typeof REF_PREFERENCE)[SecretKey]>,
  runner?: SecretRunner,
): Promise<string> {
  return resolveSecret({
    key,
    ref: preferences[REF_PREFERENCE[key]] ?? "",
    runner,
  });
}
