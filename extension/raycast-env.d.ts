/// <reference types="@raycast/api">

/* 🚧 🚧 🚧
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 * 🚧 🚧 🚧 */

/* eslint-disable @typescript-eslint/ban-types */

type ExtensionPreferences = {
  /** API Token 1Password Ref - op:// reference used to resolve the API Token when no cached Keychain entry exists */
  "apiTokenRef": string,
  /** API Base URL - argo proxy base URL (incl. /api path prefix) */
  "baseUrl": string,
  /** Default Project ID - TickTick project used when Quick Add cannot match a project (optional) */
  "defaultProjectId"?: string,
  /** Netgear Host - Base URL of the Netgear Nighthawk M2 (MR2100) */
  "netgearHost": string,
  /** Netgear Admin Password 1Password Ref - op:// reference used to resolve the router admin password when no cached Keychain entry exists */
  "netgearPasswordRef": string,
  /** Victron Key 1Password Ref - op:// reference used to resolve the Victron key when no cached Keychain entry exists */
  "victronKeyRef": string
}

/** Preferences accessible in all the extension's commands */
declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Preferences accessible in the `my-tasks` command */
  export type MyTasks = ExtensionPreferences & {}
  /** Preferences accessible in the `quick-add` command */
  export type QuickAdd = ExtensionPreferences & {}
  /** Preferences accessible in the `ticktick-menu-bar` command */
  export type TicktickMenuBar = ExtensionPreferences & {}
  /** Preferences accessible in the `claude-usage` command */
  export type ClaudeUsage = ExtensionPreferences & {}
  /** Preferences accessible in the `claude-usage-menu-bar` command */
  export type ClaudeUsageMenuBar = ExtensionPreferences & {}
  /** Preferences accessible in the `netgear` command */
  export type Netgear = ExtensionPreferences & {}
  /** Preferences accessible in the `battery` command */
  export type Battery = ExtensionPreferences & {}
  /** Preferences accessible in the `speed-test` command */
  export type SpeedTest = ExtensionPreferences & {}
  /** Preferences accessible in the `van-power` command */
  export type VanPower = ExtensionPreferences & {}
  /** Preferences accessible in the `shortcuts` command */
  export type Shortcuts = ExtensionPreferences & {}
  /** Preferences accessible in the `home` command */
  export type Home = ExtensionPreferences & {}
  /** Preferences accessible in the `home-menu-bar` command */
  export type HomeMenuBar = ExtensionPreferences & {}
  /** Preferences accessible in the `home-climate` command */
  export type HomeClimate = ExtensionPreferences & {}
  /** Preferences accessible in the `spotify` command */
  export type Spotify = ExtensionPreferences & {}
  /** Preferences accessible in the `spotify-play-on-macbook` command */
  export type SpotifyPlayOnMacbook = ExtensionPreferences & {}
  /** Preferences accessible in the `runner-menu-bar` command */
  export type RunnerMenuBar = ExtensionPreferences & {}
  /** Preferences accessible in the `hub` command */
  export type Hub = ExtensionPreferences & {}
  /** Preferences accessible in the `walkingpad` command */
  export type Walkingpad = ExtensionPreferences & {}
  /** Preferences accessible in the `walkingpad-toggle` command */
  export type WalkingpadToggle = ExtensionPreferences & {}
  /** Preferences accessible in the `walkingpad-faster` command */
  export type WalkingpadFaster = ExtensionPreferences & {}
  /** Preferences accessible in the `walkingpad-slower` command */
  export type WalkingpadSlower = ExtensionPreferences & {}
  /** Preferences accessible in the `walkingpad-speed-3-0` command */
  export type WalkingpadSpeed30 = ExtensionPreferences & {}
  /** Preferences accessible in the `walkingpad-speed-3-5` command */
  export type WalkingpadSpeed35 = ExtensionPreferences & {}
  /** Preferences accessible in the `walkingpad-speed-4-0` command */
  export type WalkingpadSpeed40 = ExtensionPreferences & {}
  /** Preferences accessible in the `walkingpad-speed-4-5` command */
  export type WalkingpadSpeed45 = ExtensionPreferences & {}
  /** Preferences accessible in the `walkingpad-speed-5-0` command */
  export type WalkingpadSpeed50 = ExtensionPreferences & {}
  /** Preferences accessible in the `scanner` command */
  export type Scanner = ExtensionPreferences & {}
  /** Preferences accessible in the `documents` command */
  export type Documents = ExtensionPreferences & {}
  /** Preferences accessible in the `printer` command */
  export type Printer = ExtensionPreferences & {}
  /** Preferences accessible in the `print-selection` command */
  export type PrintSelection = ExtensionPreferences & {}
  /** Preferences accessible in the `print-selection-simplex` command */
  export type PrintSelectionSimplex = ExtensionPreferences & {}
}

declare namespace Arguments {
  /** Arguments passed to the `my-tasks` command */
  export type MyTasks = {}
  /** Arguments passed to the `quick-add` command */
  export type QuickAdd = {}
  /** Arguments passed to the `ticktick-menu-bar` command */
  export type TicktickMenuBar = {}
  /** Arguments passed to the `claude-usage` command */
  export type ClaudeUsage = {}
  /** Arguments passed to the `claude-usage-menu-bar` command */
  export type ClaudeUsageMenuBar = {}
  /** Arguments passed to the `netgear` command */
  export type Netgear = {}
  /** Arguments passed to the `battery` command */
  export type Battery = {}
  /** Arguments passed to the `speed-test` command */
  export type SpeedTest = {}
  /** Arguments passed to the `van-power` command */
  export type VanPower = {}
  /** Arguments passed to the `shortcuts` command */
  export type Shortcuts = {}
  /** Arguments passed to the `home` command */
  export type Home = {}
  /** Arguments passed to the `home-menu-bar` command */
  export type HomeMenuBar = {}
  /** Arguments passed to the `home-climate` command */
  export type HomeClimate = {}
  /** Arguments passed to the `spotify` command */
  export type Spotify = {}
  /** Arguments passed to the `spotify-play-on-macbook` command */
  export type SpotifyPlayOnMacbook = {}
  /** Arguments passed to the `runner-menu-bar` command */
  export type RunnerMenuBar = {}
  /** Arguments passed to the `hub` command */
  export type Hub = {}
  /** Arguments passed to the `walkingpad` command */
  export type Walkingpad = {}
  /** Arguments passed to the `walkingpad-toggle` command */
  export type WalkingpadToggle = {}
  /** Arguments passed to the `walkingpad-faster` command */
  export type WalkingpadFaster = {}
  /** Arguments passed to the `walkingpad-slower` command */
  export type WalkingpadSlower = {}
  /** Arguments passed to the `walkingpad-speed-3-0` command */
  export type WalkingpadSpeed30 = {}
  /** Arguments passed to the `walkingpad-speed-3-5` command */
  export type WalkingpadSpeed35 = {}
  /** Arguments passed to the `walkingpad-speed-4-0` command */
  export type WalkingpadSpeed40 = {}
  /** Arguments passed to the `walkingpad-speed-4-5` command */
  export type WalkingpadSpeed45 = {}
  /** Arguments passed to the `walkingpad-speed-5-0` command */
  export type WalkingpadSpeed50 = {}
  /** Arguments passed to the `scanner` command */
  export type Scanner = {}
  /** Arguments passed to the `documents` command */
  export type Documents = {}
  /** Arguments passed to the `printer` command */
  export type Printer = {}
  /** Arguments passed to the `print-selection` command */
  export type PrintSelection = {}
  /** Arguments passed to the `print-selection-simplex` command */
  export type PrintSelectionSimplex = {}
}

