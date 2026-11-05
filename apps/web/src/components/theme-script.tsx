/**
 * Applies the saved theme before the first paint.
 *
 * The script is deliberately tiny and inline: it runs as the first thing in
 * `<body>`, so a visitor who chose dark never sees a white flash while the
 * React bundle loads. The stored value wins; with nothing stored the system
 * preference decides. A blocked `localStorage` (private mode, a sandboxed
 * iframe) simply falls back to the light theme.
 */
const THEME_SCRIPT = `
(function () {
  try {
    var stored = localStorage.getItem("chlat-theme");
    var dark = stored
      ? stored === "dark"
      : window.matchMedia("(prefers-color-scheme: dark)").matches;
    var root = document.documentElement;
    root.classList.toggle("dark", dark);
    root.style.colorScheme = dark ? "dark" : "light";
  } catch (_) {}
})();
`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
}
