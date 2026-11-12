"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";

import { applyStoredTheme } from "@/lib/theme";

/**
 * Keeps the theme on `<html>` while the app navigates.
 *
 * The `<html>` element is rendered by the locale layout, and that layout does
 * not know the visitor's theme (it is stored in the browser, and reading a
 * cookie in the layout would make every page dynamic). So React renders
 * `<html lang>` with no class, and a client-side navigation — switching
 * language, for example — reconciles the element and drops the `dark` class
 * that the boot script added. The stored preference never changed; the page
 * simply went light.
 *
 * This component re-applies the stored theme after every navigation. It is a
 * **layout** effect, so the class is back before the browser paints: no flash
 * of the wrong theme.
 */
export function ThemeSync() {
  const pathname = usePathname();

  useLayoutEffect(() => {
    applyStoredTheme();
  }, [pathname]);

  return null;
}
