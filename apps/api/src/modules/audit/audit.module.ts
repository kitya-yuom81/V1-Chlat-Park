import { Global, Module } from "@nestjs/common";

import { AuditService } from "./audit.service.js";

/**
 * The audit log writer, available to every module.
 *
 * Global because almost every feature writes audit rows: sign-in, entry,
 * exit, payment, pricing changes. A feature module should not have to import
 * it to record what happened.
 */
@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
