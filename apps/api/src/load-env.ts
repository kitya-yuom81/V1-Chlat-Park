import { existsSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Loads the repository-root `.env` for local development.
 *
 * **This module must be the first import of `main.ts`.** ES modules run their
 * imports *before* the importing file's own code, and `app.module.ts` reads
 * the environment (`getEnv()`) while it is being imported. Loading `.env`
 * inside `bootstrap()` is therefore too late: the validation has already
 * failed. Importing this file first runs it before anything else.
 *
 * Docker, CI and production set the variables directly, so this is a no-op
 * there: it never runs in production, and `process.loadEnvFile` never
 * overwrites a variable that is already set. `src/load-env.ts` and
 * `dist/load-env.js` both sit three levels below the repository root.
 */
if (process.env["NODE_ENV"] !== "production") {
  const rootEnv = resolve(import.meta.dirname, "../../../.env");
  if (existsSync(rootEnv)) {
    process.loadEnvFile(rootEnv);
  }
}
