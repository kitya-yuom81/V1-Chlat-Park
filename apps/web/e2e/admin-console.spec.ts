import { expect, test, type Page } from "@playwright/test";

/**
 * The super admin console.
 *
 * The console is one design across six pages: the same frame, the same page
 * header, the same content column, the same panel and table rhythm. These
 * tests are what keeps it that way — they measure the rendered page rather
 * than the components, so a change that quietly shifts one page off the
 * shared grid fails here instead of in review.
 *
 * They sign in as the super admin the compose stack seeds. When those
 * credentials are not configured the whole file is skipped rather than
 * failing: a developer running the suite against a stack without seed data
 * should not see unrelated red.
 *
 * The sign-in happens once per test (four in total, not one per page), which
 * keeps the suite well under the login rate limit.
 */

const ADMIN_EMAIL = process.env["E2E_ADMIN_EMAIL"];
const ADMIN_PASSWORD = process.env["E2E_ADMIN_PASSWORD"];
const configured = Boolean(ADMIN_EMAIL && ADMIN_PASSWORD);

/** Every surface of the console, with the navigation label it must activate. */
const PAGES = [
  {
    href: "/en/admin",
    title: "Platform administration",
    nav: "Dashboard",
    eyebrow: "Platform overview",
  },
  { href: "/en/admin/revenue", title: "Revenue", nav: "Revenue", eyebrow: "Money" },
  { href: "/en/admin/adoption", title: "Adoption", nav: "Adoption", eyebrow: "Usage" },
  { href: "/en/admin/owners", title: "Platform owners", nav: "Owners", eyebrow: "Businesses" },
  { href: "/en/admin/sites", title: "Platform sites", nav: "Sites", eyebrow: "Locations" },
  { href: "/en/admin/audit", title: "Audit log", nav: "Audit log", eyebrow: "Accountability" },
] as const;

/** Sign the super admin in and land on the dashboard. */
async function signIn(page: Page): Promise<void> {
  await page.goto("/en/login?next=%2Fen%2Fadmin");
  await page.waitForLoadState("networkidle");

  await page.getByLabel("Email").fill(ADMIN_EMAIL as string);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD as string);
  await page.getByRole("button", { name: /sign in/i }).click();

  // A cold dev server compiles the dashboard on the first sign-in, so the
  // navigation wait is generous; a production image answers at once.
  await expect(page).toHaveURL(/\/en\/admin$/, { timeout: 20_000 });
}

/** The console's own navigation, not the site header's. */
function consoleNav(page: Page) {
  return page.getByRole("navigation", { name: "Admin console" });
}

test.describe("the admin console", () => {
  test.skip(
    !configured,
    "Set E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD (the compose seed creates them) to run the admin suite.",
  );

  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("shows the same frame and the current page on every surface", async ({ page }) => {
    for (const item of PAGES) {
      await page.goto(item.href);

      // The page header: an eyebrow above the title.
      const header = page.locator("main header").first();
      await expect(header.getByRole("heading", { level: 1 })).toHaveText(item.title);
      await expect(header.locator(".admin-eyebrow")).toHaveText(new RegExp(item.eyebrow, "i"));

      // The frame is the same everywhere: the console navigation and the
      // signed-in identity are present on every page.
      await expect(consoleNav(page)).toBeVisible();
      await expect(page.getByText("Signed in as")).toBeVisible();

      // Exactly one destination is current, and it is the right one.
      const current = consoleNav(page).locator('a[aria-current="page"]');
      await expect(current).toHaveCount(1);
      await expect(current).toHaveText(item.nav);
    }
  });

  test("aligns every page on one content column", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    let expected: { left: number; width: number } | null = null;

    for (const item of PAGES) {
      await page.goto(item.href);

      const heading = page.locator("main h1").first();
      await expect(heading).toBeVisible();
      const main = await page.locator("main").first().boundingBox();

      expect(main, `${item.href} must lay out its main column`).not.toBeNull();
      if (!main) return;

      // Every page uses the same container, padding and type scale, so the
      // main column starts at the same x with the same available width.
      const first = { left: Math.round(main.x), width: Math.round(main.width) };
      expected ??= first;

      expect(first.left, `${item.href} must share the content column`).toBe(expected.left);
      expect(first.width, `${item.href} must share the content width`).toBe(expected.width);
    }
  });

  test("keeps the stat cards on one grid", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/en/admin");

    const cards = page.locator(".admin-stat");
    const count = await cards.count();
    expect(count, "the dashboard renders stat cards").toBeGreaterThan(0);

    // The first row shares one top edge and one card height: they are grid
    // siblings, not hand-positioned boxes.
    const firstRow = await cards.evaluateAll((elements) => {
      const boxes = elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { top: Math.round(rect.top), height: Math.round(rect.height) };
      });
      const top = boxes[0]?.top;
      return boxes.filter((box) => box.top === top);
    });

    expect(firstRow.length).toBeGreaterThan(1);
    const heights = new Set(firstRow.map((box) => box.height));
    expect(heights.size, "cards in a row must be the same height").toBe(1);
  });

  test("does not overflow at any width", async ({ page }) => {
    // Three widths across six pages is eighteen visits; a cold dev server
    // compiles each page on its first hit, which is slower than the default
    // per-test budget allows. The assertions themselves are instant.
    test.setTimeout(120_000);

    for (const width of [390, 768, 1440] as const) {
      await page.setViewportSize({ width, height: 900 });

      for (const item of PAGES) {
        await page.goto(item.href, { waitUntil: "domcontentloaded" });

        // A page that scrolls sideways has a layout bug: a fixed minimum
        // width, a filter form that cannot wrap, or a table that escaped its
        // scroll container.
        await expect
          .poll(
            () =>
              page.evaluate(
                () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
              ),
            { message: `${item.href} must not scroll sideways at ${width}px` },
          )
          .toBe(0);
      }
    }
  });
});
