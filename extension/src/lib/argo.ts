import { getPreferenceValues } from "@raycast/api";
import { Preferences } from "./preferences";
import { getSecret } from "./secrets";

// Shared argo proxy client — used by ticktick/ (TickTick CRUD) and usage/
// (spend timeseries + summary). Both talk to the same base URL and bearer
// token, so the fetch plumbing lives once, here.

export function prefs(): Preferences {
  return getPreferenceValues<Preferences>();
}

export function argoBaseUrl(): string {
  return prefs().baseUrl.replace(/\/$/, "");
}

// The dashboard lives at the API's origin: the base URL without its /api prefix.
export function dashboardUrl(baseUrl: string): string {
  return baseUrl.replace(/\/$/, "").replace(/\/api$/, "");
}

export const documentsUrl = (): string =>
  `${dashboardUrl(prefs().baseUrl)}/documents`;

// The bearer token is resolved through lib/secrets.ts (override → Keychain →
// 1Password) rather than read straight off the preference, so async.
async function authHeader(): Promise<Record<string, string>> {
  const token = await getSecret("apiToken", prefs());
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

export async function argoFetch<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const res = await fetch(argoBaseUrl() + path, {
    ...options,
    headers: {
      ...(await authHeader()),
      ...(options?.headers as Record<string, string>),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "Unknown error");
    throw new Error(`${res.status}: ${text}`);
  }
  if (res.status === 204 || res.headers.get("content-length") === "0")
    return undefined as T;
  const json = await res.json();
  // Proxy wraps all responses in { data: T }
  if (
    json &&
    typeof json === "object" &&
    !Array.isArray(json) &&
    "data" in json
  ) {
    return (json as { data: T }).data;
  }
  return json as T;
}
