// The one impure part of the Runner menu bar: spawns
// `~/.local/bin/runner-mode` (dotfiles, MacBook only) and keeps the last
// reading in LocalStorage.

import { LocalStorage } from "@raycast/api";
import { execFile } from "child_process";
import { homedir } from "os";
import { PATH } from "../usage/local";
import { parseStatus, parseStored, RunnerReading } from "./parse";

const BIN = `${homedir()}/.local/bin/runner-mode`;
// A hung run ends well inside the 60 s refresh interval.
const TIMEOUT_MS = 12_000;
const LAST_KEY = "runner-last";

// Port: stdout on exit 0; rejects with the CLI's stderr or the spawn error.
export type RunRunner = (args: string[]) => Promise<string>;

export const runRunner: RunRunner = (args) =>
  new Promise((resolve, reject) => {
    execFile(
      BIN,
      args,
      { timeout: TIMEOUT_MS, env: { ...process.env, PATH } },
      (error, stdout, stderr) => {
        if (!error) return resolve(String(stdout));
        const detail = String(stderr).trim();
        reject(
          new Error(detail || (error.killed ? "timed out" : error.message)),
        );
      },
    );
  });

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

// Never rejects: a failed run is a reading like any other (orange).
export async function loadRunner(
  run: RunRunner = runRunner,
): Promise<RunnerReading> {
  try {
    return parseStatus(await run(["status", "--json"]));
  } catch (error) {
    return { ok: false, error: message(error) };
  }
}

const readRaw = (): Promise<string | undefined> =>
  LocalStorage.getItem<string>(LAST_KEY).catch(() => undefined);

// What the menu bar shows while a load runs.
export async function readLastRunner(): Promise<RunnerReading | null> {
  const raw = await readRaw();
  return raw ? parseStored(raw) : null;
}

// Loads a reading and keeps it. Tinycast rewrites its whole store on every
// write, so an unchanged reading writes nothing.
export async function refreshRunner(
  run: RunRunner = runRunner,
): Promise<RunnerReading> {
  const reading = await loadRunner(run);
  const json = JSON.stringify(reading);
  if (json !== (await readRaw()))
    await LocalStorage.setItem(LAST_KEY, json).catch(() => undefined);
  return reading;
}

export async function applyRunner(
  args: string[],
  notify: (title: string) => Promise<void>,
  run: RunRunner = runRunner,
): Promise<void> {
  try {
    await run(args);
  } catch (error) {
    await notify(message(error));
  }
}
