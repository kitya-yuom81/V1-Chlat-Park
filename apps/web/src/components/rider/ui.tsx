import type { ReactNode } from "react";

import { LicencePlate } from "../licence-plate";
import { RiderIcon, type RiderIconName } from "./icon";
import { OwnPhoto } from "./own-photo";

/**
 * The rider pages' building blocks, from the Figma prototype: the logo,
 * buttons, badges, the top bar and bottom navigation, cards. They use the
 * prototype's class names (styles/rider.css), so the pages keep its theme.
 * Server- and client-safe: no hooks.
 */

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <div className={`logo ${light ? "logo-light" : ""}`}>
      {/* A plain <img>: a small static logo. */}
      <img src="/rider/chlatpark-logo.png" alt="ChlatPark" width={172} height={39} />
    </div>
  );
}

type Variant = "primary" | "secondary" | "outline" | "ghost";

export function Button({
  children,
  onClick,
  variant = "primary",
  icon,
  disabled = false,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: Variant;
  icon?: RiderIconName;
  disabled?: boolean;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      className={`button button-${variant}`}
      onClick={onClick}
      disabled={disabled}
    >
      {icon && <RiderIcon name={icon} size={18} />}
      <span>{children}</span>
    </button>
  );
}

export function ButtonLink({
  href,
  children,
  variant = "primary",
  icon,
}: {
  href: string;
  children: ReactNode;
  variant?: Variant;
  icon?: RiderIconName;
}) {
  return (
    <a href={href} className={`button button-${variant}`}>
      {icon && <RiderIcon name={icon} size={18} />}
      <span>{children}</span>
    </a>
  );
}

export function Badge({
  children,
  tone = "blue",
}: {
  children: ReactNode;
  tone?: "blue" | "green" | "amber" | "red" | "slate";
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

/** The white bar with "back" and the page name (the prototype's Header). */
export function TopBar({
  title,
  backHref,
  backLabel,
  trailing,
}: {
  title: string;
  backHref?: string;
  backLabel: string;
  /** Shown on the right (the language button). */
  trailing?: ReactNode;
}) {
  return (
    <header className="topbar">
      {backHref ? (
        <a className="icon-button" href={backHref} aria-label={backLabel}>
          <RiderIcon name="back" />
        </a>
      ) : (
        <span className="icon-button icon-button-empty" aria-hidden="true" />
      )}
      <h1 className="topbar-title">{title}</h1>
      {trailing ?? <span className="icon-button icon-button-empty" aria-hidden="true" />}
    </header>
  );
}

export type NavKey = "home" | "pass" | "history" | "profile";

/** The bottom navigation of a member's pages. */
export function BottomNav({
  locale,
  active,
  labels,
  className = "",
}: {
  locale: string;
  active: NavKey | null;
  labels: Record<NavKey, string>;
  className?: string;
}) {
  const items: [NavKey, RiderIconName, string][] = [
    ["home", "home", `/${locale}/me`],
    ["pass", "parking", `/${locale}/me/pass`],
    ["history", "history", `/${locale}/me/history`],
    ["profile", "user", `/${locale}/me/profile`],
  ];
  return (
    <nav className={`bottom-nav ${className}`} aria-label={labels.home}>
      {items.map(([key, icon, href]) => (
        <a
          key={key}
          href={href}
          className={active === key ? "nav-active" : ""}
          aria-current={active === key ? "page" : undefined}
        >
          <RiderIcon name={icon} size={21} />
          <span>{labels[key]}</span>
        </a>
      ))}
    </nav>
  );
}

/** The dark site header shown on wide screens (the prototype's "Rider portal"). */
export function SiteHeader({
  portal,
  campus,
  secure,
}: {
  portal: string;
  campus: string;
  secure: string;
}) {
  return (
    <div className="site-header">
      <Logo light />
      <div className="site-header-copy">
        <span>{portal}</span>
        <small>{campus}</small>
      </div>
      <div className="site-security">
        <RiderIcon name="shield" size={18} />
        {secure}
      </div>
    </div>
  );
}

export function MotorcycleCard({
  plate,
  plateProvince,
  model,
  colour,
  status,
  compact = false,
  photoRegistrationId,
}: {
  plate: string;
  /** The plate's province code; shown on the drawn plate. */
  plateProvince?: string | null;
  model: string;
  colour: string;
  status: { label: string; tone: "green" | "amber" | "red" | "slate" };
  compact?: boolean;
  /** The registration whose motorcycle photo to show, when one was uploaded. */
  photoRegistrationId?: string | null;
}) {
  const icon = <RiderIcon name="bike" size={compact ? 25 : 34} />;
  return (
    <div className={`motor-card ${compact ? "motor-compact" : ""}`}>
      <div className="motor-visual">
        {photoRegistrationId ? (
          <OwnPhoto
            kind="motorcycle"
            registrationId={photoRegistrationId}
            alt={plate}
            className="motor-photo"
            fallback={icon}
          />
        ) : (
          icon
        )}
      </div>
      <div className="motor-copy">
        <div className="row-between">
          <span className="eyebrow">{model.toUpperCase()}</span>
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
        <LicencePlate number={plate} province={plateProvince} size="sm" />
        <span className="muted">{colour}</span>
      </div>
    </div>
  );
}

export function Details({ items }: { items: [string, ReactNode][] }) {
  return (
    <div className="details">
      {items.map(([label, value]) => (
        <div className="detail-row" key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}

export function SuccessIcon({ error = false }: { error?: boolean }) {
  return (
    <div className={`success-icon ${error ? "error-icon" : ""}`}>
      <RiderIcon name={error ? "xCircle" : "check"} size={34} />
    </div>
  );
}

export function InfoCard({
  icon,
  title,
  body,
}: {
  icon: RiderIconName;
  title: string;
  body?: string;
}) {
  return (
    <div className="info-card">
      <RiderIcon name={icon} size={21} />
      <span>
        <strong>{title}</strong>
        {body && <small>{body}</small>}
      </span>
    </div>
  );
}

export function NoticeCard({
  icon = "info",
  tone = "",
  children,
}: {
  icon?: RiderIconName;
  tone?: "" | "amber" | "red";
  children: ReactNode;
}) {
  return (
    <div className={`notice-card ${tone}`} role={tone === "red" ? "alert" : "status"}>
      <RiderIcon name={icon} size={19} />
      <span>{children}</span>
    </div>
  );
}
