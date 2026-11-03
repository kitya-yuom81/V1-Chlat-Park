import "@/styles/guard.css";

/**
 * The guard tablet's frame: the Figma prototype's theme (styles/guard.css,
 * every rule scoped under `.guard-app`) on a full-screen page. The site
 * header and footer are not shown here (`SiteChrome`).
 *
 * The prototype's font, Inter, is loaded from Google Fonts; without a
 * connection the tablet falls back to the system font and still works.
 */
export default function GuardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="guard-app">
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+Khmer:wght@400;500;600;700&display=swap"
        precedence="default"
      />
      <div className="app-shell">
        <div className="tablet-frame">{children}</div>
      </div>
    </div>
  );
}
