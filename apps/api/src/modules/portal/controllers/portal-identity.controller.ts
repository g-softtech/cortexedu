import {
  Controller,
  Post,
  Body,
  Req,
  Query,
  HttpCode,
  UseGuards,
  BadRequestException,
  Ip,
  Headers,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { PortalIdentityService } from "../services/portal-identity.service.js";
import {
  CreateGuardianInvitationDto,
  AcceptGuardianInvitationDto,
  ProvisionStudentAccessDto,
  CreateStudentActivationSlipDto,
  ActivateStudentWithSlipDto,
  AdminLinkIdentityDto,
  AdminUnlinkIdentityDto,
  CustodyManagementDto,
  UnlinkWardDto,
  SuspendAccessDto,
  ReactivateAccessDto,
} from "../dto/portal-identity.dto.js";

@Controller("api/v1/portal")
export class PortalIdentityController {
  constructor(private readonly portalService: PortalIdentityService) {}

  // -------------------------------------------------------------
  // GUARDIAN INVITATION LIFECYCLE
  // -------------------------------------------------------------

  @Post("admin/guardians/invite")
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  async inviteGuardian(
    @Req() req: any,
    @Query("tenantId") queryTenantId: string | undefined,
    @Body() dto: CreateGuardianInvitationDto,
    @Ip() ip: string,
    @Headers("user-agent") userAgent: string,
  ) {
    const adminUserId = req.user.sub;
    const tenantId = dto.tenantId || queryTenantId;
    if (!tenantId) {
      throw new BadRequestException("tenantId is required either in the request body or query parameter");
    }
    const result = await this.portalService.createGuardianInvitation(adminUserId, tenantId, dto, { ip, userAgent });
    return {
      success: true,
      message: "Guardian portal invitation generated successfully",
      data: result,
    };
  }

  @Post("auth/guardian/verify-invite")
  @HttpCode(200)
  async verifyGuardianInvitation(
    @Body("token") token: string,
  ) {
    if (!token) {
      throw new BadRequestException("Invitation token is required");
    }
    const result = await this.portalService.verifyGuardianInvitation(token);
    return {
      success: true,
      message: "Invitation token verified successfully",
      data: result,
    };
  }

  @Post("auth/guardian/accept-invite")
  @HttpCode(200)
  async acceptGuardianInvitation(
    @Body() dto: AcceptGuardianInvitationDto,
  ) {
    const result = await this.portalService.acceptGuardianInvitation(dto);
    return {
      success: true,
      message: "Guardian portal identity established successfully",
      data: result,
    };
  }

  // -------------------------------------------------------------
  // STUDENT PROVISIONING & ACTIVATION LIFECYCLE
  // -------------------------------------------------------------

  @Post("admin/students/provision")
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  async provisionStudent(
    @Req() req: any,
    @Query("schoolId") querySchoolId: string | undefined,
    @Body() dto: ProvisionStudentAccessDto,
    @Ip() ip: string,
    @Headers("user-agent") userAgent: string,
  ) {
    const adminUserId = req.user.sub;
    const schoolId = dto.schoolId || querySchoolId;
    if (!schoolId) {
      throw new BadRequestException("schoolId is required either in the request body or query parameter");
    }
    const result = await this.portalService.provisionStudentAccess(adminUserId, schoolId, dto, { ip, userAgent });
    return {
      success: true,
      message: "Student portal access provisioned successfully",
      data: result,
    };
  }

  @Post("admin/students/slip")
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  async createStudentActivationSlip(
    @Req() req: any,
    @Query("schoolId") querySchoolId: string | undefined,
    @Body() dto: CreateStudentActivationSlipDto,
    @Ip() ip: string,
    @Headers("user-agent") userAgent: string,
  ) {
    const adminUserId = req.user.sub;
    const schoolId = dto.schoolId || querySchoolId;
    if (!schoolId) {
      throw new BadRequestException("schoolId is required either in the request body or query parameter");
    }
    const result = await this.portalService.createStudentActivationSlip(adminUserId, schoolId, dto, { ip, userAgent });
    return {
      success: true,
      message: "Student activation slip generated successfully",
      data: result,
    };
  }

  @Post("auth/student/activate-slip")
  @HttpCode(200)
  async activateStudentSlip(
    @Body() dto: ActivateStudentWithSlipDto,
  ) {
    const result = await this.portalService.activateStudentWithSlip(dto);
    return {
      success: true,
      message: "Student account activated successfully",
      data: result,
    };
  }

  // -------------------------------------------------------------
  // ADMINISTRATIVE IDENTITY LINKING & UNLINKING
  // -------------------------------------------------------------

  @Post("admin/identities/link")
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  async linkIdentity(
    @Req() req: any,
    @Body() dto: AdminLinkIdentityDto,
  ) {
    const adminUserId = req.user.sub;
    const result = await this.portalService.linkIdentity(adminUserId, dto);
    return {
      success: true,
      message: "Identity linked successfully",
      data: result,
    };
  }

  @Post("admin/identities/unlink")
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  async unlinkIdentity(
    @Req() req: any,
    @Body() dto: AdminUnlinkIdentityDto,
  ) {
    const adminUserId = req.user.sub;
    const result = await this.portalService.unlinkIdentity(adminUserId, dto);
    return {
      success: true,
      message: "Identity unlinked successfully",
      data: result,
    };
  }

  // -------------------------------------------------------------
  // CUSTODY & WARD MANAGEMENT
  // -------------------------------------------------------------

  @Post("admin/custody/link")
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  async linkWard(
    @Req() req: any,
    @Query("tenantId") queryTenantId: string | undefined,
    @Body() dto: CustodyManagementDto,
  ) {
    const adminUserId = req.user.sub;
    const tenantId = dto.tenantId || queryTenantId;
    if (!tenantId) {
      throw new BadRequestException("tenantId is required either in the request body or query parameter");
    }
    const result = await this.portalService.linkWard(adminUserId, tenantId, dto);
    return {
      success: true,
      message: "Ward custody linked successfully",
      data: result,
    };
  }

  @Post("admin/custody/unlink")
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  async unlinkWard(
    @Req() req: any,
    @Query("tenantId") queryTenantId: string | undefined,
    @Body() dto: UnlinkWardDto,
  ) {
    const adminUserId = req.user.sub;
    const tenantId = dto.tenantId || queryTenantId;
    if (!tenantId) {
      throw new BadRequestException("tenantId is required either in the request body or query parameter");
    }
    const result = await this.portalService.unlinkWard(adminUserId, tenantId, dto.guardianId, dto.studentId);
    return {
      success: true,
      message: "Ward custody unlinked successfully",
      data: result,
    };
  }

  // -------------------------------------------------------------
  // PORTAL ACCESS LIFECYCLE (SUSPEND & REACTIVATE)
  // -------------------------------------------------------------

  @Post("admin/access/suspend")
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  async suspendAccess(
    @Req() req: any,
    @Body() dto: SuspendAccessDto,
  ) {
    const adminUserId = req.user.sub;
    const result = await this.portalService.suspendPortalAccess(adminUserId, dto);
    return {
      success: true,
      message: "Portal access suspended successfully",
      data: result,
    };
  }

  @Post("admin/access/reactivate")
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  async reactivateAccess(
    @Req() req: any,
    @Body() dto: ReactivateAccessDto,
  ) {
    const adminUserId = req.user.sub;
    const result = await this.portalService.reactivatePortalAccess(
      adminUserId,
      dto.tenantId,
      dto.domainType,
      dto.domainRecordId,
      dto.reason,
    );
    return {
      success: true,
      message: "Portal access reactivated successfully",
      data: result,
    };
  }
}
