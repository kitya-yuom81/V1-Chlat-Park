/**
 * The seed script.
 *
 * It materialises the permission catalogue and the role grants from
 * `@chlat/contracts` into the database. The catalogue in the package is the
 * **source of truth**; the `permissions` and `role_permissions` tables are
 * its projection. The script is idempotent: running it twice leaves the
 * database in the same state.
 *
 * It also creates the first super admin, so a fresh environment has somebody
 * who can sign in to the admin console. The password comes from the
 * environment; it is never hard-coded and never printed.
 *
 * Outside production it can also create a small demo world (one owner, three
 * sites with a price each, two guards with a Guard ID each) for local
 * development and demos — see `seedDemoData` below — and three demo members
 * with motorcycles, taken from the Figma prototypes (V1, ADR-014) — see
 * `seedDemoMembers`.
 *
 * Run it with:  pnpm db:seed
 */

import { createHmac } from "node:crypto";

import { PrismaPg } from "@prisma/adapter-pg";
import {
  PERMISSIONS,
  PERMISSION_KEYS,
  ROLE_PERMISSIONS,
  ROLES,
  normalizePlate,
  type Role,
} from "@chlat/contracts";

import type { PrismaClient as PrismaClientType } from "../src/generated/prisma/client.js";

/**
 * The generated Prisma client.
 *
 * The client is *generated* — `prisma generate` writes TypeScript to
 * `src/generated/prisma`, and the API's build compiles it to
 * `dist/generated/prisma`. The seed runs against the **compiled** output,
 * because the generated sources import each other with `.js` extensions that
 * Node's type-stripping cannot resolve from TypeScript source.
 *
 * The import is dynamic, and the specifier is built at runtime, so
 * TypeScript does not try to resolve a declaration file for the compiled
 * JavaScript. The *type* comes from the generated source; the *value* comes
 * from the compiled file.
 */
const { PrismaClient } = (await import(
  new URL("../dist/generated/prisma/client.js", import.meta.url).href
)) as unknown as { PrismaClient: typeof PrismaClientType };

const connectionString = process.env["DIRECT_DATABASE_URL"] ?? process.env["DATABASE_URL"];

if (!connectionString) {
  throw new Error(
    "The seed script needs DATABASE_URL (or DIRECT_DATABASE_URL) in the environment.",
  );
}

// Every connection runs in UTC, like the API's (see `PrismaService`).
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString, options: "-c TimeZone=UTC" }),
});

/**
 * The scope kind a permission acts within.
 *
 * The catalogue's `scopeKind` is the *catalogue* scope (`platform | site |
 * self | public`), which is exactly the vocabulary the `permissions` table
 * stores.
 */
function scopeKindFor(key: keyof typeof PERMISSIONS): "platform" | "site" | "self" | "public" {
  return PERMISSIONS[key].scopeKind;
}

/** The category a permission belongs to. */
function categoryFor(key: keyof typeof PERMISSIONS): string {
  return PERMISSIONS[key].category;
}

async function seedPermissions(): Promise<void> {
  for (const key of PERMISSION_KEYS) {
    await prisma.permission.upsert({
      where: { key },
      create: {
        key,
        description: PERMISSIONS[key].description,
        scopeKind: scopeKindFor(key),
        category: categoryFor(key),
      },
      update: {
        description: PERMISSIONS[key].description,
        scopeKind: scopeKindFor(key),
        category: categoryFor(key),
      },
    });
  }

  console.log(`[seed] ${PERMISSION_KEYS.length} permissions`);
}

async function seedRolePermissions(): Promise<void> {
  let count = 0;

  for (const role of ROLES) {
    for (const key of ROLE_PERMISSIONS[role as Role]) {
      await prisma.rolePermission.upsert({
        where: { role_permissionKey: { role: role as Role, permissionKey: key } },
        create: { role: role as Role, permissionKey: key },
        update: {},
      });
      count += 1;
    }
  }

  console.log(`[seed] ${count} role permissions across ${ROLES.length} roles`);
}

/**
 * Create the first super admin.
 *
 * The email and the password come from the environment. The password is
 * hashed with Argon2id and is never logged.
 */
