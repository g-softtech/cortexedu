import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { StaffService } from "../services/staff.service.js";
import {
  CreateStaffDto,
  UpdateStaffProfileDto,
  ReassignPrimaryCampusDto,
  AllocateCampusDto,
  UpdateStaffStatusDto,
  ReactivateStaffDto,
  LinkStaffUserDto,
  CreateStaffInvitationDto,
} from "../dto/staff.dto.js";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { StaffStatus, StaffType } from "@schoolos/database";

@Controller("api/v1/staff")
@UseGuards(JwtAuthGuard)
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  // -------------------------------------------------------------
  // 3.1 STAFF DIRECTORY
  // -------------------------------------------------------------

  @Get()
  async getStaff(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("campusId") campusId?: string,
    @Query("departmentId") departmentId?: string,
    @Query("staffType") staffType?: StaffType,
    @Query("status") status?: StaffStatus,
    @Query("q") q?: string,
    @Query("search") search?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    const data = await this.staffService.getStaffDirectory(req.user.sub, schoolId, {
      campusId,
      departmentId,
      staffType,
      status,
      search: q || search,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 50,
    });
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // 3.2 REGISTER STAFF
  // -------------------------------------------------------------

  @Post()
  async registerStaff(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateStaffDto,
  ) {
    const data = await this.staffService.registerStaff(req.user.sub, schoolId, dto);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // 3.3 READ PROFILE & HISTORY
  // -------------------------------------------------------------

  @Get(":id")
  async getStaffById(
    @Req() req: any,
    @Param("id") staffId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.staffService.getStaffById(req.user.sub, schoolId, staffId);
    return { success: true, data };
  }

  @Patch(":id")
  async updateStaffProfile(
    @Req() req: any,
    @Param("id") staffId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateStaffProfileDto,
  ) {
    const data = await this.staffService.updateStaffProfile(req.user.sub, schoolId, staffId, dto);
    return { success: true, data };
  }

  @Get(":id/history")
  async getStaffHistory(
    @Req() req: any,
    @Param("id") staffId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.staffService.getStaffHistory(req.user.sub, schoolId, staffId);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // 4. CAMPUS ALLOCATION & REASSIGNMENT
  // -------------------------------------------------------------

  @Patch(":id/campus")
  async reassignPrimaryCampus(
    @Req() req: any,
    @Param("id") staffId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: ReassignPrimaryCampusDto,
  ) {
    const data = await this.staffService.reassignPrimaryCampus(req.user.sub, schoolId, staffId, dto);
    return { success: true, data };
  }

  @Post(":id/campuses")
  async allocateCampus(
    @Req() req: any,
    @Param("id") staffId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: AllocateCampusDto,
  ) {
    const data = await this.staffService.allocateCampus(req.user.sub, schoolId, staffId, dto);
    return { success: true, data };
  }

  @Delete(":id/campuses/:campusId")
  async removeCampusAllocation(
    @Req() req: any,
    @Param("id") staffId: string,
    @Param("campusId") campusId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.staffService.removeCampusAllocation(req.user.sub, schoolId, staffId, campusId);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // 5. EMPLOYMENT LIFECYCLE STATE MACHINE
  // -------------------------------------------------------------

  @Patch(":id/status")
  async updateStaffStatus(
    @Req() req: any,
    @Param("id") staffId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateStaffStatusDto,
  ) {
    const data = await this.staffService.updateStaffStatus(req.user.sub, schoolId, staffId, dto);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // 6. STAFF REACTIVATION
  // -------------------------------------------------------------

  @Post(":id/reactivate")
  async reactivateStaff(
    @Req() req: any,
    @Param("id") staffId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: ReactivateStaffDto,
  ) {
    const data = await this.staffService.reactivateStaff(req.user.sub, schoolId, staffId, dto);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // 7. USER ACCOUNT LINKING & UNLINKING
  // -------------------------------------------------------------

  @Post(":id/link-user")
  async linkUserAccount(
    @Req() req: any,
    @Param("id") staffId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: LinkStaffUserDto,
  ) {
    const data = await this.staffService.linkUserAccount(req.user.sub, schoolId, staffId, dto);
    return { success: true, data };
  }

  @Delete(":id/link-user")
  async unlinkUserAccount(
    @Req() req: any,
    @Param("id") staffId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.staffService.unlinkUserAccount(req.user.sub, schoolId, staffId);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // 8. STAFF ACCOUNT INVITATION & PROVISIONING
  // -------------------------------------------------------------

  @Post(":id/invitations")
  async createInvitation(
    @Req() req: any,
    @Param("id") staffId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateStaffInvitationDto,
  ) {
    const data = await this.staffService.createStaffInvitation(req.user.sub, schoolId, staffId, dto, {
      ip: req.ip,
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }

  @Get(":id/invitations")
  async getInvitation(
    @Req() req: any,
    @Param("id") staffId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.staffService.getStaffInvitation(req.user.sub, schoolId, staffId);
    return { success: true, data };
  }

  @Post(":id/invitations/revoke")
  async revokeInvitation(
    @Req() req: any,
    @Param("id") staffId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.staffService.revokeStaffInvitation(req.user.sub, schoolId, staffId);
    return { success: true, data };
  }

  @Post(":id/invitations/resend")
  async resendInvitation(
    @Req() req: any,
    @Param("id") staffId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.staffService.resendStaffInvitation(req.user.sub, schoolId, staffId, {
      ip: req.ip,
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }
}
