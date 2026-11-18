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
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { PlatformFeeAllocationSubledgerService } from "../services/platform-fee-allocation-subledger.service.js";
import { PlatformFeeFallbackEngineService } from "../services/platform-fee-fallback-engine.service.js";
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
    private readonly fallbackEngineService: PlatformFeeFallbackEngineService
  ) {}

  private authorizeFinanceAccess(user: any, targetSchoolId?: string) {
    if (!user) throw new ForbiddenException("Authentication required");
    if (user.platformRole === "SUPER_ADMIN" || user.platformRole === "PLATFORM_OPERATOR") return;

    const allowedRoles = ["TENANT_ADMIN", "SCHOOL_ADMIN", "BURSAR", "ACCOUNTANT"];
    const roles: string[] = (user.roles || []).map((r: any) => (typeof r === "string" ? r : r.code));
    const hasRole = roles.some((r) => allowedRoles.includes(r));
    if (!hasRole) {
      throw new ForbiddenException("Access denied: Financial management permissions required.");
    }

    if (targetSchoolId && user.schoolId && user.schoolId !== targetSchoolId) {
      throw new ForbiddenException("Cross-school access strictly prohibited.");
    }
  }

  @Get("liability")
  @UseGuards(JwtAuthGuard)
  async getSchoolLiability(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("academicTermId") academicTermId?: string
  ) {
    this.authorizeFinanceAccess(req.user, schoolId);
    return this.subledgerService.getAuthoritativeSchoolLiability(schoolId, academicTermId);
  }

  @Get("assessments/:id/allocations")
  @UseGuards(JwtAuthGuard)
  async getAssessmentAllocations(
    @Req() req: any,
    @Param("id") assessmentId: string,
    @Query("schoolId") schoolId: string
  ) {
    this.authorizeFinanceAccess(req.user, schoolId);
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
    this.authorizeFinanceAccess(req.user, schoolId);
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
    this.authorizeFinanceAccess(req.user, schoolId);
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
    this.authorizeFinanceAccess(req.user, schoolId);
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
    this.authorizeFinanceAccess(req.user, schoolId);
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
    this.authorizeFinanceAccess(req.user, schoolId);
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
    this.authorizeFinanceAccess(req.user, schoolId);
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
    this.authorizeFinanceAccess(req.user, dto.schoolId);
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
    this.authorizeFinanceAccess(req.user, schoolId);
    return this.fallbackEngineService.resolveFallbackAttemptOutcome(req.user.id || req.user.sub, schoolId, dto);
  }
}
