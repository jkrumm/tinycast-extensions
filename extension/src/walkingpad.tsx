import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Keyboard,
  Toast,
  showToast,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { WalkingPadAction, perform } from "./walkingpad/actions";
import { describeError } from "./walkingpad/client";
import {
  SPEED_PRESETS,
  STALE_MS,
  formatSpeed,
  phaseOf,
  statusMarkdown,
} from "./walkingpad/parse";
import { formatAge } from "./lib/freshness";
import {
  CachedStatus,
  Connection,
  connect,
  readCached,
  writeCached,
} from "./walkingpad/run";

// A walk in progress ticks; poll while the view is open. A read is ~100 ms.
const POLL_MS = 3_000;

export default function WalkingPad() {
  const [reading, setReading] = useState<CachedStatus | null>(null);
  const status = reading?.status ?? null;
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const connection = useRef<Promise<Connection> | null>(null);
  // The newest answer wins; a command in flight pauses the timer, never a
  // Refresh or the read after the command.
  const latest = useRef(0);
  const busy = useRef(false);
  // Reads under way: the timer waits for them, or a host slower than the poll
  // would have every answer outdated by the next tick.
  const pending = useRef(0);

  // The config (URL, token) is read once per open and reused by the 3 s poll,
  // so a denied Keychain prompt or a down host does not respawn `security`
  // every tick. Refresh and every action read it again: that is how a rotated
  // token or a changed URL is picked up.
  const getConnection = () => (connection.current ??= connect());

  const rereadConfig = () => {
    connection.current = null;
  };

  const read = useCallback(async () => {
    const ticket = ++latest.current;
    pending.current++;
    try {
      const { client } = await getConnection();
      const next = await client.status();
      if (ticket !== latest.current) return;
      setReading({ status: next, at: Date.now() });
      setError(null);
      await writeCached(next);
    } catch (e) {
      if (ticket === latest.current) setError(describeError(e));
    } finally {
      pending.current--;
      if (ticket === latest.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let live = true;
    readCached()
      .then((cached) => {
        if (live && cached && Date.now() - cached.at <= STALE_MS)
          setReading((current) => current ?? cached);
      })
      .then(read);
    const timer = setInterval(() => {
      if (!busy.current && pending.current === 0) read();
    }, POLL_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [read]);

  const act = (action: WalkingPadAction) => async () => {
    busy.current = true;
    setIsLoading(true);
    rereadConfig();
    try {
      const { client, startSpeed } = await getConnection();
      const outcome = await perform(action, client, startSpeed);
      await showToast({ style: Toast.Style.Success, title: outcome.message });
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "WalkingPad",
        message: describeError(e),
      });
    } finally {
      busy.current = false;
      await read();
    }
  };

  const moving =
    status !== null &&
    (phaseOf(status) === "active" || phaseOf(status) === "starting");

  return (
    <Detail
      navigationTitle="WalkingPad"
      isLoading={isLoading}
      markdown={
        error && !reading
          ? `# WalkingPad\n\n${error}`
          : `${statusMarkdown(status)}${error && reading ? `\n\n_${error} · read ${formatAge(reading.at)}_` : ""}`
      }
      actions={
        <ActionPanel>
          <Action
            title={moving ? "Stop" : "Start"}
            icon={moving ? Icon.Stop : Icon.Play}
            onAction={act("toggle")}
          />
          <Action
            title="Faster"
            icon={Icon.ArrowUp}
            shortcut={{ modifiers: ["cmd"], key: "=" }}
            onAction={act("faster")}
          />
          <Action
            title="Slower"
            icon={Icon.ArrowDown}
            shortcut={{ modifiers: ["cmd"], key: "-" }}
            onAction={act("slower")}
          />
          <ActionPanel.Section title="Speed">
            {SPEED_PRESETS.map((speed, index) => (
              <Action
                key={speed}
                title={formatSpeed(speed)}
                icon={Icon.Gauge}
                shortcut={{
                  modifiers: ["cmd"],
                  key: String(index + 1) as Keyboard.KeyEquivalent,
                }}
                onAction={act({ speed })}
              />
            ))}
          </ActionPanel.Section>
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => {
              rereadConfig();
              return read();
            }}
          />
        </ActionPanel>
      }
    />
  );
}
