"use client";

import { usePathname } from "next/navigation";

/**
 * Shows the site header or footer everywhere except inside the full-screen
 * apps, which bring their own: the guard tablet (`/en/guard/…`) and the
 * rider pages (poster, joining, signing in, a member's and a guest's
 * parking, the payment wall).
 *
 * The header and footer are rendered by the locale layout, which every page
 * shares; a nested layout cannot remove them, so this small switch does.
 */
const FULL_SCREEN_APPS = ["guard", "p", "join", "signin", "me", "guest", "pay"];

export function SiteChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const section = pathname.split("/")[2] ?? "";
  if (FULL_SCREEN_APPS.includes(section)) {
    return null;
  }
  return <>{children}</>;
}
