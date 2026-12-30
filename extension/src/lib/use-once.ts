import { useRef, useState } from "react";

// One action at a time per slot. A ref, not state: two presses in one frame see
// the same state. `busy` is for the view.
export function useOnce() {
  const running = useRef(new Map<string, string>());
  const [busy, setBusy] = useState(false);

  // While a slot is taken the action is dropped; false says that what holds the
  // slot has another intent, so the caller has something to tell.
  async function run(
    action: () => Promise<void>,
    { slot = "", intent = "" } = {},
  ): Promise<boolean> {
    const current = running.current.get(slot);
    if (current !== undefined) return current === intent;
    running.current.set(slot, intent);
    setBusy(true);
    try {
      await action();
    } finally {
      running.current.delete(slot);
      setBusy(running.current.size > 0);
    }
    return true;
  }

  return { busy, run };
}
