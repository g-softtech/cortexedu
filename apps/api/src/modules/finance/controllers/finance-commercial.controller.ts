import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { verifyDatabasePlatformRole } from "../../common/auth/platform-admin-auth.helper.js";
import { PlatformRole } from "@schoolos/database";
import { PlatformCommercialService } from "../services/platform-commercial.service.js";
import {
  UpdatePlatformCommercialPolicyDto,
  AssessTermStudentsDto,
  StudentWithdrawalAdjustmentDto,
  RemitPlatformStatementDto,
} from "../dto/platform-commercial.dto.js";

@Controller("api/v1/finance/commercial")
@UseGuards(JwtAuthGuard)
export class FinanceCommercialController {
  constructor(private readonly commercialService: PlatformCommercialService) {}

  @Get("policy")
  async getPolicy() {
    const data = await this.commercialService.getActivePolicy();
    return { success: true, data };
  }

  @Get("policy/audits")
  async getPolicyAudits(@Req() req: any) {
    await verifyDatabasePlatformRole(
      req.user?.sub || req.user?.id,
      [PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_OPERATOR],
      "Access denied. Only SchoolOS Platform Administrators may view policy audit history."
    );
    const data = await this.commercialService.getPolicyAuditHistory();
    return { success: true, data };
  }

  @Post("policy")
  @HttpCode(HttpStatus.OK)
  async updatePolicy(
    @Req() req: any,
    @Body() dto: UpdatePlatformCommercialPolicyDto
  ) {
    const data = await this.commercialService.updatePolicy(req.user.sub, dto);
    return { success: true, data };
  }

  @Post("assess-term")
  @HttpCode(HttpStatus.OK)
  async assessTermStudents(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: AssessTermStudentsDto
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.commercialService.assessTermStudents(
      req.user.sub,
      effectiveSchoolId,
      dto.academicTermId
    );
    return { success: true, data };
  }

  @Post("withdrawal-adjustment")
  @HttpCode(HttpStatus.OK)
  async withdrawalAdjustment(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: StudentWithdrawalAdjustmentDto
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.commercialService.handleStudentWithdrawal(
      req.user.sub,
      effectiveSchoolId,
      dto
    );
    return { success: true, data };
  }

  @Get("statement")
  async getTermlyStatement(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("academicTermId") academicTermId: string
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.commercialService.generateTermlyStatement(
      req.user.sub,
      effectiveSchoolId,
      academicTermId
    );
    return { success: true, data };
  }

  @Post("statement/remit")
  @HttpCode(HttpStatus.OK)
  async remitTermlyStatement(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: RemitPlatformStatementDto
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.commercialService.recordPlatformFeeRemittance(
      req.user.sub,
      effectiveSchoolId,
      dto
    );
    return { success: true, data };
  }
}

