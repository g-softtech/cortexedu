import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { Response } from "express";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import {
  getVerifiedActiveDbUser,
  verifyDatabasePlatformRole,
} from "../../common/auth/platform-admin-auth.helper.js";
import { PlatformFeeAllocationSubledgerService } from "../services/platform-fee-allocation-subledger.service.js";
import { PlatformFeeFallbackEngineService } from "../services/platform-fee-fallback-engine.service.js";
import { GeneralLedgerService } from "../services/general-ledger.service.js";
import { PlatformFeeSuspenseService } from "../services/platform-fee-suspense.service.js";
import { PlatformFeeDisputeService } from "../services/platform-fee-dispute.service.js";
import { ManualRemittanceService } from "../services/manual-remittance.service.js";
import { PlatformFeeSweeperService } from "../services/platform-fee-sweeper.service.js";
import { PlatformFeePortalService } from "../services/platform-fee-portal.service.js";
import { PlatformFeeDocumentService } from "../services/platform-fee-document.service.js";
import { db, FinAllocationChannel, PlatformRole } from "@schoolos/database";
import {
  AllocateRecoveryDto,
  BatchAllocateRecoveryDto,
  CompensateAllocationDto,
  EvaluateFallbackEligibilityDto,
  PrepareFallbackAttemptDto,
  ResolveFallbackAttemptOutcomeDto,
  QueryPlatformOverviewDto,
  QueryPlatformSchoolsDirectoryDto,
  QuerySchoolAssessmentsDto,
  QuerySchoolStatementReportDto,
  QuerySchoolStatementPdfDto,
  QueryAllocationReceiptPdfDto,
  QueryGraceStatusDto,
} from "../dto/platform-fee-allocation.dto.js";
import {
  QuerySuspenseDto,
  ResolveSuspenseRefundDto,
  ResolveSuspenseReallocateDto,
  ResolveSuspenseCreditDto,
  OpenDisputeDto,
  ResolveDisputeDto,
  QueryDisputesDto,
  SubmitManualRemittanceClaimDto,
  VerifyManualRemittanceClaimDto,
  RejectManualRemittanceClaimDto,
  QueryManualRemittancesDto,
  RunSweeperDto,
  QueryReconciliationExceptionsDto,
} from "../dto/platform-fee-reconciliation.dto.js";

@Controller("api/v1/finance/platform-billing")
export class PlatformFeeAllocationController {
  constructor(
    private readonly subledgerService: PlatformFeeAllocationSubledgerService,
    private readonly fallbackEngineService: PlatformFeeFallbackEngineService,
    private readonly glService: GeneralLedgerService,
    private readonly suspenseService: PlatformFeeSuspenseService,
    private readonly disputeService: PlatformFeeDisputeService,
    private readonly manualRemittanceService: ManualRemittanceService,
    private readonly sweeperService: PlatformFeeSweeperService,
    private readonly portalService: PlatformFeePortalService,
    private readonly documentService: PlatformFeeDocumentService
  ) {}

  /**
   * Strict server-derived financial access authorization backed by PostgreSQL user & school state.
   * Rejects missing/blank schoolId, non-existent schools, and stale JWT claims after deactivation, suspension, or demotion.
   */
  private async authorizeFinanceAccess(user: any, targetSchoolId?: string) {
    if (!user) throw new ForbiddenException("Authentication required");
    const userId = user.id || user.sub;
    if (!userId) throw new ForbiddenException("Invalid authenticated user context.");

    const dbUser = await getVerifiedActiveDbUser(userId);

    const normalizedSchoolId = (targetSchoolId || "").trim();
    if (!normalizedSchoolId) {
      throw new BadRequestException("Target schoolId query parameter is required.");
    }

    const school = await db.school.findUnique({
      where: { id: normalizedSchoolId },
      select: { id: true, tenantId: true },
    });
    if (!school) {
      throw new NotFoundException("School not found.");
    }

    if (
      dbUser.platformRole === PlatformRole.SUPER_ADMIN ||
      dbUser.platformRole === PlatformRole.PLATFORM_OPERATOR
    ) {
      return {
        tenantId: school.tenantId,
        schoolId: school.id,
        userId: dbUser.id,
        role: dbUser.platformRole,
        isPlatformAdmin: true,
      };
    }

    const auth = await this.glService.authorizeFinanceAccess(dbUser.id, school.id);
    return {
      ...auth,
      isPlatformAdmin: false,
    };
  }

