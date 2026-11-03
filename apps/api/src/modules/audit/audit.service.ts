import { Injectable, Logger } from "@nestjs/common";

import type { Prisma } from "../../generated/prisma/client.js";
import { PrismaService } from "../../prisma/prisma.service.js";

/** One audit row, as a feature describes it. */
export interface AuditEntry {
  /** What happened, e.g. `auth.login`. Dotted, lowercase, past tense or noun. */
  action: string;
  /** The kind of thing it happened to, e.g. `user`, `parking_session`. */
  entityType: string;
  /** The id of that thing, when there is one. */
  entityId?: string | null;
  /** Who did it. `null` for an anonymous caller (a failed sign-in). */
  actorUserId?: string | null;
  /** The site it happened at, when it is site-scoped. */
  siteId?: string | null;
  /** A human reason, when the action requires one (a void, an override). */
  reason?: string | null;
  /** Anything else worth keeping. Never a password, a token or a hash. */
  metadata?: Prisma.InputJsonObject;
  /** The request's correlation id. */
  requestId?: string | null;
}

/**
 * Writes rows to `audit_logs`.
 *
 * The audit log is append-only: this service has a `write` method and
 * nothing else. There is no update and no delete, on purpose.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Record one audit row.
   *
   * Pass a transaction client (`tx`) when the row must commit or roll back
   * together with the change it describes — a payment and its audit row, for
   * example. Without one, the row is written on its own.
   */
  async write(entry: AuditEntry, tx?: Prisma.TransactionClient): Promise<void> {
    const client = tx ?? this.prisma;

    await client.auditLog.create({
      data: {
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        actorUserId: entry.actorUserId ?? null,
        siteId: entry.siteId ?? null,
        reason: entry.reason ?? null,
        metadataJson: entry.metadata ?? {},
        requestId: entry.requestId ?? null,
      },
    });
  }

  /**
   * Record a row, but never fail the request because of it.
   *
   * For rows that describe a request which is failing anyway (a wrong
   * password): the caller must get its 401, not a 500 because the audit
   * insert hiccupped.
   */
  async writeSafely(entry: AuditEntry): Promise<void> {
    try {
      await this.write(entry);
    } catch (error) {
      this.logger.error(`Could not write the audit row "${entry.action}"`, error as Error);
    }
  }
}