async function seedSuperAdmin(): Promise<void> {
  const email = process.env["SEED_ADMIN_EMAIL"];
  const password = process.env["SEED_ADMIN_PASSWORD"];

  if (!email || !password) {
    console.log(
      "[seed] SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD are not set — no super admin created.",
    );
    return;
  }

  if (password.length < 12) {
    throw new Error("SEED_ADMIN_PASSWORD must be at least 12 characters long.");
  }

  const argon2 = (await import("argon2")).default;
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

  await prisma.user.upsert({
    where: { email },
    create: {
      email,
      passwordHash,
      displayName: "Super Admin",
      role: "super_admin",
      status: "active",
      scopeKind: "platform",
    },
    update: {
      passwordHash,
      role: "super_admin",
      status: "active",
      scopeKind: "platform",
    },
  });

  console.log(`[seed] super admin "${email}" is ready`);
}

/**
 * The demo sites. `code` is the stable key that makes the demo seed idempotent.
 *
 * They are the three locations of the Figma guard tablet. The demo guard works
 * at two of them (so the location switch has something to switch between); the
 * second guard works only at Building B, so "Guard A cannot act at Building B"
 * can still be tried locally (Day 5).
 */
const DEMO_SITES = [
  {
    code: "aupp-main-gate",
    name: "AUPP Main Gate Parking",
    address: "American University of Phnom Penh, Phnom Penh",
    timezone: "Asia/Phnom_Penh",
    currency: "KHR",
    flatFeeMinor: 2000,
  },
  {
    code: "aupp-building-a",
    name: "AUPP Building A Parking",
    address: "American University of Phnom Penh, Building A, Phnom Penh",
    timezone: "Asia/Phnom_Penh",
    currency: "KHR",
    flatFeeMinor: 1000,
  },
  {
    code: "aupp-building-b",
    name: "AUPP Building B Parking",
    address: "American University of Phnom Penh, Building B, Phnom Penh",
    timezone: "Asia/Phnom_Penh",
    currency: "KHR",
    flatFeeMinor: 1500,
  },
] as const;

/**
 * The demo guards, their Guard ID (the tablet login, as in the Figma
 * `GRD-0194`) and the sites each is assigned to.
 */
const DEMO_GUARDS = [
  {
    email: "guard@chlatpark.local",
    guardCode: "GRD-0194",
    displayName: "Demo Guard",
    siteCodes: ["aupp-main-gate", "aupp-building-a"],
  },
  {
    email: "guard2@chlatpark.local",
    guardCode: "GRD-0195",
    displayName: "Demo Guard B",
    siteCodes: ["aupp-building-b"],
  },
] as const;

/**
 * Create a small demo world for local development: one owner with three
 * sites, a flat price at each, and two guards with a Guard ID each.
 *
 * It runs only outside production, and only when `SEED_DEMO_PASSWORD` is set
 * (at least 12 characters). The password is shared by the demo accounts,
 * hashed with Argon2id and never logged. Every write is an upsert keyed on a
 * stable value (email, site code, pricing version), so the seed stays
 * idempotent.
 */
