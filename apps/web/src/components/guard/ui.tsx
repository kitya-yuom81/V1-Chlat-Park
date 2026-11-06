import type { ReactNode } from "react";

import { Icon, type IconName } from "./icon";
import { LangToggle } from "../lang-toggle";

/**
 * The guard tablet's building blocks, from the Figma prototype: the brand,
 * buttons, status pills and the page header. They use the prototype's own
 * class names (styles/guard.css), so the tablet keeps its theme.
 *
 * Server- and client-safe: no hooks, no browser APIs.
 */

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <div className={`brand ${light ? "brand-light" : ""}`}>
      <span className="brand-mark">
        <Icon name="logo" size={25} />
      </span>
      <span>
        ChlatPark <b>Guard</b>
      </span>
    </div>
  );
}

type Variant = "primary" | "secondary" | "danger" | "ghost";

export function Button({
  children,
  onClick,
  variant = "primary",
  disabled = false,
  type = "button",
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: Variant;
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
}) {
  return (
    <button
      type={type}
      className={`button button-${variant} ${className}`}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

/** A link that looks like a {@link Button}. */
export function ButtonLink({
  href,
  children,
  variant = "primary",
  className = "",
}: {
  href: string;
  children: ReactNode;
  variant?: Variant;
  className?: string;
}) {
  return (
    <a href={href} className={`button button-${variant} ${className}`}>
      {children}
    </a>
  );
}

export function StatusPill({
  children,
  tone = "success",
}: {
  children: ReactNode;
  tone?: "success" | "warning" | "blue" | "neutral" | "danger" | "muted";
}) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

/**
 * The white bar at the top of every inner page: back, the page name, and
 * room for a status on the right.
 */
export function AppHeader({
  title,
  eyebrow,
  backHref,
  backLabel,
  trailing,
}: {
  title: string;
  eyebrow: string;
  backHref?: string;
  backLabel: string;
  trailing?: ReactNode;
}) {
  return (
    <header className="app-header">
      <div className="header-leading">
        {backHref ? (
          <a className="icon-button" href={backHref} aria-label={backLabel}>
            <Icon name="back" />
          </a>
        ) : (
          <Brand />
        )}
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <strong>{title}</strong>
        </div>
      </div>
      <div className="header-tools">
        <LangToggle />
        {trailing}
      </div>
    </header>
  );
}

/** A message inside a page: something failed, or there is nothing to show. */
export function GuardNotice({
  icon = "alert",
  tone = "danger",
  title,
  body,
  children,
}: {
  icon?: IconName;
  tone?: "danger" | "neutral" | "warning";
  title: string;
  body?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={`guard-notice guard-notice-${tone}`}
      role={tone === "neutral" ? "status" : "alert"}
    >
      <span className="guard-notice-icon">
        <Icon name={icon} size={24} />
      </span>
      <div>
        <strong>{title}</strong>
        {body && <p>{body}</p>}
        {children && <div className="guard-notice-actions">{children}</div>}
      </div>
    </div>
  );
}
