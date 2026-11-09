import { expect, test, type Locator, type Page } from "@playwright/test";

import { nextErrorOverlay, watchForProblems } from "./support/harness";

/**
 * The app shell.
 *
 * The landing page, the locale routing, the navigation, and the pages anyone
 * can open without signing in. The rider, guard and admin flows themselves
 * are covered by the API e2e suite and the browser checks of Days 14–18.
 */

/** The locales the app ships. */
const LOCALES = ["en", "km"] as const;

/**
 * Pages anyone can open signed out. The old ticket page (`/en/ticket/claim`)
 * was replaced by the rider pages on Day 17 (ADR-014).
 */
const PLACEHOLDER_ROUTES = [
  "/en/login",
  "/en/guard/login",
  "/en/owner/sites",
  "/en/admin",
  "/en/p/aupp-main-gate",
  "/en/join",
] as const;

/** The hrefs of every link in the site's navigation. */
async function navigationHrefs(page: Page): Promise<string[]> {
  return page
    .getByRole("navigation")
    .getByRole("link")
    .evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute("href") ?? ""));
}

/**
 * The locale switch's link to the given locale.
 *
 * The switch is found by the `lang` attribute of its links rather than by
 * its label, because the label is translated — "Language" in English,
 * "ភាសា" in Khmer — and the suite must not depend on the copy.
 */
function localeLink(page: Page, locale: string): Locator {
  // `:visible` because the mobile menu renders a second switch that is
  // hidden on a desktop viewport; only one is on screen at a time.
  return page.getByRole("banner").locator(`a[lang="${locale}"]:visible`);
}

test.describe("the landing page", () => {
  for (const locale of LOCALES) {
    test(`renders in ${locale}`, async ({ page }) => {
      const response = await page.goto(`/${locale}`);

      expect(response?.status()).toBe(200);

      // The locale layout owns the `lang` attribute: a Khmer page that
      // announces `lang="en"` tells a screen reader the wrong language.
      await expect(page.locator("html")).toHaveAttribute("lang", locale);

      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });
  }

  test("renders a populated heading in each locale", async ({ page }) => {
    await page.goto("/en");
    const english = await page.getByRole("heading", { level: 1 }).innerText();

    await page.goto("/km");
    const khmer = await page.getByRole("heading", { level: 1 }).innerText();

    // The two catalogues are not a copy of each other — the guard at the
    // gate reads Khmer — but both are populated.
    expect(english.trim().length).toBeGreaterThan(0);
    expect(khmer.trim().length).toBeGreaterThan(0);
    expect(khmer).not.toBe(english);
  });
});

