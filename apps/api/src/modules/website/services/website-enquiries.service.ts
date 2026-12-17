/**
 * SchoolOS v2 — Website Enquiries Service
 *
 * Implements:
 * 1. Public parent enquiry submission with trusted-proxy anti-abuse & honeypot.
 * 2. Administrative enquiry triage with anti-IDOR isolation.
 * 3. Atomic admissions conversion (Workflow A) linking existing eligible student and active enrollment.
 * 4. Tier 2 non-deletable entity rules (hard delete strictly forbidden).
 * 5. Tier 1 immutable audit ledger recording for all administrative mutations.
 */

import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import {
  WebsiteEnquiry,
  WebsiteEnquiryStatus,
  WebsiteSiteStatus,
} from "@schoolos/database";
import { WebsiteRepository } from "../repositories/website.repository.js";
import { WebsiteAuditService } from "./website-audit.service.js";
import { WebsiteRateLimiterService } from "./website-rate-limiter.service.js";
import {
  SubmitEnquiryDto,
  TriageEnquiryDto,
  LinkExistingAdmissionDto,
  WebsiteEnquiryStatusDto,
} from "../dto/enquiry.dto.js";

@Injectable()
export class WebsiteEnquiriesService {
  constructor(
    private readonly repo: WebsiteRepository,
    private readonly auditService: WebsiteAuditService,
    private readonly rateLimiter: WebsiteRateLimiterService
  ) {}

  /**
   * Submits a public parent enquiry from the school website.
   * Enforces published site validation, honeypot bot trap, sliding window rate limit,
   * and optional Turnstile verification.
   */
  async submitPublicEnquiry(
    dto: SubmitEnquiryDto,
    clientIp: string,
    userAgent?: string
  ): Promise<{ success: boolean; message: string }> {
    // 1. Validate site exists and is published (published-only guard)
    const site = await this.repo.findPublishedSiteById(dto.siteId);
    if (!site || site.status !== WebsiteSiteStatus.PUBLISHED) {
      throw new NotFoundException("Published website not found.");
    }

    // 2. Validate Anti-Abuse (Honeypot + Optional Turnstile)
    const antiAbuse = await this.rateLimiter.validateAntiAbuse(dto, clientIp);
    if (antiAbuse.isBot) {
      // Honeypot triggered: drop silently with HTTP 200/201 success (zero DB rows, zero audit logs)
      return {
        success: true,
        message: "Enquiry submitted successfully.",
      };
    }

    // 3. Enforce sliding window rate limit (5 enquiries per 15 min per IP)
    await this.rateLimiter.checkRateLimit(clientIp);

    // 4. Create enquiry record in tenant/school database
    await this.repo.createEnquiry(site.tenantId, site.schoolId, site.id, {
      enquiryType: dto.enquiryType,
      senderName: dto.senderName.trim(),
      senderEmail: dto.senderEmail.toLowerCase().trim(),
      senderPhone: dto.senderPhone?.trim(),
      childName: dto.childName?.trim(),
      childAge: dto.childAge,
      targetGrade: dto.targetGrade?.trim(),
      message: dto.message.trim(),
      ipAddress: clientIp,
      userAgent: userAgent,
    });

    return {
      success: true,
      message: "Enquiry submitted successfully.",
    };
  }

