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
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { PaymentMethodRegistryService } from "../services/payment-method-registry.service.js";
import {
  RegisterPaymentMethodDto,
  ReplacePaymentMethodDto,
  RevokePaymentMethodDto,
  AuthorizePersonalCardDto,
  QueryPaymentMethodsDto,
} from "../dto/payment-method.dto.js";

@Controller("api/v1/finance/payment-methods")
export class FinancePaymentMethodController {
  constructor(private readonly registryService: PaymentMethodRegistryService) {}

  private getRequestMeta(req: any) {
    return {
      ipAddress: req.ip || req.connection?.remoteAddress || req.headers["x-forwarded-for"] || "127.0.0.1",
      userAgent: req.headers["user-agent"] || "unknown",
    };
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async registerPaymentMethod(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: RegisterPaymentMethodDto
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.registryService.registerPaymentMethod(
      req.user.sub,
      effectiveSchoolId,
      dto,
      this.getRequestMeta(req)
    );
    return { success: true, data };
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  async listPaymentMethods(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query() query: QueryPaymentMethodsDto
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.registryService.listPaymentMethods(
      req.user.sub,
      effectiveSchoolId,
      query
    );
    return { success: true, data };
  }

  @Get(":id")
  @UseGuards(JwtAuthGuard)
  async getPaymentMethodDetails(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Param("id") methodId: string
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.registryService.getPaymentMethodDetails(
      req.user.sub,
      effectiveSchoolId,
      methodId
    );
    return { success: true, data };
  }

  @Post(":id/replace")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async replacePaymentMethod(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Param("id") oldMethodId: string,
    @Body() dto: ReplacePaymentMethodDto
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.registryService.replacePaymentMethod(
      req.user.sub,
      effectiveSchoolId,
      oldMethodId,
      dto,
      this.getRequestMeta(req)
    );
    return { success: true, data };
  }

  @Post(":id/revoke")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async revokePaymentMethod(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Param("id") methodId: string,
    @Body() dto: RevokePaymentMethodDto
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.registryService.revokePaymentMethod(
      req.user.sub,
      effectiveSchoolId,
      methodId,
      dto,
      this.getRequestMeta(req)
    );
    return { success: true, data };
  }

  @Post(":id/authorize-school")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async authorizePersonalCard(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Param("id") methodId: string,
    @Body() dto: AuthorizePersonalCardDto
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.registryService.authorizePersonalCard(
      req.user.sub,
      effectiveSchoolId,
      methodId,
      dto,
      this.getRequestMeta(req)
    );
    return { success: true, data };
  }

  @Get(":id/audit")
  @UseGuards(JwtAuthGuard)
  async getAuditHistory(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Param("id") methodId: string
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.registryService.getAuditHistory(
      req.user.sub,
      effectiveSchoolId,
      methodId
    );
    return { success: true, data };
  }
}
