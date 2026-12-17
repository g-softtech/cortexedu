/**
 * SchoolOS v2 — Website Builder Audit Service
 *
 * Implements Tier 1 immutable append-only ledgering for all website mutations
 * in compliance with table-permission-tiers.json and schema.prisma.
 *
 * All audit records are written atomically alongside business mutations.
 * In accordance with Tier 1 specifications, audit records are strictly append-only:
 * no update or delete paths are provided.
 */

import { Injectable, Optional } from "@nestjs/common";
import { db } from "@schoolos/database";

export interface LogWebsiteAuditParams {
  tenantId: string;
  schoolId: string;
  siteId: string;
  actorUserId?: string;
  action: string;
  resourceType: "SITE" | "PAGE" | "SECTION" | "NAVIGATION" | "MEDIA" | "ENQUIRY";
  resourceId: string;
  previousState?: any;
  newState?: any;
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class WebsiteAuditService {
  constructor(@Optional() private readonly prisma: any = db) {}

  /**
   * Appends an immutable audit log entry.
   * Committed atomically within the caller's transaction if `tx` is provided.
   * Throws on failure to ensure unlogged mutations are rolled back.
   */
  async log(params: LogWebsiteAuditParams, tx?: any): Promise<void> {
    const client = tx || this.prisma;

    // Include client metadata in newState if provided
    let finalNewState = params.newState;
    if (params.ipAddress || params.userAgent) {
      if (finalNewState && typeof finalNewState === "object") {
        finalNewState = {
          ...finalNewState,
          _meta: {
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
          },
        };
      }
    }

    await client.websiteAuditLog.create({
      data: {
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        siteId: params.siteId,
        actorUserId: params.actorUserId || null,
        action: params.action,
        resourceType: params.resourceType,
        resourceId: params.resourceId,
        previousState: params.previousState
          ? JSON.parse(JSON.stringify(params.previousState))
          : undefined,
        newState: finalNewState
          ? JSON.parse(JSON.stringify(finalNewState))
          : undefined,
      },
    });
  }
}
