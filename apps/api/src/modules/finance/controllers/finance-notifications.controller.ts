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
  ForbiddenException,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../identity/guards/jwt-auth.guard.js';
import { FinanceNotificationsService } from '../services/finance-notifications.service.js';
import { FinanceNotificationSchedulerService } from '../services/finance-notification-scheduler.service.js';
import {
  UpdateGuardianPreferencesDto,
  QueryGuardianNotificationsDto,
  TriggerRemindersDto,
} from '../dto/notifications.dto.js';

@Controller('api/v1/finance')
export class FinanceNotificationsController {
  constructor(
    private readonly notificationsService: FinanceNotificationsService,
    private readonly schedulerService: FinanceNotificationSchedulerService
  ) {}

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
  // AUTOMATED SCHEDULER PROGRAMMATIC TRIGGER ENDPOINTS
  // ---------------------------------------------------------------------------

  @Post('notifications/scheduler/run-reminders')
  @UseGuards(JwtAuthGuard)
  async runScheduledReminders() {
    const data = await this.schedulerService.processAllSchoolsReminders();
    return { success: true, data };
  }

  @Post('notifications/scheduler/run-retries')
  @UseGuards(JwtAuthGuard)
  async runScheduledRetries(@Query('forceImmediate') forceImmediate?: string) {
    const isImmediate = forceImmediate === 'true' || forceImmediate === '1';
    const data = await this.schedulerService.processFailedNotificationRetries(isImmediate);
    return { success: true, data };
  }

  @Post('notifications/scheduler/run-cycle')
  @UseGuards(JwtAuthGuard)
  async runScheduledCycle() {
    const data = await this.schedulerService.runScheduledCycle();
    return { success: true, data };
  }

  // ---------------------------------------------------------------------------
  // WEBHOOK DELIVERY STATUS CALLBACK
  // ---------------------------------------------------------------------------

  /**
   * Meta WhatsApp Cloud API Webhook Verification Handshake
   * Handles GET request from Meta when configuring webhooks in Meta App Dashboard
   */
  @Get('notifications/webhook/:provider')
  verifyWebhookHandshake(
    @Param('provider') provider: string,
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token') token?: string,
    @Query('hub.challenge') challenge?: string
  ) {
    const expectedToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || 'schoolos-whatsapp-verify-token';
    if (mode === 'subscribe' && token === expectedToken) {
      return challenge || 'CHALLENGE_ACCEPTED';
    }
    throw new ForbiddenException('Failed webhook verification challenge');
  }

  @Post('notifications/webhook/:provider')
  @HttpCode(HttpStatus.OK)
  async handleDeliveryWebhook(
    @Param('provider') provider: string,
    @Req() req: any,
    @Body() body: any,
    @Headers('x-webhook-signature') signature?: string,
    @Headers('x-hub-signature-256') metaSignature?: string,
    @Headers('x-twilio-email-event-webhook-signature') sendGridSignature?: string,
    @Headers('x-twilio-email-event-webhook-timestamp') sendGridTimestamp?: string
  ) {
    const sig = signature || metaSignature || sendGridSignature;
    // Capture unmodified raw body buffer directly from Express/NestJS rawBody to preserve exact byte sequence
    const rawBody: Buffer = req.rawBody
      ? (Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.from(req.rawBody))
      : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8');

    const result = await this.notificationsService.handleDeliveryWebhook(
      provider,
      body,
      rawBody,
      sig,
      sendGridTimestamp
    );
    return result;
  }
}

