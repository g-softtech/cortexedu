import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { StudentAccessGovernanceService } from "../services/student-access-governance.service.js";
import { StudentAccessDeprovisioningService } from "../services/student-access-deprovisioning.service.js";
import {
  DirectGuardianActivationDto,
  ParentHoldToggleDto,
  AdminAccessDecisionDto,
  DeprovisionStudentAccountDto,
  UpdateStudentPortalPolicyDto,
  VerifyStudentSlipDto,
  CompleteStudentSlipActivationDto,
} from "../dto/student-access-governance.dto.js";

@Controller("api/v1/portal")
export class StudentAccessGovernanceController {
  constructor(
    private readonly governanceService: StudentAccessGovernanceService,
    private readonly deprovisioningService: StudentAccessDeprovisioningService
  ) {}

  // ---------------------------------------------------------------------------
  // PUBLIC STUDENT ACTIVATION SLIP ENDPOINTS (/activate/student)
  // ---------------------------------------------------------------------------

  @Post("student/activation/verify")
  @HttpCode(HttpStatus.OK)
  async verifyActivationSlip(@Body() dto: VerifyStudentSlipDto) {
    const data = await this.governanceService.verifyStudentActivationSlip(dto);
    return {
      success: true,
      data,
    };
  }

  @Post("student/activation/complete")
  @HttpCode(HttpStatus.OK)
  async completeActivationWithSlip(@Body() dto: CompleteStudentSlipActivationDto) {
    return await this.governanceService.completeStudentActivationWithSlip(dto);
  }

  // ---------------------------------------------------------------------------
  // GUARDIAN WARD ACCESS GOVERNANCE ENDPOINTS
  // ---------------------------------------------------------------------------

  @UseGuards(JwtAuthGuard)
  @Get("guardian/wards/:wardId/access")
  async getWardAccessSummary(
    @Req() req: any,
    @Param("wardId") wardId: string,
    @Query("schoolId") schoolId?: string
  ) {
    const userId = req.user.sub || req.user.id;
    const data = await this.governanceService.getWardAccessSummary(userId, wardId, schoolId);
    return {
      success: true,
      data,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post("guardian/wards/:wardId/access/request")
  @HttpCode(HttpStatus.OK)
  async requestStudentAccess(
    @Req() req: any,
    @Param("wardId") wardId: string,
    @Query("schoolId") schoolId?: string
  ) {
    const userId = req.user.sub || req.user.id;
    const result = await this.governanceService.requestStudentAccess(userId, wardId, schoolId);
    return result;
  }

  @UseGuards(JwtAuthGuard)
  @Post("guardian/wards/:wardId/access/direct-activate")
  @HttpCode(HttpStatus.OK)
  async directActivate(
    @Req() req: any,
    @Param("wardId") wardId: string,
    @Body() dto: DirectGuardianActivationDto,
    @Query("schoolId") schoolId?: string
  ) {
    const userId = req.user.sub || req.user.id;
    const result = await this.governanceService.directActivateStudentAccount(userId, wardId, dto, schoolId);
    return result;
  }

  @UseGuards(JwtAuthGuard)
  @Post("guardian/wards/:wardId/access/slips")
  @HttpCode(HttpStatus.CREATED)
  async generateActivationSlip(
    @Req() req: any,
    @Param("wardId") wardId: string,
    @Query("schoolId") schoolId?: string
  ) {
    const userId = req.user.sub || req.user.id;
    const slip = await this.governanceService.generateActivationSlip(userId, wardId, schoolId);
    return {
      success: true,
      data: slip,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post("guardian/wards/:wardId/access/hold")
  @HttpCode(HttpStatus.OK)
  async toggleHold(
    @Req() req: any,
    @Param("wardId") wardId: string,
    @Body() dto: ParentHoldToggleDto,
    @Query("schoolId") schoolId?: string
  ) {
    const userId = req.user.sub || req.user.id;
    const result = await this.governanceService.toggleParentHold(userId, wardId, dto, schoolId);
    return result;
  }

  @UseGuards(JwtAuthGuard)
  @Post("guardian/wards/:wardId/access/recovery")
  @HttpCode(HttpStatus.CREATED)
  async generateRecoverySlip(
    @Req() req: any,
    @Param("wardId") wardId: string,
    @Query("schoolId") schoolId?: string
  ) {
    const userId = req.user.sub || req.user.id;
    const slip = await this.governanceService.generateRecoverySlip(userId, wardId, schoolId);
    return {
      success: true,
      data: slip,
    };
  }

  // ---------------------------------------------------------------------------
  // ADMINISTRATOR APPROVAL QUEUE & DEPROVISIONING ENDPOINTS
  // ---------------------------------------------------------------------------

  @UseGuards(JwtAuthGuard)
  @Get("admin/student-access/queue")
  async getApprovalQueue(@Req() req: any, @Query("schoolId") schoolId: string) {
    if (!schoolId) {
      throw new BadRequestException("schoolId query parameter is required.");
    }
    const adminUserId = req.user.sub || req.user.id;
    const queue = await this.governanceService.getApprovalQueue(adminUserId, schoolId);
    return {
      success: true,
      data: queue,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post("admin/student-access/requests/:requestId/decision")
  @HttpCode(HttpStatus.OK)
  async decideApproval(
    @Req() req: any,
    @Param("requestId") requestId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: AdminAccessDecisionDto
  ) {
    if (!schoolId) {
      throw new BadRequestException("schoolId query parameter is required.");
    }
    const adminUserId = req.user.sub || req.user.id;
    const result = await this.governanceService.decideApproval(adminUserId, schoolId, requestId, dto);
    return result;
  }

  @UseGuards(JwtAuthGuard)
  @Post("admin/student-access/deprovision")
  @HttpCode(HttpStatus.OK)
  async deprovisionAccount(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: DeprovisionStudentAccountDto
  ) {
    if (!schoolId) {
      throw new BadRequestException("schoolId query parameter is required.");
    }
    const actorUserId = req.user.sub || req.user.id;
    const tenantId = req.user.tenantId || req.user.activeTenantId;
    const permissions = req.user.permissions || [];

    const result = await this.deprovisioningService.deprovisionStudentUserAccount({
      tenantId,
      schoolId,
      studentId: dto.studentId,
      actorUserId,
      actorPermissions: permissions,
      reason: dto.reason,
    });

    return {
      success: true,
      data: result,
      message: "Student account successfully deprovisioned.",
    };
  }

  // ---------------------------------------------------------------------------
  // ADMINISTRATOR GOVERNANCE POLICY ENDPOINTS (STEP 4.4 PERSISTENCE)
  // ---------------------------------------------------------------------------

  @UseGuards(JwtAuthGuard)
  @Get("admin/student-access/policy")
  async getStudentAccessPolicy(@Req() req: any, @Query("schoolId") schoolId: string) {
    if (!schoolId) {
      throw new BadRequestException("schoolId query parameter is required.");
    }
    const adminUserId = req.user.sub || req.user.id;
    const policy = await this.governanceService.getSchoolPolicyForAdmin(adminUserId, schoolId);
    return {
      success: true,
      data: policy,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Patch("admin/student-access/policy")
  @HttpCode(HttpStatus.OK)
  async updateStudentAccessPolicy(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateStudentPortalPolicyDto
  ) {
    if (!schoolId) {
      throw new BadRequestException("schoolId query parameter is required.");
    }
    const adminUserId = req.user.sub || req.user.id;
    const result = await this.governanceService.updateSchoolPolicyForAdmin(adminUserId, schoolId, dto);
    return {
      success: true,
      message: "Student access governance policy updated successfully",
      data: result,
    };
  }
}
