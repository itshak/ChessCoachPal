/** Prefixes the service worker must never touch: per-session API/auth/portal
 *  and directly routed MCP/OAuth/discovery endpoints (public/sw.js EXCLUDED). That file is plain JS and cannot
 *  import this module, so lib/pwa.test.ts asserts the two stay in sync. */
export const CACHE_EXCLUDED_PATTERN = /^\/(api|auth|portal|oauth|mcp|\.well-known)(?:\/|$)/;

export type IosBrowserSignals = {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  /** Whether the browser defines navigator.standalone, which only Safari on iOS
   *  does. Read it as `"standalone" in navigator`. */
  hasStandaloneProperty: boolean;
};

/**
 * True for iPhone/iPad Safari and the other iOS browsers. Used to show install
 * instructions, because iOS fires no beforeinstallprompt (Chromium only).
 *
 * navigator.standalone is the strongest signal, being unique to Safari on iOS.
 * The user-agent checks cover WKWebView browsers that do not expose it, and
 * iPadOS 13+ in desktop mode, which Apple documents as sending a macOS user
 * agent ("iPad will now present itself to websites as a Mac",
 * developer.apple.com/videos/play/wwdc2019/203) — a claim its WebKit notes
 * qualify: narrow Split View/Slide Over and the iPad mini keep an iPad agent,
 * which is why the iPad token is still worth matching. Real Macs report
 * maxTouchPoints 0, which is what separates them from a desktop-mode iPad.
 */
export function isIosBrowser({
  userAgent,
  platform,
  maxTouchPoints,
  hasStandaloneProperty,
}: IosBrowserSignals): boolean {
  return (
    hasStandaloneProperty ||
    /iphone|ipad|ipod/i.test(userAgent) ||
    (platform === "MacIntel" && maxTouchPoints > 1)
  );
}

/** Shared PWA metadata. Dark is the default; teacher light is opt-in.
 * The two brand colors are also defined in app/globals.css and the approved
 * app SVGs. They must be updated together during future rebranding. */
export const PWA = {
  name: "ChessCoachPal",
  shortName: "CoachPal",
  description:
    "AI-first chess teaching assistant for workplaces, class groups, lessons and student attendance.",
  themeColor: "#272932", // default dark surface, matches --color-surface
  themeColorDark: "#272932",
  themeColorLight: "#FFFFFF",
  backgroundColor: "#1C1D23", // default dark background, matches --color-background
  startUrl: "/",
  scope: "/",
} as const;

export function themeColorFor(mode: "light" | "dark"): string {
  return mode === "light" ? PWA.themeColorLight : PWA.themeColorDark;
}

export const THEME_COOKIE = "chesscoachpal-theme";

export type ThemeModeName = "light" | "dark";

/** Missing, invalid or tampered cookies fall back to brand dark mode. */
export function themeModeFromCookie(value: string | undefined): ThemeModeName {
  return value === "light" ? "light" : "dark";
}

