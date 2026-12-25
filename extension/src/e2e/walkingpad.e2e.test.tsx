import { describe, it, expect, vi, beforeEach } from "vitest";
import React, { act } from "react";
import { Action, Detail } from "@raycast/api";
import { renderCommand, waitFor, assertNoBadSubstrings } from "./render";
import { fixture } from "../walkingpad/fixtures";
import { parseStatus } from "../walkingpad/parse";
import { PadClient } from "../walkingpad/client";
import type { CachedStatus } from "../walkingpad/run";

const status = parseStatus(fixture("status-active"));
if (!status) throw new Error("fixture does not parse");

const statusMock = vi.fn<PadClient["status"]>();
const cachedMock = vi.fn<() => Promise<CachedStatus | null>>();
const client: PadClient = {
  status: () => statusMock(),
  start: vi.fn(),
  stop: vi.fn(),
  setSpeed: vi.fn(),
};

vi.mock("../walkingpad/run", () => ({
  connect: () => Promise.resolve({ client, startSpeed: 3 }),
  readCached: () => cachedMock(),
  writeCached: () => Promise.resolve(),
}));

import WalkingPad from "../walkingpad";

const markdownOf = (r: Awaited<ReturnType<typeof renderCommand>>) =>
  String(r.root.findByType(Detail).props.markdown);

const after = <T,>(ms: number, answer: () => T) =>
  new Promise<Awaited<T>>((resolve, reject) =>
    setTimeout(() => {
      try {
        resolve(answer() as Awaited<T>);
      } catch (e) {
        reject(e);
      }
    }, ms),
  );

describe("walkingpad command", () => {
  beforeEach(() => {
    statusMock.mockReset();
    statusMock.mockResolvedValue(status);
    cachedMock.mockReset();
    cachedMock.mockResolvedValue(null);
  });

  it("renders the live status from the fixture", async () => {
    const renderer = await renderCommand(<WalkingPad />);
    await waitFor(() =>
      String(renderer.root.findByType(Detail).props.markdown).includes(
        "Walking",
      ),
    );
    const markdown = String(renderer.root.findByType(Detail).props.markdown);
    expect(markdown).toContain("# Walking · 4.5 km/h");
    expect(markdown).toContain("| Today |");
    assertNoBadSubstrings(markdown, "walkingpad");
    expect(client.setSpeed).not.toHaveBeenCalled();
  });

  it("ignores a cached reading older than 5 minutes", async () => {
    statusMock.mockImplementation(() => new Promise(() => {}));
    cachedMock.mockResolvedValue({ status, at: Date.now() - 86_400_000 });
    const renderer = await renderCommand(<WalkingPad />);
    await waitFor(() => statusMock.mock.calls.length > 0);
    expect(markdownOf(renderer)).toContain("No reading yet");
    renderer.unmount();
  });

  it("paints a recent cached reading at once", async () => {
    statusMock.mockImplementation(() => new Promise(() => {}));
    cachedMock.mockResolvedValue({ status, at: Date.now() - 60_000 });
    const renderer = await renderCommand(<WalkingPad />);
    await waitFor(() => markdownOf(renderer).includes("# Walking ·"));
    renderer.unmount();
  });

  it("shows an answer slower than the poll", async () => {
    statusMock.mockImplementation(() => after(4_000, () => status));
    const renderer = await renderCommand(<WalkingPad />);
    await waitFor(() => markdownOf(renderer).includes("# Walking ·"), {
      timeoutMs: 6_000,
    });
    renderer.unmount();
  }, 10_000);

  it("shows an error slower than the poll", async () => {
    statusMock.mockImplementation(() =>
      after(4_000, () => {
        throw new Error("pad host is down");
      }),
    );
    const renderer = await renderCommand(<WalkingPad />);
    await waitFor(() => markdownOf(renderer).includes("pad host is down"), {
      timeoutMs: 6_000,
    });
    renderer.unmount();
  }, 10_000);

  it("still reads on Refresh while a command is in flight", async () => {
    vi.mocked(client.setSpeed).mockImplementation(() => new Promise(() => {}));
    const renderer = await renderCommand(<WalkingPad />);
    await waitFor(() => markdownOf(renderer).includes("# Walking ·"));
    const press = (title: string) =>
      act(async () => {
        renderer.root
          .findAllByType(Action)
          .find((a) => a.props.title === title)!
          .props.onAction();
      });
    await press("Slower");
    await waitFor(() => vi.mocked(client.setSpeed).mock.calls.length === 1);
    const reads = statusMock.mock.calls.length;
    await press("Refresh");
    // At once: a waited count would also see another mounted view's poll.
    expect(statusMock.mock.calls.length).toBe(reads + 1);
    renderer.unmount();
  });
});
