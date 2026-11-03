import { Controller, Get, Param } from "@nestjs/common";
import { SlugSchema, type PublicSite } from "@chlat/contracts";

import { Public } from "../../common/decorators/public.decorator.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { priceSummary, readPricingConfig } from "../pricing/fee-calculator.js";

/**
 * Public site information (ADR-014 §4), under `/api/v1/public`.
 *
 * | Route | Who | Contract |
 * |---|---|---|
 * | `GET /public/sites/{siteCode}` | anyone | `getPublicSiteRoute` |
 *
 * The poster QR at the entrance and the wall QR at the exit open pages that
 * show the site's name and price. Nothing else about the site is public. The
 * test-bank route of the same contract file arrives on Day 12.
 */
@Controller("public")
@Public()
export class PublicController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("sites/:siteCode")
  async site(@Param("siteCode") rawCode: string): Promise<PublicSite> {
    const code = SlugSchema.safeParse(rawCode);
    if (!code.success) {
      throw new ApiException("PARK_SITE_NOT_FOUND");
    }

    const site = await this.prisma.parkingSite.findUnique({
      where: { code: code.data },
      select: {
        code: true,
        name: true,
        currency: true,
        status: true,
        pricingPolicies: {
          where: { isActive: true, effectiveFrom: { lte: new Date() } },
          orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }],
          take: 1,
          select: { configurationJson: true },
        },
      },
    });
    if (!site) {
      throw new ApiException("PARK_SITE_NOT_FOUND");
    }

    const policy = site.pricingPolicies[0];
    return {
      code: site.code,
      name: site.name,
      currency: site.currency,
      priceSummary: policy
        ? priceSummary(readPricingConfig(policy.configurationJson))
        : "Price not set",
      status: site.status,
    };
  }
}
