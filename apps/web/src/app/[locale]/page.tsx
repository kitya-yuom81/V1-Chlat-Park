import { getTranslations, setRequestLocale } from "next-intl/server";

import { SectionNav } from "@/components/landing/section-nav";
import { Link } from "@/lib/i18n/navigation";

import "@/styles/landing.css";

/**
 * The landing page.
 *
 * A public front door for the product: what Chlat Park is, how it works, and
 * the two things a visitor usually wants — park a motorcycle, or open the
 * guard dashboard. The three staff surfaces sit together further down. The
 * palette is scoped to `.landing` so the rest of the site is unaffected.
 *
 * The copy comes from the `home` messages; every string is translated, so the
 * Khmer page is not a fallback rendering of the English one.
 */

/** Chlat Park on Facebook. A public link, opened in a new tab. */
const FACEBOOK_URL = "https://web.facebook.com/profile.php?id=61595294861698";

/**
 * A fixed QR-like pattern for the hero's sample e-ticket.
 *
 * Decorative only: it never encodes anything and is hidden from assistive
 * technology. `1` is a filled cell, `0` an empty one.
 */
const QR_PATTERN = [
  "1111111010111",
  "1000001010011",
  "1011101001011",
  "1011101011101",
  "1011101000101",
  "1000001011011",
  "1111111010101",
  "0000000011011",
  "1101011100101",
  "0110110011101",
  "1011001110011",
  "1100110101111",
  "1010101010101",
];

function QrMark() {
  return (
    <svg viewBox="0 0 13 13" shapeRendering="crispEdges" aria-hidden="true">
      {QR_PATTERN.flatMap((row, y) =>
        [...row].map((cell, x) =>
          cell === "1" ? (
            <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" />
          ) : null,
        ),
      )}
    </svg>
  );
}

type IconName = "qr" | "plate" | "bolt" | "guard" | "owner" | "admin" | "arrow";

