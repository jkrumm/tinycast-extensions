import { describe, expect, it, vi } from "vitest";
import { statusJson } from "./fixtures";
import { reasonWords, runnerMenu } from "./menu";
import { parseStatus } from "./parse";
import { applyRunner, loadRunner } from "./run";

const NOW = Date.parse("2026-12-01T10:00:00Z");
const menuOf = (over: Record<string, unknown> = {}) =>
  runnerMenu(parseStatus(statusJson(over)), NOW);

describe("runnerMenu", () => {
  it.each(["serving", "blocked", "off"] as const)("%s picks its icon", (s) => {
    expect(menuOf({ state: s }).icon).toBe(s);
  });

  it("says state and reasons, slots and the factory's last probe", () => {
    expect(menuOf()).toMatchObject({
      headline: "Serving",
      details: ["Slots: 4 offered, 1 in use", "Factory last seen: 3 min ago"],
    });
    expect(
      menuOf({ state: "blocked", reasons: ["lid-closed", "vm-down"] }).headline,
    ).toBe("Blocked: lid closed without a dock, test VM is down");
    expect(menuOf({ factoryLastSeen: null }).details[1]).toBe(
      "Factory last seen: never",
    );
  });

  it("says a slot count it does not have is unknown", () => {
    expect(menuOf({ slots: { offered: 4, inUse: null } }).details[0]).toBe(
      "Slots: 4 offered, unknown in use",
    );
  });

  it.each([
    "mode-off",
    "away",
    "home-unset",
    "battery",
    "lid-closed",
    "vm-down",
    "vm-starting",
    "factory-unseen",
  ])("renders %s as words", (reason) => {
    expect(reasonWords(reason)).not.toBe(reason);
  });

  it("shows a reason it does not know as it is", () => {
    expect(reasonWords("new-word")).toBe("new-word");
  });

  it("checks the current mode and spawns the item's argument", () => {
    const menu = menuOf({ mode: "off", home: false });
    expect(menu.modes).toEqual([
      { title: "On", args: ["on"], checked: false },
      { title: "Auto", args: ["auto"], checked: false },
      { title: "Off", args: ["off"], checked: true },
    ]);
    expect(menu.home).toMatchObject({
      args: ["home", "set"],
      checked: false,
    });
    expect(menuOf().home.checked).toBe(true);
  });
});

describe("a run that fails", () => {
  it("is orange with the spawn error as its reason", async () => {
    const reading = await loadRunner(() =>
      Promise.reject(new Error("spawn runner-mode ENOENT")),
    );
    expect(runnerMenu(reading)).toMatchObject({
      icon: "blocked",
      headline: "Blocked: spawn runner-mode ENOENT",
      details: [],
    });
  });

  it("is orange on output that is not JSON", async () => {
    const reading = await loadRunner(() => Promise.resolve("garbage"));
    expect(runnerMenu(reading).icon).toBe("blocked");
  });

  it("asks for status --json, and reports a failed click", async () => {
    const run = vi.fn(() => Promise.resolve(statusJson()));
    await loadRunner(run);
    expect(run).toHaveBeenCalledWith(["status", "--json"]);

    const notify = vi.fn(() => Promise.resolve());
    await applyRunner(["home", "set"], notify, () =>
      Promise.reject(new Error("no network")),
    );
    expect(notify).toHaveBeenCalledWith("no network");
  });
});