test.describe("the navigation", () => {
  /**
   * The four destinations must be reachable at every width.
   *
   * They were briefly hidden behind a width breakpoint, which left a visitor
   * on a phone with no way to reach the owner or admin surfaces except by
   * typing the URL. This test is the guard against that coming back.
   */
  for (const width of [320, 390, 768, 1440] as const) {
    test(`shows every destination at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/en");

      const header = page.getByRole("banner");
      const menu = header.getByRole("button", { name: "Open menu" });

      // Narrow screens keep the destinations behind the three-line button;
      // wide ones show them on the bar. Either way they must be reachable.
      if (await menu.isVisible()) {
        await menu.click();
        await expect(menu).toHaveAttribute("aria-expanded", "true");
      } else {
        await expect(menu).toBeHidden();
      }

      for (const name of ["Park here", "Guard dashboard", "Owner dashboard", "Admin dashboard"]) {
        await expect(
          header.getByRole("link", { name, exact: true }),
          `"${name}" must be visible at ${width}px`,
        ).toBeVisible();
      }
    });
  }

  test("the menu button opens and closes the destinations", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/en");

    const header = page.getByRole("banner");
    const menu = header.getByRole("button", { name: "Open menu" });
    const panel = page.locator("#site-nav-menu");

    await expect(panel).toBeHidden();
    await menu.click();
    await expect(panel).toBeVisible();

    // Escape closes it and puts focus back on the button that opened it.
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(menu).toBeFocused();

    // Following a destination closes the panel.
    await menu.click();
    await panel.getByRole("link", { name: "Owner dashboard", exact: true }).click();
    await expect(page).toHaveURL(/\/en\/owner\/sites$/);
    await expect(panel).toBeHidden();
  });

  for (const locale of LOCALES) {
    test(`the header links keep the ${locale} prefix`, async ({ page }) => {
      await page.goto(`/${locale}`);

      const hrefs = await navigationHrefs(page);

      expect(hrefs.length).toBeGreaterThan(0);

      for (const href of hrefs) {
        // The links are the locale-aware `Link`, so the prefix is always
        // there and a link can never drop the locale.
        expect(href, `the link ${href} must keep the ${locale} prefix`).toContain(`/${locale}/`);
      }
    });
  }

  test("the locale switch moves to the other locale and keeps the path", async ({ page }) => {
    await page.goto("/en/login");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    // The switch is a control now: the `common.language`, `common.english`
    // and `common.khmer` catalogue keys are rendered in the header, and the
    // Khmer option leads to the *same page* in Khmer.
    await localeLink(page, "km").click();

    await expect(page).toHaveURL(/\/km\/login$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "km");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    for (const href of await navigationHrefs(page)) {
      expect(href).toContain("/km/");
    }
  });

  test("the chosen theme survives a language switch", async ({ page }) => {
    // Regression: React re-rendered `<html>` without its class on a language
    // change, so a dark page turned light. The theme is now rendered by the
    // server from a cookie, so the class is part of the HTML itself.
    await page.goto("/en");
    await page.evaluate(() => {
      document.cookie = "chlat-theme=dark; path=/; SameSite=Lax";
    });
    await page.reload();

    await expect(page.locator("html")).toHaveClass(/dark/);

    await localeLink(page, "km").click();

    await expect(page).toHaveURL(/\/km(\/|$)/);
    await expect(page.locator("html")).toHaveClass(/dark/);
  });

  test("the theme and language controls are on screen at every width", async ({ page }) => {
    for (const width of [320, 390, 1440] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/en");

      const header = page.getByRole("banner");

      // Both controls stay in the bar on a phone: neither is tucked into the
      // mobile menu, so changing either is a single tap.
      await expect(
        header.getByRole("button", { name: /switch to (light|dark) mode/i }),
        `the theme switch must be visible at ${width}px`,
      ).toBeVisible();
      await expect(
        header.locator('a[lang="km"]:visible'),
        `the language switch must be visible at ${width}px`,
      ).toHaveCount(1);
    }
  });

  test("the current locale is marked in the switch", async ({ page }) => {
    for (const locale of LOCALES) {
      await page.goto(`/${locale}`);

      // The current locale is the one that is marked; the other one is the
      // way out of this language.
      await expect(localeLink(page, locale)).toHaveAttribute("aria-current", "page");
      await expect(localeLink(page, locale === "en" ? "km" : "en")).not.toHaveAttribute(
        "aria-current",
        "page",
      );
    }
  });

  test("a header link leads to the page it names", async ({ page }) => {
    await page.goto("/en");

    const link = page.getByRole("navigation").getByRole("link").first();
    const href = await link.getAttribute("href");

    await link.click();

    await expect(page).toHaveURL(new RegExp(`${href ?? ""}$`));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});

test.describe("the placeholder pages", () => {
  for (const route of PLACEHOLDER_ROUTES) {
    test(`${route} mounts without error`, async ({ page }) => {
      const problems = watchForProblems(page);

      const response = await page.goto(route);

      expect(response?.status()).toBe(200);

      // Every page of the app opens with a heading, and so does every
      // placeholder page. The rider surfaces carry a top-bar title and a
      // content title, both level 1, so the first one is the one asserted;
      // the point of this test is that the page mounted, not the heading
      // count.
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();

      // A page that failed to mount is replaced by the Next.js error
      // overlay; the app's own chrome is gone with it.
      expect(await nextErrorOverlay(page)).toBeNull();

      expect(problems.pageErrors).toEqual([]);
      expect(problems.consoleErrors).toEqual([]);
    });
  }
});

test.describe("an unknown route", () => {
  test("answers 404 under an unknown locale", async ({ page }) => {
    const response = await page.goto("/xx/does-not-exist");

    // The proxy rewrites an unknown locale onto the default one, and the
    // route behind it does not exist: the answer is a 404, not a broken
    // page and not a 500.
    expect(response?.status()).toBe(404);

    await expect(page.getByRole("heading", { level: 1 })).toContainText("404");
  });

  test("answers 404 under a known locale", async ({ page }) => {
    const response = await page.goto("/en/does-not-exist");

    expect(response?.status()).toBe(404);
  });
});
