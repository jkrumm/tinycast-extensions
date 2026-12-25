import { describe, it, expect, vi } from "vitest";
import React from "react";
import { Action, Detail } from "@raycast/api";
import { renderCommand, waitFor, assertNoBadSubstrings } from "./render";
import { SpotifyState } from "../spotify/types";

const playing: SpotifyState = {
  status: "playing",
  active: true,
  volume: 40,
  output: "Mine",
  track: "Charmed",
  artists: ["Σtella", "Redinho"],
  album: "Up and Away",
  context: null,
  cover: null,
  positionMs: 61_000,
  durationMs: 180_000,
  shuffle: false,
  repeat: "off",
};

const audioMock = vi.fn<(args: string[]) => Promise<SpotifyState>>();
const writeMock = vi.fn<(state: SpotifyState) => Promise<void>>();
vi.mock("../spotify/run", () => ({
  audio: (args: string[]) => audioMock(args),
  readCached: () => Promise.resolve(null),
  writeCached: (state: SpotifyState) => writeMock(state),
}));

import Spotify from "../spotify";

describe("spotify command", () => {
  it("renders a playing state on an empty cache", async () => {
    audioMock.mockResolvedValue(playing);
    const renderer = await renderCommand(<Spotify />);
    await waitFor(
      () => renderer.root.findByType(Detail).props.isLoading === false,
    );
    const markdown = renderer.root.findByType(Detail).props.markdown as string;
    expect(markdown).toContain("# Charmed");
    expect(markdown).toContain("Σtella, Redinho");
    expect(markdown).toContain("1:01 / 3:00");
    assertNoBadSubstrings(markdown, "spotify playing");
    expect(
      renderer.root.findAllByType(Action).map((a) => a.props.title),
    ).toContain("Pause");
    expect(audioMock).toHaveBeenCalledWith(["now"]);
    expect(writeMock).toHaveBeenCalledWith(playing);
  });
});
