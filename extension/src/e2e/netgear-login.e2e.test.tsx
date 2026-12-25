// A wrong admin password against the fake router (real client, real curl): the
// view keeps the Guest status, says why, and posts the password once.
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import React from "react";
import { act } from "react";
import { Detail } from "@raycast/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderCommand, waitFor } from "./render";
import { FakeRouter, startFakeRouter } from "../netgear/fake-router";

const fake = vi.hoisted(() => ({ url: "", jar: "" }));

vi.mock("../netgear/internet-probe", () => ({
  probeInternet: async () => true,
}));
vi.mock("../netgear/watchdog-storage", () => ({
  loadWatchdogStorage: () => undefined,
  recordReboot: () => {},
  setWatchdogEnabled: () => {},
}));
vi.mock("../netgear/session", async () => {
  const { NetgearClient } = await import("../netgear/client");
  const { CurlNetgearHttp } = await import("../netgear/transport");
  return {
    DEFAULT_HOST: "http://192.168.1.1",
    getClient: async () =>
      new NetgearClient({
        host: fake.url,
        transport: new CurlNetgearHttp(fake.jar),
      }),
    getPassword: async () => "wrong",
    pinStore: {
      get: async () => "1234",
      set: async () => {},
      delete: async () => {},
      take: async () => "1234",
      getLastIccid: async () => "89000000000000000000",
      setLastIccid: async () => {},
    },
    logNetgear: () => {},
    wifiCredsStore: { get: async () => null, set: async () => {} },
    withAdmin: async () => {},
  };
});

import Netgear from "../netgear";

let router: FakeRouter;
let dir: string;

beforeEach(async () => {
  router = await startFakeRouter({ password: "right" });
  dir = mkdtempSync(join(tmpdir(), "netgear-login-"));
  fake.url = router.url;
  fake.jar = join(dir, "jar");
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
});

afterEach(async () => {
  vi.useRealTimers();
  await router.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("netgear command with a refused login", () => {
  it.each(["Ready", "Locked"] as const)(
    "shows the Guest status and posts one password (SIM %s)",
    async (simStatus) => {
      router.state.simStatus = simStatus;
      const renderer = await renderCommand(<Netgear />);
      const detail = () => renderer.root.findByType(Detail).props;
      const loaded = () => waitFor(() => detail().isLoading === false);
      await loaded();

      await act(async () => {
        vi.advanceTimersByTime(10_000);
      });
      expect(detail().isLoading).toBe(true); // the second poll is running
      await loaded();

      expect(detail().markdown).toContain("**Router login failed");
      expect(detail().markdown).toContain("Guest session");
      expect(
        router.state.requests.filter((r) => "session.password" in r.fields),
      ).toHaveLength(1);
      renderer.unmount();
    },
  );
});
