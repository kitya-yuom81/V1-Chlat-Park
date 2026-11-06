"use client";

import { useState, type ReactNode } from "react";

/**
 * The member's own photo (their face, or their motorcycle), loaded through
 * `/api/rider/photo` with their sign-in — never from a public address. Falls
 * back to `fallback` (initials, an icon) when there is no photo yet.
 */
export function OwnPhoto({
  kind,
  registrationId,
  alt,
  className,
  fallback,
}: {
  kind: "me" | "motorcycle";
  registrationId?: string;
  alt: string;
  className?: string;
  fallback: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  const src =
    kind === "me"
      ? "/api/rider/photo?kind=me"
      : `/api/rider/photo?kind=motorcycle&registration=${registrationId ?? ""}`;
  return (
    // A plain <img>: a private, uncached photo, not for next/image.
    <img className={className} src={src} alt={alt} onError={() => setFailed(true)} />
  );
}