function Icon({ name, size = 21 }: { name: IconName; size?: number }) {
  const paths = {
    qr: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <path d="M14 14h3v3h-3zM20 14v3M17 20h4" />
      </>
    ),
    plate: (
      <>
        <rect x="2.5" y="5" width="19" height="14" rx="3" />
        <path d="M7 10h2M12 10h5M7 14h4M14 14h3" />
      </>
    ),
    bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />,
    guard: (
      <>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
    owner: (
      <>
        <path d="M3 9.5 5 4h14l2 5.5" />
        <path d="M4 9.5V20h16V9.5" />
        <path d="M9 20v-6h6v6" />
      </>
    ),
    admin: (
      <>
        <path d="M4 6h16M4 12h16M4 18h16" />
        <circle cx="9" cy="6" r="2" />
        <circle cx="15" cy="12" r="2" />
        <circle cx="9" cy="18" r="2" />
      </>
    ),
    arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  } as const;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;

  setRequestLocale(locale);

  const t = await getTranslations({ locale, namespace: "home" });

  const reasons = [
    { icon: "qr" as const, title: t("why1Title"), body: t("why1Body") },
    { icon: "plate" as const, title: t("why2Title"), body: t("why2Body") },
    { icon: "bolt" as const, title: t("why3Title"), body: t("why3Body") },
  ];

  const teams = [
    {
      icon: "guard" as const,
      href: "/guard/login" as const,
      title: t("teamGuardTitle"),
      body: t("teamGuardBody"),
    },
    {
      icon: "owner" as const,
      href: "/owner/sites" as const,
      title: t("teamOwnerTitle"),
      body: t("teamOwnerBody"),
    },
    {
      icon: "admin" as const,
      href: "/admin" as const,
      title: t("teamAdminTitle"),
      body: t("teamAdminBody"),
    },
  ];

  return (
    <main className="landing">
      <div className="landing-inner">
        {/* Hero */}
        <section id="overview" className="landing-hero">
          <div>
            <p className="landing-eyebrow">{t("eyebrow")}</p>
            <h1 className="landing-title">{t("heroTitle")}</h1>
            <p className="landing-lead">{t("lead")}</p>

            <div className="landing-actions">
              <Link href="/p/aupp-main-gate" className="landing-btn landing-btn-primary">
                {t("parkCta")}
                <Icon name="arrow" size={17} />
              </Link>
              <Link href="/guard/login" className="landing-btn landing-btn-secondary">
                {t("guardShort")}
              </Link>
            </div>

            <p className="landing-meta">
              <Icon name="bolt" size={15} />
              {t("heroMeta")}
            </p>
          </div>

          {/* A sample e-ticket. Decoration, not a real QR and not a real plate. */}
          <div className="landing-visual" aria-hidden="true">
            <div className="landing-ticket">
              <div className="landing-ticket-head">
                <span className="landing-ticket-kicker">Chlat Park · E-Ticket</span>
                <span className="landing-live">{t("ticketActive")}</span>
              </div>

              <div className="landing-qr">
                <QrMark />
              </div>

              <dl className="landing-ticket-rows">
                <div>
                  <dt>{t("ticketPlate")}</dt>
                  <dd>1AB-2345</dd>
                </div>
                <div>
                  <dt>{t("ticketSite")}</dt>
                  <dd>AUPP Main Gate</dd>
                </div>
                <div>
                  <dt>{t("ticketEntry")}</dt>
                  <dd>08:42</dd>
                </div>
              </dl>

              <p className="landing-ticket-foot">
                <Icon name="plate" size={15} />
                {t("ticketVerified")}
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Quick jump to every section — sticky, scrollable on a phone. */}
      <SectionNav />

      <div className="landing-inner">
        {/* Why Chlat Park */}
        <section id="why" className="landing-section" aria-labelledby="why-title">
          <div className="landing-section-head reveal">
            <p className="landing-eyebrow-line">{t("whyEyebrow")}</p>
            <h2 id="why-title" className="landing-h2">
              {t("whyTitle")}
            </h2>
            <p className="landing-sub">{t("whySubtitle")}</p>
          </div>

          <div className="landing-cards reveal">
            {reasons.map((reason, index) => (
              <article key={reason.title} className="landing-card">
                <div className="landing-card-top">
                  <span className="landing-card-icon">
                    <Icon name={reason.icon} />
                  </span>
                  <span className="landing-card-step">{String(index + 1).padStart(2, "0")}</span>
                </div>
                <h3>{reason.title}</h3>
                <p>{reason.body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="landing-section" aria-labelledby="how-title">
          <div className="landing-section-head reveal">
            <p className="landing-eyebrow-line">{t("howEyebrow")}</p>
            <h2 id="how-title" className="landing-h2">
              {t("howItWorks.title")}
            </h2>
            <p className="landing-sub">{t("stepsSubtitle")}</p>
          </div>

          <ol className="landing-steps reveal">
            {(["step1", "step2", "step3"] as const).map((step, index) => (
              <li key={step} className="landing-step">
                <span className="landing-step-num">{String(index + 1).padStart(2, "0")}</span>
                <h3>{t(`howItWorks.${step}.title`)}</h3>
                <p>{t(`howItWorks.${step}.body`)}</p>
              </li>
            ))}
          </ol>

          <p className="landing-note reveal">{t("centralRule")}</p>
        </section>

        {/* Parking teams */}
        <section id="teams" className="landing-section" aria-labelledby="teams-title">
          <div className="landing-section-head reveal">
            <p className="landing-eyebrow-line">{t("teamsEyebrow")}</p>
            <h2 id="teams-title" className="landing-h2">
              {t("staffTitle")}
            </h2>
            <p className="landing-sub">{t("staffBody")}</p>
          </div>

          <div className="landing-teams reveal">
            {teams.map((team) => (
              <Link key={team.href} href={team.href} className="landing-team">
                <span className="landing-team-icon">
                  <Icon name={team.icon} size={20} />
                </span>
                <span className="landing-team-title">
                  {team.title}
                  <Icon name="arrow" size={16} />
                </span>
                <p>{team.body}</p>
              </Link>
            ))}
          </div>
        </section>

        {/* Follow */}
        <section id="follow" className="landing-section" aria-labelledby="follow-title">
          <div className="landing-section-head reveal">
            <p className="landing-eyebrow-line">{t("followEyebrow")}</p>
            <h2 id="follow-title" className="landing-h2">
              {t("facebookTitle")}
            </h2>
          </div>

          <div className="landing-social-card reveal">
            <p>{t("facebookBody")}</p>
            <a
              href={FACEBOOK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="landing-btn landing-btn-facebook"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.87.24-1.46 1.5-1.46h1.6V4.45c-.28-.04-1.23-.12-2.34-.12-2.32 0-3.9 1.42-3.9 4.02v2.24H7.7v3h2.66V21h3.14Z" />
              </svg>
              {t("facebookCta")}
            </a>
          </div>
        </section>
      </div>
    </main>
  );
}