  /**
   * Retrieves enquiries for a site with pagination and optional status filter.
   * Scoped to authenticated tenant and school boundaries.
   */
  async listEnquiries(
    tenantId: string,
    schoolId: string,
    siteId: string,
    filter?: {
      status?: WebsiteEnquiryStatusDto;
      page?: number;
      limit?: number;
    }
  ): Promise<{ items: WebsiteEnquiry[]; total: number; page: number; limit: number }> {
    const site = await this.repo.findSiteById(tenantId, schoolId, siteId);
    if (!site) {
      throw new NotFoundException(`Website site with ID '${siteId}' not found.`);
    }

    const page = Math.max(1, filter?.page ?? 1);
    const limit = Math.min(100, Math.max(1, filter?.limit ?? 50));
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.repo.findEnquiriesBySite(tenantId, schoolId, siteId, {
        status: filter?.status as any,
        skip,
        take: limit,
      }),
      this.repo.countEnquiriesBySite(tenantId, schoolId, siteId, filter?.status as any),
    ]);

    return { items, total, page, limit };
  }

  /**
   * Retrieves a single enquiry by ID.
   * Enforces Anti-IDOR existence protection: returns 404 if not found in caller's school.
   */
  async getEnquiryById(
    tenantId: string,
    schoolId: string,
    enquiryId: string
  ): Promise<WebsiteEnquiry> {
    const enquiry = await this.repo.findEnquiryById(tenantId, schoolId, enquiryId);
    if (!enquiry) {
      throw new NotFoundException(`Website enquiry with ID '${enquiryId}' not found.`);
    }
    return enquiry;
  }

  /**
   * Updates enquiry triage status and appends admin notes.
   * Disallows setting status to CONVERTED directly (must use convert endpoint).
   */
  async triageEnquiry(
    tenantId: string,
    schoolId: string,
    enquiryId: string,
    dto: TriageEnquiryDto,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<WebsiteEnquiry> {
    const existing = await this.getEnquiryById(tenantId, schoolId, enquiryId);

    if (dto.status === WebsiteEnquiryStatusDto.CONVERTED) {
      throw new BadRequestException(
        "Enquiries cannot be converted directly through triage status update. Use the /convert/link-existing endpoint to link an existing student and active enrollment."
      );
    }

    return this.repo.transaction(async (txRepo) => {
      const updated = await txRepo.updateEnquiryStatus(
        tenantId,
        schoolId,
        enquiryId,
        dto.status as WebsiteEnquiryStatus,
        dto.adminNotes?.trim()
      );

      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId: existing.siteId,
          actorUserId: userId,
          action: "ENQUIRY_TRIAGED",
          resourceType: "ENQUIRY",
          resourceId: enquiryId,
          previousState: existing,
          newState: updated,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );

      return updated;
    });
  }

  /**
   * Converts an enquiry via Admissions Workflow A: linking an existing active student and enrollment.
   * Executes within an atomic interactive transaction:
   * 1. Acquires row-level exclusive lock on enquiry (SELECT ... FOR UPDATE).
   * 2. Asserts enquiry is not already converted.
   * 3. Validates student and enrollment exist in school and have ACTIVE status.
   * 4. Updates enquiry to CONVERTED with student and enrollment foreign keys.
   * 5. Writes Tier 1 audit log atomically within the same transaction.
   * 6. Complies strictly with CK_website_enquiries_conversion_pair and CK_website_enquiries_converted_status.
   */
  async convertEnquiryLinkExisting(
    tenantId: string,
    schoolId: string,
    enquiryId: string,
    dto: LinkExistingAdmissionDto,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<WebsiteEnquiry> {
    const existing = await this.getEnquiryById(tenantId, schoolId, enquiryId);

    return this.repo.transaction(async (txRepo) => {
      // 1. Concurrency safety: acquire row-level lock on enquiry
      await txRepo.lockEnquiryForUpdate(tenantId, schoolId, enquiryId);

      // 2. Assert not already converted
      if (
        existing.status === WebsiteEnquiryStatus.CONVERTED ||
        existing.convertedStudentId !== null ||
        existing.convertedEnrollmentId !== null
      ) {
        throw new ConflictException("Enquiry has already been converted.");
      }

      // 3. Validate student and active enrollment exist in school
      const enrollmentPair = await txRepo.findStudentWithActiveEnrollment(
        tenantId,
        schoolId,
        dto.studentId,
        dto.enrollmentId
      );

      if (!enrollmentPair) {
        throw new BadRequestException(
          `Eligible student with ID '${dto.studentId}' and active enrollment with ID '${dto.enrollmentId}' was not found in this school.`
        );
      }

      // 4. Update enquiry atomically
      const converted = await txRepo.convertEnquiry(
        tenantId,
        schoolId,
        enquiryId,
        dto.studentId,
        dto.enrollmentId,
        dto.adminNotes?.trim()
      );

      // 5. Authoritative conversion audit log
      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId: existing.siteId,
          actorUserId: userId,
          action: "ENQUIRY_CONVERTED_EXISTING",
          resourceType: "ENQUIRY",
          resourceId: enquiryId,
          previousState: existing,
          newState: converted,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );

      return converted;
    });
  }

  /**
   * Enforces Tier 2 non-deletable entity policy: hard deletion is strictly forbidden.
   */
  async deleteEnquiry(): Promise<void> {
    throw new ForbiddenException(
      "Website enquiries cannot be hard deleted. Archive the enquiry instead."
    );
  }
}
