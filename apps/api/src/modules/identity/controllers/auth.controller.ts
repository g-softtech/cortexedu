import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  HttpCode,
  UseGuards,
  Ip,
  Headers,
} from "@nestjs/common";
import { AuthService } from "../services/auth.service.js";
import { LoginDto, SelectWorkspaceDto, ApiResponseDto } from "../dto/auth.dto.js";
import { JwtAuthGuard } from "../guards/jwt-auth.guard.js";

@Controller("api/v1/auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("login")
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Ip() ip: string,
    @Headers("user-agent") userAgent: string,
  ): Promise<ApiResponseDto<any>> {
    const result = await this.authService.login(dto, { ip, userAgent });
    return {
      success: true,
      data: result,
    };
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  async getMe(@Req() req: any): Promise<ApiResponseDto<any>> {
    const context = await this.authService.getIdentityContext(req.user.sub);
    return {
      success: true,
      data: context,
    };
  }

  @Get("workspaces")
  @UseGuards(JwtAuthGuard)
  async getWorkspaces(@Req() req: any): Promise<ApiResponseDto<any>> {
    const workspaces = await this.authService.getUserWorkspaces(req.user.sub);
    return {
      success: true,
      data: workspaces,
    };
  }

  @Post("select-workspace")
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  async selectWorkspace(
    @Req() req: any,
    @Body() dto: SelectWorkspaceDto,
  ): Promise<ApiResponseDto<any>> {
    const result = await this.authService.selectWorkspace(req.user.sub, dto);
    return {
      success: true,
      data: result,
    };
  }

  @Post("logout")
  @HttpCode(200)
  async logout(): Promise<ApiResponseDto<any>> {
    return {
      success: true,
      message: "Session invalidated successfully",
    };
  }
}
