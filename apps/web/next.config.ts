import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import createNextIntlPlugin from "next-intl/plugin";

import type { NextConfig } from "next";

/**
 * The workspace packages are consumed from their built `dist/` (their
 * `package.json` `exports` point there). Turbo builds them before `dev`, but
 * starting Next from this package (`npx next dev`) skips that step, and the
 * app then fails with:
 *
 *   Module not found: Can't resolve '@chlat/contracts/prefix'
 *
 * which takes down every page that uses the session helper — the admin layout
 * included. Build the missing output here, once, so the app boots either way.
 */
function ensureWorkspaceBuilds(): void {
  const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
  const packages = [
    { name: "@chlat/contracts", dir: "contracts" },
    { name: "@chlat/api-client", dir: "api-client" },
  ];
  const missing = packages.filter(
    (pkg) => !existsSync(join(repoRoot, "packages", pkg.dir, "dist", "index.js")),
  );

  if (missing.length === 0) return;

  const filters = missing.map((pkg) => `--filter ${pkg.name}`).join(" ");
  execSync(`pnpm ${filters} build`, { cwd: repoRoot, stdio: "inherit" });
}

ensureWorkspaceBuilds();

/**
 * The Next.js configuration.
 *
 * `transpilePackages` lets the app consume the workspace packages' TypeScript
 * sources directly, so a change in `@chlat/contracts` is picked up without a
 * rebuild of the package.
 *
 * Note: Next 16 removed the `eslint` config key — linting now runs as a
 * separate step (`pnpm lint`), which is what the CI workflow does. Do not
 * run `next lint`.
 *
 * `createNextIntlPlugin` points next-intl at `src/lib/i18n/request.ts` and
 * at the request-config path used by the proxy. It must wrap the config
 * object, so the plugin is applied to the exported configuration.
 */
const withNextIntl = createNextIntlPlugin("./src/lib/i18n/request.ts");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@chlat/contracts", "@chlat/api-client"],
  output: "standalone",
  typedRoutes: true,
};

export default withNextIntl(nextConfig);
