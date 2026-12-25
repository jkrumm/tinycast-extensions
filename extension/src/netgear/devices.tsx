import { Detail } from "@raycast/api";
import { connectedDevicesMarkdown } from "./devices-markdown";
import { RouterStatus } from "./types";

export function ConnectedDevices({ status }: { status: RouterStatus }) {
  return (
    <Detail
      navigationTitle="Connected Devices"
      markdown={connectedDevicesMarkdown(status)}
    />
  );
}
