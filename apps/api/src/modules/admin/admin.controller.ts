import { Controller, Get, Query } from "@nestjs/common";
import {
  AdminAdoptionQuerySchema,
  AdminAuditQuerySchema,
  AdminListOwnersQuerySchema,
  AdminListSitesQuerySchema,
  AdminRangeQuerySchema,
  type AdminAdoption,
  type AdminAdoptionQuery,
  type AdminAuditQuery,
  type AdminAuditResponse,
  type AdminListOwnersQuery,
  type AdminListSitesQuery,
  type AdminOwnersResponse,
  type AdminRangeQuery,
  type AdminRevenue,
  type AdminSitesResponse,
} from "@chlat/contracts";

import { RequirePermissions } from "../../common/decorators/require-permissions.decorator.js";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import { AdminDirectoryService } from "./admin-directory.service.js";
import { AdminReportsService } from "./admin-reports.service.js";

/**
 * The admin console's read endpoints (docs/admin-api-contract.md), under
 * `/api/v1/admin`. Platform-scoped: only a super admin holds these
 * permissions; anybody else gets 403.
 *
 * | Route | Permission | Contract |
 * |---|---|---|
 * | `GET /admin/revenue` | `platform.revenue.read` | `adminRevenueRoute` |
 * | `GET /admin/adoption` | `platform.analytics.read` | `adminAdoptionRoute` |
 * | `GET /admin/sites` | `platform.sites.read` | `adminListSitesRoute` |
 * | `GET /admin/owners` | `platform.owners.read` | `adminListOwnersRoute` |
 * | `GET /admin/audit` | `platform.audit.read` | `adminAuditRoute` |
 *
 * The write actions of the same document (create a site or an owner,
 * suspend, export the audit log) are not part of the MVP.
 */
@Controller("admin")
export class AdminController {
  constructor(
    private readonly reports: AdminReportsService,
    private readonly directory: AdminDirectoryService,
  ) {}

  @Get("revenue")
  @RequirePermissions("platform.revenue.read")
  revenue(
    @Query(new ZodValidationPipe(AdminRangeQuerySchema)) query: AdminRangeQuery,
  ): Promise<AdminRevenue> {
    return this.reports.revenue(query);
  }

  @Get("adoption")
  @RequirePermissions("platform.analytics.read")
  adoption(
    @Query(new ZodValidationPipe(AdminAdoptionQuerySchema)) query: AdminAdoptionQuery,
  ): Promise<AdminAdoption> {
    return this.reports.adoption(query);
  }

  @Get("sites")
  @RequirePermissions("platform.sites.read")
  sites(
    @Query(new ZodValidationPipe(AdminListSitesQuerySchema)) query: AdminListSitesQuery,
  ): Promise<AdminSitesResponse> {
    return this.directory.sites(query);
  }

  @Get("owners")
  @RequirePermissions("platform.owners.read")
  owners(
    @Query(new ZodValidationPipe(AdminListOwnersQuerySchema)) query: AdminListOwnersQuery,
  ): Promise<AdminOwnersResponse> {
    return this.directory.owners(query);
  }

  @Get("audit")
  @RequirePermissions("platform.audit.read")
  audit(
    @Query(new ZodValidationPipe(AdminAuditQuerySchema)) query: AdminAuditQuery,
  ): Promise<AdminAuditResponse> {
    return this.directory.audit(query);
  }
}
