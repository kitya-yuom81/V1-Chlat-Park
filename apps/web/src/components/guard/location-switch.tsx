"use client";

import { useState } from "react";

import { Icon } from "./icon";

/**
 * The "Current location" switch (Figma dashboard): the sites this guard is
 * assigned to, from `GET /auth/me/sites`. Choosing one reloads the tablet
 * for that site; the list can never offer a site the API did not.
 */
export function LocationSwitch({
  sites,
  currentId,
  baseHref,
  labels,
}: {
  sites: { id: string; name: string }[];
  currentId: string;
  baseHref: string;
  labels: { assigned: string; campus: string; onlyAssigned: string };
}) {
  const [open, setOpen] = useState(false);
  const current = sites.find((site) => site.id === currentId) ?? sites[0];

  return (
    <div className="location-selector">
      <button
        type="button"
        className="location-trigger"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span className="location-pin">●</span>
        <strong>{current?.name}</strong>
        {sites.length > 1 && <span className={`location-caret ${open ? "open" : ""}`}>⌄</span>}
      </button>
      {open && (
        <div className="location-menu" role="listbox" aria-label={labels.assigned}>
          <div className="location-menu-heading">
            <Icon name="shield" size={15} />
            <span>{labels.assigned}</span>
          </div>
          {sites.map((site) => (
            <a
              key={site.id}
              role="option"
              aria-selected={site.id === currentId}
              className={site.id === currentId ? "selected" : ""}
              href={`${baseHref}?site=${site.id}${site.id === currentId ? "" : "&switched=1"}`}
            >
              <span>
                <small>{labels.campus}</small>
                <strong>{site.name}</strong>
              </span>
              {site.id === currentId && (
                <span className="location-check">
                  <Icon name="check" size={15} />
                </span>
              )}
            </a>
          ))}
          <div className="location-access-note">
            <Icon name="lock" size={13} />
            {labels.onlyAssigned}
          </div>
        </div>
      )}
    </div>
  );
}
