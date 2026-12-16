import { describe, expect, it } from "vitest";
import {
  Exec,
  NO_ADMIN,
  parseSleepDisabled,
  readSleepControl,
  setSleepDisabled,
  sleepLine,
} from "./sleep";

const PMSET = (flag: 0 | 1) =>
  `System-wide power settings:\n SleepDisabled\t\t${flag}\nCurrently in use:\n standby              1\n sleep                10\n`;

function fakeExec(answers: Record<string, string | Error>) {
  const calls: string[][] = [];
  const run: Exec = async (file, args) => {
    calls.push([file, ...args]);
    const answer = answers[file];
    if (answer instanceof Error) throw answer;
    if (answer === undefined) throw new Error(`unexpected ${file}`);
    return answer;
  };
  return { run, calls };
}

describe("parseSleepDisabled", () => {
  it("reads the system-wide flag", () => {
    expect(parseSleepDisabled(PMSET(0))).toBe(false);
    expect(parseSleepDisabled(PMSET(1))).toBe(true);
  });

  it("is null when pmset prints no flag", () => {
    expect(parseSleepDisabled("")).toBeNull();
    expect(parseSleepDisabled(" sleep 10\n")).toBeNull();
  });
});

describe("readSleepControl", () => {
  it("asks the directory, not the process, about admin", async () => {
    const { run, calls } = fakeExec({
      "/usr/bin/pmset": PMSET(1),
      "/usr/sbin/dseditgroup": "yes jk is a member of admin\n",
    });
    expect(await readSleepControl(run, "jk")).toEqual({
      sleepDisabled: true,
      admin: true,
    });
    expect(calls).toContainEqual([
      "/usr/sbin/dseditgroup",
      "-o",
      "checkmember",
      "-m",
      "jk",
      "admin",
    ]);
  });

  it("degrades to unreadable and no admin when the tools fail", async () => {
    const { run } = fakeExec({
      "/usr/bin/pmset": new Error("boom"),
      "/usr/sbin/dseditgroup": new Error("boom"),
    });
    expect(await readSleepControl(run)).toEqual({
      sleepDisabled: null,
      admin: false,
    });
  });
});

describe("setSleepDisabled", () => {
  it("raises no dialog without admin rights", async () => {
    const { run, calls } = fakeExec({
      "/usr/bin/pmset": PMSET(0),
      "/usr/sbin/dseditgroup": new Error("no jk is NOT a member of admin"),
    });
    await expect(setSleepDisabled(true, run)).rejects.toThrow(NO_ADMIN);
    expect(calls.some(([file]) => file === "/usr/bin/osascript")).toBe(false);
  });

  it("runs pmset through the admin dialog", async () => {
    const { run, calls } = fakeExec({
      "/usr/bin/pmset": PMSET(1),
      "/usr/sbin/dseditgroup": "yes jk is a member of admin\n",
      "/usr/bin/osascript": "",
    });
    await setSleepDisabled(false, run);
    expect(calls).toContainEqual([
      "/usr/bin/osascript",
      "-e",
      'do shell script "/usr/bin/pmset -a disablesleep 0" with administrator privileges',
    ]);
  });

  it("reports a dismissed dialog as Cancelled", async () => {
    const { run } = fakeExec({
      "/usr/bin/pmset": PMSET(0),
      "/usr/sbin/dseditgroup": "yes jk is a member of admin\n",
      "/usr/bin/osascript": new Error("execution error: User canceled. (-128)"),
    });
    await expect(setSleepDisabled(true, run)).rejects.toThrow("Cancelled");
  });
});

describe("sleepLine", () => {
  it("warns when sleep is off and names the missing admin rights", () => {
    expect(sleepLine({ sleepDisabled: true, admin: false })).toBe(
      "**Sleep off**: stays awake with the lid closed, on battery too · admin rights: none right now (needed to change it)",
    );
    expect(sleepLine({ sleepDisabled: false, admin: true })).toBe(
      "Sleep normal: the lid closed (no dock) sleeps · admin rights: yes",
    );
  });
});
