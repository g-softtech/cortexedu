import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { PlatformFeeAllocationSubledgerService } from "../services/platform-fee-allocation-subledger.service.js";
import { PlatformFeeFallbackEngineService } from "../services/platform-fee-fallback-engine.service.js";
import { GeneralLedgerService } from "../services/general-ledger.service.js";
import { FinAllocationChannel } from "@schoolos/database";
import {
  AllocateRecoveryDto,
  BatchAllocateRecoveryDto,
  CompensateAllocationDto,
  EvaluateFallbackEligibilityDto,
  PrepareFallbackAttemptDto,
  ResolveFallbackAttemptOutcomeDto,
} from "../dto/platform-fee-allocation.dto.js";

@Controller("api/v1/finance/platform-billing")
export class PlatformFeeAllocationController {
  constructor(
    private readonly subledgerService: PlatformFeeAllocationSubledgerService,
    private readonly fallbackEngineService: PlatformFeeFallbackEngineService,
    private readonly glService: GeneralLedgerService
  ) {}

  /**
   * Strict server-derived financial access authorization via GeneralLedgerService.
   * Guarantees anti-IDOR boundary: user cannot access or manipulate a school they are not authorized for.
   */
  private async authorizeFinanceAccess(user: any, targetSchoolId?: string) {
    if (!user) throw new ForbiddenException("Authentication required");
    const userId = user.id || user.sub;
    if (!userId) throw new ForbiddenException("Invalid authenticated user context.");

    if (user.platformRole === "SUPER_ADMIN" || user.platformRole === "PLATFORM_OPERATOR") {
      return {
        tenantId: user.tenantId || "",
        schoolId: targetSchoolId || "",
        userId,
        role: user.platformRole,
        isPlatformAdmin: true,
      };
    }

    if (!targetSchoolId) {
      throw new BadRequestException("Target schoolId query parameter is required.");
    }

    const auth = await this.glService.authorizeFinanceAccess(userId, targetSchoolId);
    return {
      ...auth,
      isPlatformAdmin: false,
    };
  }

  @Get("liability")
  @UseGuards(JwtAuthGuard)
  async getSchoolLiability(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("academicTermId") academicTermId?: string
  ) {
    await this.authorizeFinanceAccess(req.user, schoolId);
    return this.subledgerService.getAuthoritativeSchoolLiability(schoolId, academicTermId);
  }

  @Get("assessments/:id/allocations")
  @UseGuards(JwtAuthGuard)
  async getAssessmentAllocations(
    @Req() req: any,
    @Param("id") assessmentId: string,
    @Query("schoolId") schoolId: string
  ) {
    await this.authorizeFinanceAccess(req.user, schoolId);
    return this.subledgerService.getAssessmentAllocations(schoolId, assessmentId);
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
    await this.authorizeFinanceAccess(req.user, schoolId);
    return this.subledgerService.getSchoolAllocations(schoolId, {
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
    }

    return this.subledgerService.allocateRecovery(req.user.id || req.user.sub, schoolId, dto);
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
    }

    return this.subledgerService.batchAllocateRecovery(req.user.id || req.user.sub, schoolId, dto);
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
    await this.authorizeFinanceAccess(req.user, schoolId);
    if (!dto.reason || dto.reason.trim().length === 0) {
      throw new BadRequestException("A valid reason is required for compensating entries.");
    }
    return this.subledgerService.recordCompensatingEntry(req.user.id || req.user.sub, schoolId, allocationId, dto);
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

    return this.subledgerService.confirmSettlement(schoolId, allocationId, providerSettlementRef);
  }

  @Get("fallback/eligibility")
  @UseGuards(JwtAuthGuard)
  async evaluateFallbackEligibility(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("academicTermId") academicTermId?: string,
    @Query("paymentMethodId") paymentMethodId?: string
  ) {
    await this.authorizeFinanceAccess(req.user, schoolId);
    return this.fallbackEngineService.evaluateSchoolFallbackEligibility({
      schoolId,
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
    await this.authorizeFinanceAccess(req.user, dto.schoolId);
    return this.fallbackEngineService.prepareFallbackAttempt(req.user.id || req.user.sub, dto);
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

    return this.fallbackEngineService.resolveFallbackAttemptOutcome(req.user.id || req.user.sub, schoolId, dto);
  }
}
