// Extension-level preferences (package.json → "preferences"). Shared across
// every command — a single interface rather than one manual copy per feature.
//
// No preference holds a secret: `lib/secrets.ts` resolves each from Keychain,
// then 1Password, using the matching `*Ref` preference. See docs/architecture.md
// § Secrets.
export interface Preferences {
  apiTokenRef: string;
  baseUrl: string;
  defaultProjectId?: string;
  netgearHost?: string;
  netgearPasswordRef: string;
  victronKeyRef: string;
}
