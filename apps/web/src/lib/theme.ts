/**
 * The theme, as the browser and the server agree on it.
 *
 * One key, one meaning: `"dark"` or `"light"`. It is written to **two**
 * places on purpose:
 *
 * - the `chlat-theme` **cookie**, which the locale layout reads while it
 *   renders `<html>`. That is what makes the class survive a navigation: the
 *   server renders the right class every time, so React can never strip it.
 * - `localStorage`, for the client-side switch and as a fallback for a
 *   visitor who has not visited since the cookie existed.
 *
 * With neither, the operating system decides.
 */

/** The theme. */
export type Theme = "dark" | "light";

/** The cookie name, and the `localStorage` key. */
export const THEME_KEY = "chlat-theme";

/** How long the browser keeps the chosen theme. */
export const THEME_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

/** Is this value a theme? */
export function isTheme(value: unknown): value is Theme {
  return value === "dark" || value === "light";
}

/** The stored preference, or `null` when the visitor never chose one. */
export function readStoredTheme(): Theme | null {
  try {
    const value = window.localStorage.getItem(THEME_KEY);
    return isTheme(value) ? value : null;
  } catch {
    // A blocked `localStorage` (private mode, a sandboxed iframe) is a
    // visit without a preference, not an error.
    return null;
  }
}

/** The theme the server rendered, read back from the cookie. */
export function readCookieTheme(): Theme | null {
  const match = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${THEME_KEY}=`));

  const value = match?.slice(THEME_KEY.length + 1);
  return isTheme(value) ? value : null;
}

/** What the operating system asks for. */
function systemTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * The theme that should be on screen right now.
 *
 * The order matters. `localStorage` is the visitor's own last choice; the
 * cookie is what the server just rendered (it is only absent on a first
 * visit); the system is the default. The cookie must be consulted **before**
 * the system, or a visitor who chose dark would be flipped back to light on
 * the next navigation whenever their OS prefers light.
 */
export function resolveTheme(): Theme {
  return readStoredTheme() ?? readCookieTheme() ?? systemTheme();
}

/** Remember a theme in both places, so the server and the client agree. */
export function persistTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // The switch still works for this visit when storage is blocked.
  }

  document.cookie = `${THEME_KEY}=${theme}; path=/; max-age=${THEME_MAX_AGE_SECONDS}; SameSite=Lax`;
}

/** Put a theme on `<html>`, without recording anything. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;

  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
}

/**
 * Re-apply the stored theme. Used on navigation, where React can reset the
 * `<html>` element back to the attributes the server rendered.
 *
 * Nothing is written unless the visitor has not chosen yet: at that point
 * the system preference becomes their stored choice, so the server renders
 * it directly from then on and there is no flash.
 */
export function applyStoredTheme(): void {
  const stored = readStoredTheme();
  const cookie = readCookieTheme();
  const theme = stored ?? cookie ?? systemTheme();

  applyTheme(theme);

  if (!stored || !cookie) {
    persistTheme(theme);
  }
}

/** The inverse of the theme currently on screen. */
export function oppositeTheme(): Theme {
  return document.documentElement.classList.contains("dark") ? "light" : "dark";
}
