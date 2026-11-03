import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

import { getEnv } from "../config/env.js";

/** Run every connection in UTC, whatever the server's default is. */
export const PG_SESSION_OPTIONS = "-c TimeZone=UTC";

/**
 * The Prisma service.
 *
 * Prisma 7 requires a **driver adapter**: the client no longer opens a
 * connection itself, it is handed one. This service builds the `pg` adapter
 * from `DATABASE_URL` and hands it to the client.
 *
 * There is no `@nestjs/prisma` package for NestJS 12 (it still targets
 * NestJS 10/11), so the service is written by hand.
 *
 * **Every connection runs in UTC** (`TimeZone=UTC`). The `pg` adapter sends
 * dates as UTC wall-clock values; a database whose default time zone is not
 * UTC (a Postgres installed on a laptop in Phnom Penh is `+07`) would read
 * them as local time and store every `expiresAt` 7 hours early, while
 * `DEFAULT CURRENT_TIMESTAMP` columns stay right. Pinning the session to UTC
 * makes both agree on any server. It is deliberately thin:
 * connect on init, disconnect on destroy, expose the client as `prisma`.
 *
 * ```ts
 * constructor(private readonly prisma: PrismaService) {}
 * const site = await this.prisma.parkingSite.findUnique({ where: { id } });
 * ```
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    const env = getEnv();

    super({
      adapter: new PrismaPg({ connectionString: env.DATABASE_URL, options: PG_SESSION_OPTIONS }),
    });
  }

  /** Open the connection pool when the module initialises. */
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  /** Close the connection pool when the module is destroyed. */
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
