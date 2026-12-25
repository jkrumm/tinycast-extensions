import { describe, expect, it } from "vitest";
import { connectedDevicesMarkdown } from "./devices-markdown";
import { BASE_STATUS } from "./test-helpers";

describe("connectedDevicesMarkdown", () => {
  it("keeps a host name with a pipe and a line break in its cell", () => {
    const md = connectedDevicesMarkdown({
      ...BASE_STATUS,
      connectedDevices: [
        { name: "a|b\r\nc", ip: "10.0.0.2", media: "WiFi", mac: "aa:bb" },
      ],
    });
    expect(md.split("\n").at(-1)).toBe(
      "| a\\|b ⏎ c | 10.0.0.2 | WiFi | aa:bb |",
    );
  });
});
