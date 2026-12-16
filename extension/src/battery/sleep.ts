// Whether the MacBook sleeps at all (`pmset disablesleep`, the one switch that
// also keeps a closed, undocked lid awake) and whether root is reachable right
// now. The company MDM grants admin only temporarily, so the Battery command
// checks the admin group before it raises the password dialog.

import { execFile } from "child_process";
import { userInfo } from "os";

export interface SleepControl {
  // `pmset -g` SleepDisabled: true = never sleeps, lid closed or on battery
  // included; null = unreadable.
  sleepDisabled: boolean | null;
  // In the admin group per the directory: the macOS password dialog can grant
  // root. Not `id -Gn`, which answers for the calling process — a Tinycast
  // started before Self Service granted admin would miss it.
  admin: boolean;
}

// Port: stdout on exit 0, else rejects with stderr or the spawn error.
export type Exec = (file: string, args: string[]) => Promise<string>;

// Long enough for the owner to answer the password dialog.
const TIMEOUT_MS = 120_000;

const exec: Exec = (file, args) =>
  new Promise((resolve, reject) => {
    execFile(file, args, { timeout: TIMEOUT_MS }, (error, stdout, stderr) => {
      if (!error) return resolve(String(stdout));
      reject(new Error(String(stderr).trim() || error.message));
    });
  });

export const NO_ADMIN =
  "No admin rights right now: get them (Self Service), then try again";

export function parseSleepDisabled(pmset: string): boolean | null {
  const match = pmset.match(/^\s*SleepDisabled\s+([01])\s*$/m);
  return match ? match[1] === "1" : null;
}

// `dseditgroup -o checkmember` exits 0 only for a member.
const isAdmin = (run: Exec, user: string): Promise<boolean> =>
  run("/usr/sbin/dseditgroup", ["-o", "checkmember", "-m", user, "admin"]).then(
    () => true,
    () => false,
  );

export async function readSleepControl(
  run: Exec = exec,
  user: string = userInfo().username,
): Promise<SleepControl> {
  const [pmset, admin] = await Promise.all([
    run("/usr/bin/pmset", ["-g"]).catch(() => ""),
    isAdmin(run, user),
  ]);
  return { sleepDisabled: parseSleepDisabled(pmset), admin };
}

// Raises the macOS admin password dialog. Rejects with NO_ADMIN before any
// dialog when the owner holds no admin rights, and with "Cancelled" when the
// dialog is dismissed (AppleScript error -128).
export async function setSleepDisabled(
  disabled: boolean,
  run: Exec = exec,
): Promise<void> {
  const { admin } = await readSleepControl(run);
  if (!admin) throw new Error(NO_ADMIN);
  const script = `do shell script "/usr/bin/pmset -a disablesleep ${disabled ? 1 : 0}" with administrator privileges`;
  try {
    await run("/usr/bin/osascript", ["-e", script]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(/-128/.test(message) ? "Cancelled" : message);
  }
}

export function sleepLine(sleep: SleepControl): string {
  const state =
    sleep.sleepDisabled === true
      ? "**Sleep off**: stays awake with the lid closed, on battery too"
      : sleep.sleepDisabled === false
        ? "Sleep normal: the lid closed (no dock) sleeps"
        : "Sleep setting unreadable";
  const admin = sleep.admin
    ? "admin rights: yes"
    : "admin rights: none right now (needed to change it)";
  return `${state} · ${admin}`;
}