  private async assertPlatformAdmin(user: any, message: string) {
    const userId = user?.id || user?.sub;
    return verifyDatabasePlatformRole(
      userId,
      [PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_OPERATOR],
      message
    );
  }

  @Get("liability")
  @UseGuards(JwtAuthGuard)
  async getSchoolLiability(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("academicTermId") academicTermId?: string
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    return this.subledgerService.getAuthoritativeSchoolLiability(auth.schoolId, academicTermId);
  }

  @Get("assessments/:id/allocations")
  @UseGuards(JwtAuthGuard)
  async getAssessmentAllocations(
    @Req() req: any,
    @Param("id") assessmentId: string,
    @Query("schoolId") schoolId: string
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    return this.subledgerService.getAssessmentAllocations(auth.schoolId, assessmentId);
  }

  @Get("allocations")
  @UseGuards(JwtAuthGuard)
  async getSchoolAllocations(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
    @Query("channel") channel?: any,
    @Query("status") status?: any
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    return this.subledgerService.getSchoolAllocations(auth.schoolId, {
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
      channel,
      status,
    });
  }

  @Post("allocations/allocate")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async allocateRecovery(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: AllocateRecoveryDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);

    // Strict channel authorization: School users cannot fabricate automated gateway or fallback split recoveries
    if (!auth.isPlatformAdmin) {
      if (
        dto.channel === FinAllocationChannel.GATEWAY_SPLIT ||
        dto.channel === FinAllocationChannel.SAVED_CARD_FALLBACK ||
        dto.channel === FinAllocationChannel.DIRECT_CHECKOUT_DVA
      ) {
        throw new ForbiddenException(
          `Unauthorized allocation channel '${dto.channel}'. Automated gateway, checkout, and fallback allocations require verified system webhooks or Platform Operator credentials.`
        );
      }
      if (dto.channel === FinAllocationChannel.MANUAL_REMITTANCE) {
        if (!dto.providerReference || dto.providerReference.trim().length === 0) {
          throw new BadRequestException(
            "Manual remittance allocation requires an authentic bank transaction/teller reference (providerReference)."
          );
        }
      }

      // School users cannot manufacture or authorize their own second-collection claims
      if (dto.isDistinctSecondCollection) {
        throw new ForbiddenException(
          "School users cannot manufacture evidence or authorize their own second-collection claims. Independent Platform Operator authorization is strictly required."
        );
      }
    }

