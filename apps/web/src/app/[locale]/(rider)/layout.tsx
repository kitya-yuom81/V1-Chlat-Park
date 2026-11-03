import "@/styles/rider.css";

/**
 * The rider pages' frame: the Figma rider prototype's theme (styles/rider.css,
 * every rule scoped under `.rider-app`), full screen on a phone. The site
 * header and footer are not shown here (`SiteChrome`). Inter comes from
 * Google Fonts; without a connection the system font is used.
 */
export default function RiderLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="rider-app">
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+Khmer:wght@400;500;600;700&display=swap"
        precedence="default"
      />
      {children}
    </div>
  );
}