async function seedDemoData(): Promise<void> {
  const password = process.env["SEED_DEMO_PASSWORD"];

  // A pilot server (friends testing, no real money) may opt in with
  // SEED_PILOT_DATA=true. Never set it on a server that takes real money.
  const pilot = process.env["SEED_PILOT_DATA"] === "true";
  if (process.env["NODE_ENV"] === "production" && !pilot) {
    console.log("[seed] NODE_ENV is production — no demo data created.");
    return;
  }

  if (!password) {
    console.log("[seed] SEED_DEMO_PASSWORD is not set — no demo data created.");
    return;
  }

  if (password.length < 12) {
    throw new Error("SEED_DEMO_PASSWORD must be at least 12 characters long.");
  }

  const argon2 = (await import("argon2")).default;
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

  const ownerUser = await prisma.user.upsert({
    where: { email: "owner@chlatpark.local" },
    create: {
      email: "owner@chlatpark.local",
      passwordHash,
      displayName: "Demo Owner",
      role: "owner",
      status: "active",
      scopeKind: "owned",
    },
    update: { passwordHash, role: "owner", status: "active", scopeKind: "owned" },
  });

  const owner = await prisma.parkingOwner.upsert({
    where: { userId: ownerUser.id },
    create: { userId: ownerUser.id, name: "Demo Parking Co." },
    update: {},
  });

  const siteIdByCode = new Map<string, string>();

  for (const { flatFeeMinor, ...siteData } of DEMO_SITES) {
    const site = await prisma.parkingSite.upsert({
      where: { code: siteData.code },
      create: {
        ...siteData,
        ownerId: owner.id,
        settingsJson: {
          entryClaimTtlSeconds: 300,
          acceptedPaymentMethods: ["CASH"],
          maxActiveSessionsPerPlate: 1,
          gracePeriodMinutes: 0,
          defaultLanguage: "km",
        },
      },
      update: {},
    });

    siteIdByCode.set(site.code, site.id);

    await prisma.pricingPolicy.upsert({
      where: { siteId_version: { siteId: site.id, version: 1 } },
      create: {
        siteId: site.id,
        version: 1,
        ruleType: "FLAT",
        configurationJson: { ruleType: "FLAT", amountMinor: flatFeeMinor, currency: "KHR" },
        effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
        createdById: ownerUser.id,
      },
      update: {},
    });
  }

  const guardIdByEmail = new Map<string, string>();

  for (const demoGuard of DEMO_GUARDS) {
    const guardUser = await prisma.user.upsert({
      where: { email: demoGuard.email },
      create: {
        email: demoGuard.email,
        passwordHash,
        displayName: demoGuard.displayName,
        role: "guard",
        status: "active",
        scopeKind: "assigned",
      },
      update: { passwordHash, role: "guard", status: "active", scopeKind: "assigned" },
    });

    const guard = await prisma.securityGuard.upsert({
      where: { userId: guardUser.id },
      create: { userId: guardUser.id, guardCode: demoGuard.guardCode },
      update: { guardCode: demoGuard.guardCode },
    });

    guardIdByEmail.set(demoGuard.email, guard.id);

    for (const siteCode of demoGuard.siteCodes) {
      const siteId = siteIdByCode.get(siteCode);
      if (!siteId) {
        throw new Error(`Unknown demo site "${siteCode}"`);
      }

      await prisma.guardSiteAssignment.upsert({
        where: { guardId_siteId: { guardId: guard.id, siteId } },
        create: { guardId: guard.id, siteId, role: "guard" },
        update: {},
      });
    }
  }

  console.log(
    "[seed] demo data is ready: owner@chlatpark.local (3 sites), " +
      "guard@chlatpark.local / GRD-0194 → aupp-main-gate (2,000 KHR) + aupp-building-a (1,000 KHR), " +
      "guard2@chlatpark.local / GRD-0195 → aupp-building-b (1,500 KHR)",
  );

  await seedDemoMembers(guardIdByEmail, siteIdByCode);
}

/**
 * The demo members, from the Figma prototypes (rider app and the guard's
 * "Registration Requests" list).
 *
 * - Sokha is **approved**: their SmartPass works (Day 10).
 * - Dara is **pending**: they appear in the guard's registration requests.
 * - Srey Mom is Sokha's sibling asking to **share** Sokha's motorcycle
 *   (role `ADDITIONAL`, pending).
 *
 * Phone numbers are E.164 (`+855…`), the member's sign-in name.
 */
const DEMO_MEMBERS = [
  {
    phone: "+85512345678",
    fullName: "Sokha Chann",
    studentId: "1A8-2345",
    motorcycle: { plate: "1AB-2345", brand: "Honda", model: "Beat", colour: "Black" },
    status: "APPROVED",
  },
  {
    phone: "+85596221904",
    fullName: "Dara Vannak",
    studentId: "1A8-2371",
    motorcycle: { plate: "1AC-5678", brand: "Honda", model: "Dream", colour: "Blue" },
    status: "PENDING",
  },
  {
    phone: "+85510882115",
    fullName: "Srey Mom",
    studentId: "1A8-2412",
    sharesPlate: "1AB-2345",
    status: "PENDING",
  },
] as const;

const DEMO_INSTITUTION = "American University of Phnom Penh";