    return this.subledgerService.allocateRecovery(auth.userId, auth.schoolId, dto);
  }

  @Post("allocations/batch-allocate")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async batchAllocateRecovery(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: BatchAllocateRecoveryDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);

    if (!auth.isPlatformAdmin) {
      if (
        dto.channel === FinAllocationChannel.GATEWAY_SPLIT ||
        dto.channel === FinAllocationChannel.SAVED_CARD_FALLBACK ||
        dto.channel === FinAllocationChannel.DIRECT_CHECKOUT_DVA
      ) {
        throw new ForbiddenException(
          `Unauthorized allocation channel '${dto.channel}'. Batch gateway splits require verified system webhooks or Platform Operator credentials.`
        );
      }

      if (dto.isDistinctSecondCollection) {
        throw new ForbiddenException(
          "School users cannot manufacture evidence or authorize their own second-collection claims. Independent Platform Operator authorization is strictly required."
        );
      }
    }

    return this.subledgerService.batchAllocateRecovery(auth.userId, auth.schoolId, dto);
  }

  @Post("allocations/:id/compensate")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async compensateAllocation(
    @Req() req: any,
    @Param("id") allocationId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: CompensateAllocationDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    if (!dto.reason || dto.reason.trim().length === 0) {
      throw new BadRequestException("A valid reason is required for compensating entries.");
    }
    return this.subledgerService.recordCompensatingEntry(auth.userId, auth.schoolId, allocationId, dto);
  }

  @Post("allocations/:id/confirm-settlement")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async confirmSettlement(
    @Req() req: any,
    @Param("id") allocationId: string,
    @Query("schoolId") schoolId: string,
    @Body("providerSettlementRef") providerSettlementRef?: string
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);

    // Settlement confirmation is strictly a Platform Operator or Super Admin privilege
    if (!auth.isPlatformAdmin) {
      throw new ForbiddenException(
        "Settlement confirmation requires Platform Operator or Super Admin privilege. School administrators cannot confirm their own settlements."
      );
    }

    if (!providerSettlementRef || providerSettlementRef.trim().length === 0) {
      throw new BadRequestException("providerSettlementRef is required to confirm settlement.");
    }

    return this.subledgerService.confirmSettlement(auth.schoolId, allocationId, providerSettlementRef);
  }

  @Get("fallback/eligibility")
  @UseGuards(JwtAuthGuard)
  async evaluateFallbackEligibility(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("academicTermId") academicTermId?: string,
    @Query("paymentMethodId") paymentMethodId?: string
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    return this.fallbackEngineService.evaluateSchoolFallbackEligibility({
      schoolId: auth.schoolId,
      academicTermId,
      paymentMethodId,
    });
  }

  @Post("fallback/prepare-attempt")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async prepareFallbackAttempt(
    @Req() req: any,
    @Body() dto: PrepareFallbackAttemptDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, dto.schoolId);
    return this.fallbackEngineService.prepareFallbackAttempt(auth.userId, { ...dto, schoolId: auth.schoolId });
  }

  @Post("fallback/resolve-attempt")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async resolveFallbackAttempt(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: ResolveFallbackAttemptOutcomeDto
  ) {
    // CRITICAL INVARIANT: Simulation is strictly disabled in production
    if (process.env.NODE_ENV !== "test") {
      throw new ForbiddenException(
        "Simulation endpoint is strictly disabled in production. Fallback attempts remain non-executing (DISPATCH_PREPARED) in Phase 2E.7."
      );
    }

    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    if (!auth.isPlatformAdmin) {
      throw new ForbiddenException(
        "Simulated attempt resolution in test environments requires Platform Operator or Super Admin role."
      );
    }

    return this.fallbackEngineService.resolveFallbackAttemptOutcome(auth.userId, auth.schoolId, dto);
  }

  // =========================================================================
  // FINANCE PHASE 2E.8: OVER-RECOVERY SUSPENSE ENDPOINTS
  // =========================================================================

  @Get("suspense")
  @UseGuards(JwtAuthGuard)
  async getSchoolSuspense(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query() query: QuerySuspenseDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    return this.suspenseService.getSchoolSuspenseEntries(auth.schoolId, query);
  }

  @Get("suspense/summary")
  @UseGuards(JwtAuthGuard)
  async getSchoolSuspenseSummary(
    @Req() req: any,
    @Query("schoolId") schoolId: string
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    return this.suspenseService.getSchoolSuspenseSummary(auth.schoolId);
  }

  @Post("suspense/:id/refund")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async resolveSuspenseRefund(
    @Req() req: any,
    @Param("id") suspenseId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: ResolveSuspenseRefundDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    if (!auth.isPlatformAdmin) {
      throw new ForbiddenException("Suspense refund resolution requires Platform Operator or Super Admin role.");
    }
    return this.suspenseService.resolveSuspenseRefund(auth.userId, auth.schoolId, suspenseId, dto);
  }

  @Post("suspense/:id/reallocate")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async resolveSuspenseReallocate(
    @Req() req: any,
    @Param("id") suspenseId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: ResolveSuspenseReallocateDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    if (!auth.isPlatformAdmin) {
      throw new ForbiddenException("Suspense reallocation requires Platform Operator or Super Admin role.");
    }
    return this.suspenseService.resolveSuspenseReallocate(auth.userId, auth.schoolId, suspenseId, dto);
  }

  @Post("suspense/:id/credit")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async resolveSuspenseCredit(
    @Req() req: any,
    @Param("id") suspenseId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: ResolveSuspenseCreditDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    if (!auth.isPlatformAdmin) {
      throw new ForbiddenException("Suspense credit adjustment requires Platform Operator or Super Admin role.");
    }
    return this.suspenseService.resolveSuspenseCredit(auth.userId, auth.schoolId, suspenseId, dto);
  }

  // =========================================================================
  // FINANCE PHASE 2E.8: DISPUTE & REVERSAL RECONCILIATION ENDPOINTS
  // =========================================================================

  @Get("disputes")
  @UseGuards(JwtAuthGuard)
  async getDisputes(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query() query: QueryDisputesDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    return this.disputeService.getDisputes(auth.schoolId, query);
  }

  @Post("disputes/open")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async openDispute(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: OpenDisputeDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    return this.disputeService.openDispute(auth.userId, auth.schoolId, dto);
  }

  @Post("disputes/:id/resolve")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async resolveDispute(
    @Req() req: any,
    @Param("id") disputeId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: ResolveDisputeDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    if (!auth.isPlatformAdmin) {
      throw new ForbiddenException("Dispute resolution requires Platform Operator or Super Admin role.");
    }
    return this.disputeService.resolveDispute(auth.userId, auth.schoolId, disputeId, dto);
  }

  // =========================================================================
  // FINANCE PHASE 2E.8: MANUAL REMITTANCE CLAIM ENDPOINTS
  // =========================================================================

  @Post("manual-remittance/submit")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async submitManualRemittanceClaim(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: SubmitManualRemittanceClaimDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    return this.manualRemittanceService.submitClaim(auth.userId, auth.schoolId, dto);
  }

  @Get("manual-remittance")
  @UseGuards(JwtAuthGuard)
  async getManualRemittances(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query() query: QueryManualRemittancesDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    return this.manualRemittanceService.getClaims(auth.schoolId, query);
  }

  @Post("manual-remittance/:id/verify")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async verifyAndAllocateManualRemittance(
    @Req() req: any,
    @Param("id") claimId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: VerifyManualRemittanceClaimDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    if (!auth.isPlatformAdmin) {
      throw new ForbiddenException("Manual remittance verification requires Platform Operator or Super Admin role.");
    }
    return this.manualRemittanceService.verifyAndAllocateClaim(auth.userId, auth.schoolId, claimId, dto);
  }

  @Post("manual-remittance/:id/reject")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async rejectManualRemittance(
    @Req() req: any,
    @Param("id") claimId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: RejectManualRemittanceClaimDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    if (!auth.isPlatformAdmin) {
      throw new ForbiddenException("Manual remittance rejection requires Platform Operator or Super Admin role.");
    }
    return this.manualRemittanceService.rejectClaim(auth.userId, auth.schoolId, claimId, dto);
  }

  // =========================================================================
  // FINANCE PHASE 2E.8: SWEEPER & RECONCILIATION QUEUE ENDPOINTS
  // =========================================================================

  @Post("sweeper/run")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async runSweeper(
    @Req() req: any,
    @Body() dto?: RunSweeperDto
  ) {
    const dbUser = await this.assertPlatformAdmin(
      req.user,
      "Triggering automated reconciliation sweeper requires Platform Operator or Super Admin role."
    );
    return this.sweeperService.runSweeper(dbUser.id, dto);
  }

  @Get("reconciliation/exceptions")
  @UseGuards(JwtAuthGuard)
  async getReconciliationExceptions(
    @Req() req: any,
    @Query("schoolId") schoolId?: string,
    @Query() query?: QueryReconciliationExceptionsDto
  ) {
    if (schoolId !== undefined) {
      const auth = await this.authorizeFinanceAccess(req.user, schoolId);
      return this.sweeperService.getExceptions(auth.schoolId, query);
    }
    await this.assertPlatformAdmin(
      req.user,
      "Global exception queries require Platform Operator credentials."
    );
    return this.sweeperService.getExceptions(undefined, query);
  }

  @Get("reconciliation/summary")
  @UseGuards(JwtAuthGuard)
  async getOperationalReconciliationSummary(
    @Req() req: any,
    @Query("schoolId") schoolId?: string
  ) {
    if (schoolId !== undefined) {
      const auth = await this.authorizeFinanceAccess(req.user, schoolId);
      return this.sweeperService.getOperationalReconciliationSummary(auth.schoolId);
    }
    await this.assertPlatformAdmin(
      req.user,
      "Global reconciliation summary requires Platform Operator credentials."
    );
    return this.sweeperService.getOperationalReconciliationSummary(undefined);
  }

  @Post("reconciliation/exceptions/:id/resolve")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async resolveReconciliationException(
    @Req() req: any,
    @Param("id") exceptionId: string,
    @Body() body: { actionTaken: string }
  ) {
    const dbUser = await this.assertPlatformAdmin(
      req.user,
      "Resolving reconciliation exceptions requires Platform Operator credentials."
    );
    if (!body.actionTaken || body.actionTaken.trim().length === 0) {
      throw new BadRequestException("actionTaken note is required to resolve exception.");
    }
    return this.sweeperService.resolveException(dbUser.id, exceptionId, body.actionTaken);
  }

  // =========================================================================
  // FINANCE PHASE 2E.9: DUAL FINANCIAL PORTALS ENDPOINTS
  // =========================================================================

  /**
   * Platform-Wide Financial Overview Aggregate
   * Strictly restricted to PLATFORM_OPERATOR and SUPER_ADMIN.
   * School users blocked with 403 Forbidden.
   */
  @Get("platform/overview")
  @UseGuards(JwtAuthGuard)
  async getPlatformOverview(
    @Req() req: any,
    @Query() query: QueryPlatformOverviewDto
  ) {
    await this.assertPlatformAdmin(
      req.user,
      "Access denied: Platform-wide overview is restricted to Platform Operators."
    );
    return this.portalService.getPlatformWideOverview(query.academicTermId, query.academicYearId);
  }

  /**
   * Platform School Financial Directory
   * Multi-school search, filtering, payment-method status, and liability metrics.
   * Strictly restricted to PLATFORM_OPERATOR and SUPER_ADMIN.
   */
  @Get("platform/schools")
  @UseGuards(JwtAuthGuard)
  async getPlatformSchoolsDirectory(
    @Req() req: any,
    @Query() query: QueryPlatformSchoolsDirectoryDto
  ) {
    await this.assertPlatformAdmin(
      req.user,
      "Access denied: Multi-school directory is restricted to Platform Operators."
    );
    return this.portalService.getPlatformSchoolsDirectory(query);
  }

  /**
   * Dedicated PII-free Platform-Wide Queues (Allocations, Suspense, Disputes, Manual Remittances)
   * Restricted to active, unsuspended PLATFORM_OPERATOR and SUPER_ADMIN in database.
   */
  @Get("platform/allocations")
  @UseGuards(JwtAuthGuard)
  async getPlatformWideAllocations(
    @Req() req: any,
    @Query("schoolId") schoolId?: string,
    @Query("channel") channel?: any,
    @Query("status") status?: any,
    @Query("academicTermId") academicTermId?: string,
    @Query("academicYearId") academicYearId?: string,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string
  ) {
    await this.assertPlatformAdmin(
      req.user,
      "Access denied: Platform-wide recovery queue is restricted to Platform Operators."
    );
    return this.portalService.getPlatformWideAllocations({
      schoolId,
      channel,
      status,
      academicTermId,
      academicYearId,
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
    } as any);
  }

  @Get("platform/suspense")
  @UseGuards(JwtAuthGuard)
  async getPlatformWideSuspense(
    @Req() req: any,
    @Query("schoolId") schoolId?: string,
    @Query() query?: QuerySuspenseDto
  ) {
    await this.assertPlatformAdmin(
      req.user,
      "Access denied: Platform-wide suspense queue is restricted to Platform Operators."
    );
    return this.portalService.getPlatformWideSuspenseEntries({
      schoolId,
      status: query?.status,
      reason: query?.reason,
      academicTermId: query?.academicTermId,
      academicYearId: (query as any)?.academicYearId,
      limit: query?.limit ? parseInt(query.limit, 10) : undefined,
      offset: query?.offset ? parseInt(query.offset, 10) : undefined,
    });
  }

  @Get("platform/suspense/summary")
  @UseGuards(JwtAuthGuard)
  async getPlatformWideSuspenseSummary(
    @Req() req: any,
    @Query("schoolId") schoolId?: string
  ) {
    await this.assertPlatformAdmin(
      req.user,
      "Access denied: Platform-wide suspense summary is restricted to Platform Operators."
    );
    return this.portalService.getPlatformWideSuspenseSummary(schoolId);
  }

  @Get("platform/disputes")
  @UseGuards(JwtAuthGuard)
  async getPlatformWideDisputes(
    @Req() req: any,
    @Query("schoolId") schoolId?: string,
    @Query() query?: QueryDisputesDto
  ) {
    await this.assertPlatformAdmin(
      req.user,
      "Access denied: Platform-wide disputes queue is restricted to Platform Operators."
    );
    return this.portalService.getPlatformWideDisputes({
      schoolId,
      status: query?.status,
      disputeType: query?.disputeType,
      academicTermId: (query as any)?.academicTermId,
      academicYearId: (query as any)?.academicYearId,
      limit: query?.limit ? parseInt(query.limit, 10) : undefined,
      offset: query?.offset ? parseInt(query.offset, 10) : undefined,
    });
  }

  @Get("platform/manual-remittance")
  @UseGuards(JwtAuthGuard)
  async getPlatformWideManualRemittances(
    @Req() req: any,
    @Query("schoolId") schoolId?: string,
    @Query() query?: QueryManualRemittancesDto
  ) {
    await this.assertPlatformAdmin(
      req.user,
      "Access denied: Platform-wide remittance claims queue is restricted to Platform Operators."
    );
    return this.portalService.getPlatformWideManualRemittances({
      schoolId,
      status: query?.status,
      academicTermId: (query as any)?.academicTermId,
      academicYearId: (query as any)?.academicYearId,
      limit: query?.limit ? parseInt(query.limit, 10) : undefined,
      offset: query?.offset ? parseInt(query.offset, 10) : undefined,
    });
  }

  /**
   * Child-Level Assessment Breakdown with Itemized Recovery Ledger
   * Authorized for School Owner (own school) and Platform Operator (any school).
   */
  @Get("assessments")
  @UseGuards(JwtAuthGuard)
  async getSchoolAssessments(
    @Req() req: any,
    @Query() query: QuerySchoolAssessmentsDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, query.schoolId);
    return this.portalService.getSchoolAssessmentsList(auth.schoolId, query);
  }

  /**
   * School Payment Methods & Mandates Transparency
   * Returns masked card details, ownership category, mandate status, and recovery attempt logs.
   * Authorized for School Owner (own school) and Platform Operator (any school).
   */
  @Get("school-payment-methods")
  @UseGuards(JwtAuthGuard)
  async getSchoolPaymentMethods(
    @Req() req: any,
    @Query("schoolId") schoolId: string
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, schoolId);
    return this.portalService.getSchoolPaymentMethodsOverview(auth.schoolId);
  }

  /**
   * Reconciled School Financial Statement
   * Itemized allocations, suspense, disputes, manual remittances with zero-variance check.
   * Authorized for School Owner (own school) and Platform Operator (any school).
   */
  @Get("reports/statement")
  @UseGuards(JwtAuthGuard)
  async getSchoolFinancialStatement(
    @Req() req: any,
    @Query() query: QuerySchoolStatementReportDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, query.schoolId);
    return this.portalService.generateSchoolFinancialStatement(auth.schoolId, query.academicTermId);
  }

  /**
   * Platform-Wide Financial Report
   * Strictly restricted to PLATFORM_OPERATOR and SUPER_ADMIN.
   */
  @Get("reports/platform")
  @UseGuards(JwtAuthGuard)
  async getPlatformFinancialReport(
    @Req() req: any,
    @Query("academicTermId") academicTermId?: string
  ) {
    await this.assertPlatformAdmin(
      req.user,
      "Access denied: Platform-wide report is restricted to Platform Operators."
    );
    return this.portalService.getPlatformWideOverview(academicTermId);
  }

  // =========================================================================
  // FINANCE PHASE 2E.10: OFFICIAL DOCUMENTS & CONTROLLED RESTRICTIONS ENGINE
  // =========================================================================

  /**
   * Official Platform-Fee Financial Statement PDF
   * Sourced directly from authoritative server-side dual-reconciled ledger.
   * Authorized for School Owner (own school) and Platform Operator (any school).
   * Cross-school requests strictly rejected with 403 Forbidden.
   */
  @Get("reports/statement/pdf")
  @UseGuards(JwtAuthGuard)
  async getSchoolFinancialStatementPdf(
    @Req() req: any,
    @Res() res: Response,
    @Query() query: QuerySchoolStatementPdfDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, query.schoolId);
    const result = await this.documentService.generatePlatformFeeStatementPdf(
      auth.schoolId,
      query.academicTermId
    );

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
    res.setHeader("X-Document-Checksum-Sha256", result.checksumSha256);
    res.setHeader("X-Document-Reference", result.documentRef);
    res.end(result.buffer);
  }

  /**
   * Official Platform-Fee Payment Receipt PDF
   * Authoritative transaction details, channel, settlement status, and cryptographic seal.
   * Authorized for School Owner (own school) and Platform Operator (any school).
   */
  @Get("allocations/:id/receipt/pdf")
  @UseGuards(JwtAuthGuard)
  async getAllocationReceiptPdf(
    @Req() req: any,
    @Res() res: Response,
    @Param("id") allocationId: string,
    @Query() query: QueryAllocationReceiptPdfDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, query.schoolId);
    const result = await this.documentService.generatePlatformFeeReceiptPdf(
      auth.schoolId,
      allocationId
    );

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
    res.setHeader("X-Document-Checksum-Sha256", result.checksumSha256);
    res.setHeader("X-Document-Reference", result.documentRef);
    res.end(result.buffer);
  }

  /**
   * Platform-Wide Financial Reconciliation Audit PDF
   * Consolidated multi-school audit report.
   * Strictly restricted to PLATFORM_OPERATOR and SUPER_ADMIN.
   */
  @Get("reports/platform/pdf")
  @UseGuards(JwtAuthGuard)
  async getPlatformFinancialReportPdf(
    @Req() req: any,
    @Res() res: Response,
    @Query("academicTermId") academicTermId?: string
  ) {
    await this.assertPlatformAdmin(
      req.user,
      "Access denied: Platform-wide audit report PDF is restricted to Platform Operators."
    );
    const result = await this.documentService.generatePlatformReconciliationReportPdf(
      academicTermId
    );

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
    res.setHeader("X-Document-Checksum-Sha256", result.checksumSha256);
    res.setHeader("X-Document-Reference", result.documentRef);
    res.end(result.buffer);
  }

  /**
   * 14-Day Grace Monitor & Controlled Restrictions Status
   * Evaluates grace period timeline and returns allowed operations ensuring
   * attendance and child safety are strictly preserved.
   */
  @Get("compliance/grace-status")
  @UseGuards(JwtAuthGuard)
  async getGraceAndRestrictionStatus(
    @Req() req: any,
    @Query() query: QueryGraceStatusDto
  ) {
    const auth = await this.authorizeFinanceAccess(req.user, query.schoolId);
    return this.documentService.evaluateGraceAndRestrictionStatus(auth.schoolId);
  }
}
