import { afterEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { ReactTestRenderer } from "react-test-renderer";
import { Icon, MenuBarExtra } from "@raycast/api";
import { renderCommand, waitFor } from "./render";
import { statusJson } from "../runner/fixtures";

// Only the spawn is mocked.
const cli = vi.hoisted(() => ({ calls: [] as string[][], stdout: "" }));

vi.mock("child_process", () => ({
  execFile: (
    _bin: string,
    args: string[],
    _opts: unknown,
    done: (error: Error | null, stdout: string, stderr: string) => void,
  ) => {
    cli.calls.push(args);
    done(null, cli.stdout, "");
  },
}));

import RunnerMenuBar from "../runner-menu-bar";

let renderer: ReactTestRenderer | null = null;
afterEach(() => {
  renderer?.unmount();
  renderer = null;
  cli.calls = [];
});

async function mount(stdout: string): Promise<ReactTestRenderer> {
  cli.stdout = stdout;
  renderer = await renderCommand(<RunnerMenuBar />);
  await waitFor(
    () => renderer!.root.findAllByType(MenuBarExtra.Item).length > 0,
  );
  return renderer;
}

const icon = (r: ReactTestRenderer): string =>
  r.root.findByType(MenuBarExtra).props.icon;

const item = (r: ReactTestRenderer, title: string) =>
  r.root
    .findAllByType(MenuBarExtra.Item)
    .find((row) => row.props.title === title)!;

describe("runner menu bar", () => {
  it("shows an icon only and spawns the clicked mode", async () => {
    const r = await mount(statusJson());
    expect(r.root.findByType(MenuBarExtra).props.title).toBeUndefined();
    expect(item(r, "Auto").props.icon).toBe(Icon.Checkmark);
    for (const [title, args] of [
      ["On", ["on"]],
      ["Off", ["off"]],
      ["Auto", ["auto"]],
      ["This network is home", ["home", "set"]],
    ] as const) {
      cli.calls = [];
      await act(async () => {
        await item(r, title).props.onAction();
      });
      // the click, then the redraw
      expect(cli.calls).toEqual([args, ["status", "--json"]]);
    }
  });

  it("draws a different icon per state, orange for bad output", async () => {
    const icons: string[] = [];
    for (const stdout of [
      statusJson(),
      statusJson({ state: "blocked" }),
      statusJson({ state: "off" }),
      "garbage",
    ]) {
      icons.push(icon(await mount(stdout)));
      renderer!.unmount();
    }
    expect(new Set(icons.slice(0, 3)).size).toBe(3);
    expect(icons[3]).toBe(icons[1]);
  });
});