/** `HMAC-SHA256(PLATE_PEPPER, normalized)`, exactly as the API computes it (ADR-007). */
function plateDigest(normalized: string): string {
  const pepper = process.env["PLATE_PEPPER"];
  if (!pepper) {
    throw new Error("The demo members need PLATE_PEPPER in the environment.");
  }
  return createHmac("sha256", pepper).update(normalized, "utf8").digest("hex");
}

/**
 * Create the demo members (V1, ADR-014), their profiles, motorcycles and
 * rider–motorcycle authorizations.
 *
 * A member has no password and no PIN (ADR-014 §1): registration signs the
 * browser in, and a new browser is approved by a guard ("Sign in on this
 * phone"). So the demo members get `passwordHash: null` — and an older
 * database that still holds a Day 7 PIN hash has it cleared. Every write is
 * an upsert keyed on a stable value (phone, plate, motorcycle + rider), so
 * the seed stays idempotent.
 */
async function seedDemoMembers(
  guardIdByEmail: Map<string, string>,
  siteIdByCode: Map<string, string>,
): Promise<void> {
  const reviewerGuardId = guardIdByEmail.get("guard@chlatpark.local");
  const reviewSiteId = siteIdByCode.get("aupp-main-gate");
  const motorcycleIdByPlate = new Map<string, string>();

  for (const member of DEMO_MEMBERS) {
    const user = await prisma.user.upsert({
      where: { phone: member.phone },
      create: {
        phone: member.phone,
        passwordHash: null,
        displayName: member.fullName,
        role: "user",
        status: "active",
        scopeKind: "self",
      },
      update: { passwordHash: null, role: "user", status: "active", scopeKind: "self" },
    });

    await prisma.riderProfile.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        fullName: member.fullName,
        institution: DEMO_INSTITUTION,
        studentId: member.studentId,
        phoneVerifiedAt: new Date("2026-10-30T01:00:00.000Z"),
      },
      update: {},
    });

    let motorcycleId: string | undefined;
    let role: "PRIMARY" | "ADDITIONAL" = "PRIMARY";

    if ("motorcycle" in member) {
      const normalized = normalizePlate(member.motorcycle.plate);
      const motorcycle = await prisma.motorcycle.upsert({
        where: {
          plateProvince_plateIdNormalized: { plateProvince: "PP", plateIdNormalized: normalized },
        },
        create: {
          plateIdOriginal: member.motorcycle.plate,
          plateIdNormalized: normalized,
          plateDigest: plateDigest(normalized),
          brand: member.motorcycle.brand,
          model: member.motorcycle.model,
          colour: member.motorcycle.colour,
          createdById: user.id,
        },
        update: {},
      });
      motorcycleId = motorcycle.id;
      motorcycleIdByPlate.set(member.motorcycle.plate, motorcycle.id);
    } else {
      motorcycleId = motorcycleIdByPlate.get(member.sharesPlate);
      role = "ADDITIONAL";
    }

    if (!motorcycleId) {
      throw new Error(`No demo motorcycle for "${member.fullName}"`);
    }

    const approved = member.status === "APPROVED";

    await prisma.motorcycleRider.upsert({
      where: { motorcycleId_riderUserId: { motorcycleId, riderUserId: user.id } },
      create: {
        motorcycleId,
        riderUserId: user.id,
        role,
        status: member.status,
        ...(approved
          ? {
              reviewedByGuardId: reviewerGuardId ?? null,
              reviewedAtSiteId: reviewSiteId ?? null,
              reviewedAt: new Date("2026-10-30T02:00:00.000Z"),
            }
          : {}),
      },
      update: {},
    });
  }

  console.log(
    "[seed] demo members are ready (no password — register a new member, or sign in " +
      'on a phone with "Sign in on this phone" and a guard\'s approval): ' +
      "+85512345678 Sokha (approved, 1AB-2345), " +
      "+85596221904 Dara (pending, 1AC-5678), " +
      "+85510882115 Srey Mom (pending, shares 1AB-2345)",
  );
}

async function main(): Promise<void> {
  await seedPermissions();
  await seedRolePermissions();
  await seedSuperAdmin();
  await seedDemoData();
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error("[seed] Failed:", error);
    await prisma.$disconnect();
    process.exitCode = 1;
  });
