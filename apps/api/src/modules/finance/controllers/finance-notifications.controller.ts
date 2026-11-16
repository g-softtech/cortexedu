import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  Query,
  Req,
  Headers,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../identity/guards/jwt-auth.guard.js';
import { FinanceNotificationsService } from '../services/finance-notifications.service.js';
import {
  UpdateGuardianPreferencesDto,
  QueryGuardianNotificationsDto,
  TriggerRemindersDto,
} from '../dto/notifications.dto.js';

@Controller('api/v1/finance')
export class FinanceNotificationsController {
  constructor(private readonly notificationsService: FinanceNotificationsService) {}

  private getUserId(req: any): string {
    return req.user?.sub || req.user?.id || req.user?.userId;
  }

  // ---------------------------------------------------------------------------
  // GUARDIAN SELF-SERVICE NOTIFICATION ENDPOINTS
  // ---------------------------------------------------------------------------

  @Get('guardian/notification-preferences')
  @UseGuards(JwtAuthGuard)
  async getGuardianPreferences(
    @Req() req: any,
    @Query('schoolId') schoolId: string
  ) {
    const userId = this.getUserId(req);
    const data = await this.notificationsService.getGuardianPreferences(userId, schoolId);
    return { success: true, data };
  }

  @Put('guardian/notification-preferences')
  @UseGuards(JwtAuthGuard)
  async updateGuardianPreferences(
    @Req() req: any,
    @Body() dto: UpdateGuardianPreferencesDto
  ) {
    const userId = this.getUserId(req);
    const schoolId = dto.schoolId || req.user.schoolId;
    const data = await this.notificationsService.updateGuardianPreferences(userId, schoolId, dto);
    return { success: true, data };
  }

  @Get('guardian/notifications')
  @UseGuards(JwtAuthGuard)
  async getGuardianNotifications(
    @Req() req: any,
    @Query() query: QueryGuardianNotificationsDto
  ) {
    const userId = this.getUserId(req);
    const data = await this.notificationsService.getGuardianNotifications(userId, query);
    return { success: true, ...data };
  }

  @Get('guardian/notifications/:id')
  @UseGuards(JwtAuthGuard)
  async getGuardianNotificationDetails(
    @Req() req: any,
    @Param('id') id: string,
    @Query('schoolId') schoolId: string
  ) {
    const userId = this.getUserId(req);
    const data = await this.notificationsService.getGuardianNotificationDetails(userId, schoolId, id);
    return { success: true, data };
  }

  // ---------------------------------------------------------------------------
  // ADMINISTRATIVE & SYSTEM NOTIFICATION ENDPOINTS
  // ---------------------------------------------------------------------------

  @Post('notifications/reminders/trigger')
  @UseGuards(JwtAuthGuard)
  async triggerReminders(@Body() dto: TriggerRemindersDto) {
    let result;
    if (dto.type === 'UPCOMING') {
      result = await this.notificationsService.triggerUpcomingInvoiceReminders(
        dto.schoolId,
        dto.daysThreshold || 3
      );
    } else {
      result = await this.notificationsService.triggerOverdueInvoiceReminders(
        dto.schoolId,
        dto.daysThreshold || 1
      );
    }
    return result;
  }

  @Post('notifications/retry/:id')
  @UseGuards(JwtAuthGuard)
  async retryNotification(@Param('id') id: string) {
    const data = await this.notificationsService.retryNotification(id);
    return { success: true, data };
  }

  // ---------------------------------------------------------------------------
  // WEBHOOK DELIVERY STATUS CALLBACK
  // ---------------------------------------------------------------------------

  @Post('notifications/webhook/:provider')
  @HttpCode(HttpStatus.OK)
  async handleDeliveryWebhook(
    @Param('provider') provider: string,
    @Body() body: any,
    @Headers('x-webhook-signature') signature?: string,
    @Headers('x-hub-signature-256') metaSignature?: string
  ) {
    const sig = signature || metaSignature;
    const messageId = body.messageId || body.id || body.entry?.[0]?.changes?.[0]?.value?.statuses?.[0]?.id;
    const status = body.status || body.entry?.[0]?.changes?.[0]?.value?.statuses?.[0]?.status || 'DELIVERED';
    const payloadRaw = typeof body === 'string' ? body : JSON.stringify(body);

    const result = await this.notificationsService.handleDeliveryWebhook(
      provider,
      messageId,
      status,
      payloadRaw,
      sig
    );
    return result;
  }
}
