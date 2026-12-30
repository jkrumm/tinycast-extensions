import { showToast, Toast } from "@raycast/api";

// A change that differs from the one still running is not sent, and says so.
export async function showStillRunning() {
  await showToast({
    style: Toast.Style.Failure,
    title: "Moment, die letzte Änderung läuft noch",
  });
}
