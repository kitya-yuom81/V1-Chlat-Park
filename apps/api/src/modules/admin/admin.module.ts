import { Module } from "@nestjs/common";

import { AdminController } from "./admin.controller.js";
import { AdminDirectoryService } from "./admin-directory.service.js";
import { AdminReportsService } from "./admin-reports.service.js";

/** The admin console's read endpoints: revenue, adoption, sites, owners, audit. */
@Module({
  controllers: [AdminController],
  providers: [AdminReportsService, AdminDirectoryService],
})
export class AdminModule {}
