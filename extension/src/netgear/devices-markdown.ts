import { escapeCell } from "./markdown";
import type { RouterStatus } from "./types";

export function connectedDevicesMarkdown(status: RouterStatus): string {
  const lines = ["# Connected Devices", ""];
  if (status.connectedDevices.length === 0) {
    lines.push("_No devices connected._");
    return lines.join("\n");
  }
  lines.push(
    "| Name | IP | Media | MAC |",
    "|-|-|-|-|",
    ...status.connectedDevices.map(
      (d) =>
        `| ${escapeCell(d.name) || "—"} | ${d.ip} | ${d.media} | ${d.mac} |`,
    ),
  );
  return lines.join("\n");
}
