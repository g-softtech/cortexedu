import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import {
  FinNotificationEventType,
  FinNotificationCategory,
  FinNotificationChannel,
  FinNotificationStatus,
  FinInvoiceStatus,
  db,
} from '@schoolos/database';
import { FinanceRepository } from '../repositories/finance.repository.js';
import { EmailAdapter } from '../notifications/adapters/email.adapter.js';
import { WhatsAppAdapter } from '../notifications/adapters/whatsapp.adapter.js';
import { NotificationTemplates, TemplateContext } from '../notifications/notification-templates.js';
import {
  UpdateGuardianPreferencesDto,
  QueryGuardianNotificationsDto,
} from '../dto/notifications.dto.js';

export interface DispatchNotificationParams {
  tenantId: string;
  schoolId: string;
  guardianId: string;
  studentId?: string | null;
  invoiceId?: string | null;
  paymentId?: string | null;
  walletId?: string | null;
  eventType: FinNotificationEventType;
  category?: FinNotificationCategory;
  reference: string;
  amount?: number | string;
  currency?: string;
  walletBalance?: number | string;
  walletNumber?: string;
  invoiceNumber?: string;
  receiptNumber?: string;
  dueDate?: string | Date;
  reason?: string;
  paymentChannel?: string;
  forceChannel?: FinNotificationChannel;
}

@Injectable()
export class FinanceNotificationsService {
  private readonly logger = new Logger(FinanceNotificationsService.name);

  constructor(
    private readonly repo: FinanceRepository,
    private readonly emailAdapter: EmailAdapter,
    private readonly whatsAppAdapter: WhatsAppAdapter,
  ) {}

  private get prisma() {
    return db;
  }

  /**
   * Resolves guardian preferences, auto-creating sensible defaults if first access.
   */
  async getOrCreateGuardianPreferences(
    guardianId: string,
    schoolId: string,
    tenantId: string,
    userId?: string
  ) {
    let pref = await this.prisma.finGuardianNotificationPreference.findUnique({
      where: {
        guardianId_schoolId: { guardianId, schoolId },
      },
    });

    if (!pref) {
      pref = await this.prisma.finGuardianNotificationPreference.create({
        data: {
          tenantId,
          schoolId,
          guardianId,
          userId: userId || null,
          emailEnabled: true,
          whatsappEnabled: true,
          smsEnabled: false,
          notifyPaymentSuccess: true,
          notifyWalletActivity: true,
          notifyInvoiceReminders: true,
          notifyMarketing: false, // Strictly non-promotional default
        },
      });
    }

    return pref;
  }

  /**
   * Updates guardian notification preferences with server-side tenant isolation.
   */
  async updateGuardianPreferences(
    userId: string,
    schoolId: string,
    dto: UpdateGuardianPreferencesDto
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, phone: true },
    });
    if (!user) throw new NotFoundException('User identity not found');

    // Resolve guardian profile
    const guardian = await this.prisma.guardian.findFirst({
      where: {
        OR: [
          ...(user.email ? [{ email: user.email }] : []),
          ...(user.phone ? [{ phone: user.phone }] : []),
        ],
      },
    });

    if (!guardian) {
      throw new ForbiddenException('No verified guardian profile is associated with this account');
    }

    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: { tenantId: true },
    });
    if (!school) throw new NotFoundException(`School ${schoolId} not found`);

    // Upsert preferences
    const updated = await this.prisma.finGuardianNotificationPreference.upsert({
      where: {
        guardianId_schoolId: {
          guardianId: guardian.id,
          schoolId,
        },
      },
      create: {
        tenantId: school.tenantId,
        schoolId,
        guardianId: guardian.id,
        userId,
        emailEnabled: dto.emailEnabled !== undefined ? dto.emailEnabled : true,
        whatsappEnabled: dto.whatsappEnabled !== undefined ? dto.whatsappEnabled : true,
        smsEnabled: false, // Strictly non-operational in Phase 2E.4
        notifyPaymentSuccess: dto.notifyPaymentSuccess !== undefined ? dto.notifyPaymentSuccess : true,
        notifyWalletActivity: dto.notifyWalletActivity !== undefined ? dto.notifyWalletActivity : true,
        notifyInvoiceReminders: dto.notifyInvoiceReminders !== undefined ? dto.notifyInvoiceReminders : true,
        notifyMarketing: dto.notifyMarketing !== undefined ? dto.notifyMarketing : false,
        preferredPhone: dto.preferredPhone || user.phone || guardian.phone,
        preferredEmail: dto.preferredEmail || user.email || guardian.email,
      },
      update: {
        ...(dto.emailEnabled !== undefined && { emailEnabled: dto.emailEnabled }),
        ...(dto.whatsappEnabled !== undefined && { whatsappEnabled: dto.whatsappEnabled }),
        smsEnabled: false, // Strictly non-operational in Phase 2E.4
        ...(dto.notifyPaymentSuccess !== undefined && { notifyPaymentSuccess: dto.notifyPaymentSuccess }),
        ...(dto.notifyWalletActivity !== undefined && { notifyWalletActivity: dto.notifyWalletActivity }),
        ...(dto.notifyInvoiceReminders !== undefined && { notifyInvoiceReminders: dto.notifyInvoiceReminders }),
        ...(dto.notifyMarketing !== undefined && { notifyMarketing: dto.notifyMarketing }),
        ...(dto.preferredPhone !== undefined && { preferredPhone: dto.preferredPhone }),
        ...(dto.preferredEmail !== undefined && { preferredEmail: dto.preferredEmail }),
      },
    });

    return updated;
  }

  /**
   * Retrieves guardian notification preferences.
   */
  async getGuardianPreferences(userId: string, schoolId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, phone: true },
    });
    if (!user) throw new NotFoundException('User identity not found');

    const guardian = await this.prisma.guardian.findFirst({
      where: {
        OR: [
          ...(user.email ? [{ email: user.email }] : []),
          ...(user.phone ? [{ phone: user.phone }] : []),
        ],
      },
    });

    if (!guardian) {
      throw new ForbiddenException('No verified guardian profile found');
    }

    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: { tenantId: true },
    });
    if (!school) throw new NotFoundException(`School ${schoolId} not found`);

    return this.getOrCreateGuardianPreferences(guardian.id, schoolId, school.tenantId, userId);
  }

  /**
   * Asynchronously dispatches a financial notification across enabled channels.
   * Guardrail: Notifications must NEVER cause the underlying financial transaction to fail.
   */
  async dispatchNotification(params: DispatchNotificationParams): Promise<any[]> {
    try {
      const {
        tenantId,
        schoolId,
        guardianId,
        studentId,
        invoiceId,
        paymentId,
        walletId,
        eventType,
        reference,
        forceChannel,
      } = params;

      // 1. Fetch guardian and school metadata
      const [guardian, school, student] = await Promise.all([
        this.prisma.guardian.findUnique({
          where: { id: guardianId },
          select: { id: true, firstName: true, lastName: true, email: true, phone: true },
        }),
        this.prisma.school.findUnique({
          where: { id: schoolId },
          select: { id: true, name: true },
        }),
        studentId
          ? this.prisma.student.findUnique({
              where: { id: studentId },
              select: { firstName: true, lastName: true, studentNumber: true },
            })
          : Promise.resolve(null),
      ]);

      if (!guardian) {
        this.logger.warn(`[FinanceNotifications] Guardian ${guardianId} not found. Skipping notification.`);
        return [];
      }

      const guardianName = `${guardian.firstName} ${guardian.lastName}`.trim();
      const schoolName = school?.name || 'SchoolOS Academy';
      const studentName = student ? `${student.firstName} ${student.lastName}`.trim() : undefined;
      const studentNumber = student?.studentNumber;

      // 2. Fetch guardian communication preferences
      const preferences = await this.getOrCreateGuardianPreferences(
        guardianId,
        schoolId,
        tenantId
      );

      // 3. Category & consent checks
      const category = params.category || this.deriveCategory(eventType);

      if (category === FinNotificationCategory.TRANSACTIONAL_PAYMENTS && !preferences.notifyPaymentSuccess && eventType === FinNotificationEventType.PAYMENT_SUCCESS) {
        this.logger.log(`[FinanceNotifications] Guardian ${guardianId} opted out of payment success alerts.`);
        return [];
      }

      if (category === FinNotificationCategory.WALLET_ALERTS && !preferences.notifyWalletActivity) {
        this.logger.log(`[FinanceNotifications] Guardian ${guardianId} opted out of wallet alerts.`);
        return [];
      }

      if (category === FinNotificationCategory.INVOICE_REMINDERS && !preferences.notifyInvoiceReminders) {
        this.logger.log(`[FinanceNotifications] Guardian ${guardianId} opted out of invoice reminders.`);
        return [];
      }

      // 4. Determine channels to dispatch
      const channelsToSend: FinNotificationChannel[] = [];
      if (forceChannel) {
        channelsToSend.push(forceChannel);
      } else {
        if (preferences.emailEnabled && (preferences.preferredEmail || guardian.email)) {
          channelsToSend.push(FinNotificationChannel.EMAIL);
        }
        if (preferences.whatsappEnabled && (preferences.preferredPhone || guardian.phone)) {
          channelsToSend.push(FinNotificationChannel.WHATSAPP);
        }
      }

      if (channelsToSend.length === 0) {
        this.logger.log(`[FinanceNotifications] No enabled channels for guardian ${guardianId}.`);
        return [];
      }

      const templateCtx: TemplateContext = {
        schoolName,
        guardianName,
        studentName,
        studentNumber,
        amount: params.amount,
        currency: params.currency || 'NGN',
        reference,
        invoiceNumber: params.invoiceNumber,
        receiptNumber: params.receiptNumber,
        walletNumber: params.walletNumber,
        walletBalance: params.walletBalance,
        dueDate: params.dueDate,
        reason: params.reason,
        paymentChannel: params.paymentChannel,
      };

      const results = [];

      for (const channel of channelsToSend) {
        const idempotencyKey = `notif-${eventType}-${reference}-${channel}-${guardianId}`;

        // Idempotency check: duplicate event suppression
        const existing = await this.prisma.finNotification.findUnique({
          where: { idempotencyKey },
        });

        if (existing) {
          this.logger.log(`[FinanceNotifications] Suppressing duplicate notification ${idempotencyKey} (Status: ${existing.status}).`);
          results.push({ ...existing, isSuppressedDuplicate: true });
          continue;
        }

        const recipient =
          channel === FinNotificationChannel.EMAIL
            ? preferences.preferredEmail || guardian.email!
            : preferences.preferredPhone || guardian.phone!;

        const rendered = NotificationTemplates.render(eventType, channel, templateCtx);

        // Create persistent record
        const notification = await this.prisma.finNotification.create({
          data: {
            tenantId,
            schoolId,
            guardianId,
            studentId: studentId || null,
            invoiceId: invoiceId || null,
            paymentId: paymentId || null,
            walletId: walletId || null,
            eventType,
            category,
            channel,
            recipient,
            subject: rendered.subject || null,
            title: rendered.title,
            body: rendered.body,
            status: FinNotificationStatus.PENDING,
            idempotencyKey,
            metadata: {
              reference,
              amount: params.amount,
              walletBalance: params.walletBalance,
            },
          },
        });

        // Dispatch via adapter
        let deliveryResult;
        if (channel === FinNotificationChannel.EMAIL) {
          deliveryResult = await this.emailAdapter.send({
            notificationId: notification.id,
            recipient,
            subject: rendered.subject,
            title: rendered.title,
            body: rendered.body,
          });
        } else if (channel === FinNotificationChannel.WHATSAPP) {
          deliveryResult = await this.whatsAppAdapter.send({
            notificationId: notification.id,
            recipient,
            title: rendered.title,
            body: rendered.body,
          });
        }

        // Update record with provider acceptance / status
        if (deliveryResult) {
          const updated = await this.prisma.finNotification.update({
            where: { id: notification.id },
            data: {
              status: deliveryResult.status,
              provider: deliveryResult.provider,
              providerMessageId: deliveryResult.providerMessageId,
              providerResponse: deliveryResult.providerResponse || null,
              failureReason: deliveryResult.failureReason || null,
              sentAt: deliveryResult.success ? new Date() : null,
              failedAt: !deliveryResult.success ? new Date() : null,
            },
          });
          results.push(updated);
        } else {
          results.push(notification);
        }
      }

      return results;
    } catch (err: any) {
      // Non-blocking: log error and never let notification failure throw into caller
      this.logger.error(`[FinanceNotifications] Exception during dispatch: ${err.message}`, err.stack);
      return [];
    }
  }

  /**
   * Bounded retry logic for failed notifications.
   */
  async retryNotification(
    notificationId: string,
    options?: { fromClaimedScheduler?: boolean },
  ) {
    const notification = await this.prisma.finNotification.findUnique({
      where: { id: notificationId },
    });
    if (!notification) throw new NotFoundException(`Notification ${notificationId} not found`);

    const isAllowedStatus =
      notification.status === FinNotificationStatus.FAILED ||
      notification.status === FinNotificationStatus.RETRYING ||
      (options?.fromClaimedScheduler === true && notification.status === FinNotificationStatus.PROCESSING);

    if (!isAllowedStatus) {
      throw new BadRequestException(`Notification is in ${notification.status} status and cannot be retried`);
    }

    if (notification.retryCount >= notification.maxRetries) {
      throw new BadRequestException(`Maximum retry limit of ${notification.maxRetries} has been reached`);
    }

    const nextRetry = notification.retryCount + 1;

    let deliveryResult;
    if (notification.channel === FinNotificationChannel.EMAIL) {
      deliveryResult = await this.emailAdapter.send({
        notificationId: notification.id,
        recipient: notification.recipient,
        subject: notification.subject || undefined,
        title: notification.title,
        body: notification.body,
      });
    } else if (notification.channel === FinNotificationChannel.WHATSAPP) {
      deliveryResult = await this.whatsAppAdapter.send({
        notificationId: notification.id,
        recipient: notification.recipient,
        title: notification.title,
        body: notification.body,
      });
    }

    return this.prisma.finNotification.update({
      where: { id: notificationId },
      data: {
        retryCount: nextRetry,
        status: deliveryResult?.status || FinNotificationStatus.FAILED,
        provider: deliveryResult?.provider || notification.provider,
        providerMessageId: deliveryResult?.providerMessageId || notification.providerMessageId,
        providerResponse: deliveryResult?.providerResponse || null,
        failureReason: deliveryResult?.failureReason || null,
        sentAt: deliveryResult?.success ? new Date() : notification.sentAt,
        failedAt: !deliveryResult?.success ? new Date() : null,
      },
    });
  }

  /**
   * Trigger upcoming invoice reminders (due in X days).
   * Strictly filters out fully settled (PAID), CANCELLED or VOIDED invoices.
   */
  async triggerUpcomingInvoiceReminders(schoolId: string, daysThreshold = 3) {
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: { tenantId: true },
    });
    if (!school) throw new NotFoundException(`School ${schoolId} not found`);

    const now = new Date();
    const targetDate = new Date(now.getTime() + daysThreshold * 24 * 60 * 60 * 1000);

    // Find eligible invoices: ISSUED or PARTIALLY_PAID, balance > 0, dueDate between now and targetDate
    const invoices = await this.prisma.finInvoice.findMany({
      where: {
        schoolId,
        status: { in: [FinInvoiceStatus.ISSUED, FinInvoiceStatus.PARTIALLY_PAID] },
        balanceRemaining: { gt: 0 },
        dueDate: { lte: targetDate, gte: now },
      },
      include: {
        student: {
          include: {
            guardians: {
              include: { guardian: true },
            },
          },
        },
      },
    });

    const sentNotifications = [];
    const cycleDate = now.toISOString().slice(0, 10);

    for (const inv of invoices) {
      const activeGuardians = inv.student.guardians.map((sg: any) => sg.guardian);
      for (const guardian of activeGuardians) {
        const notifs = await this.dispatchNotification({
          tenantId: school.tenantId,
          schoolId,
          guardianId: guardian.id,
          studentId: inv.studentId,
          invoiceId: inv.id,
          eventType: FinNotificationEventType.INVOICE_DUE_REMINDER,
          category: FinNotificationCategory.INVOICE_REMINDERS,
          reference: `${inv.invoiceNumber}:${cycleDate}`,
          amount: Number(inv.balanceRemaining),
          invoiceNumber: inv.invoiceNumber,
          dueDate: inv.dueDate,
        });
        sentNotifications.push(...notifs);
      }
    }

    const newlyDispatched = sentNotifications.filter((n: any) => !n.isSuppressedDuplicate);

    return {
      success: true,
      eligibleInvoicesCount: invoices.length,
      dispatchedCount: newlyDispatched.length,
      suppressedCount: sentNotifications.length - newlyDispatched.length,
      notifications: sentNotifications,
    };
  }

  /**
   * Trigger overdue invoice reminders.
   * Strictly ignores paid/cancelled invoices.
   */
  async triggerOverdueInvoiceReminders(schoolId: string, minDaysOverdue = 1) {
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: { tenantId: true },
    });
    if (!school) throw new NotFoundException(`School ${schoolId} not found`);

    const overdueThreshold = new Date(Date.now() - minDaysOverdue * 24 * 60 * 60 * 1000);

    const invoices = await this.prisma.finInvoice.findMany({
      where: {
        schoolId,
        status: { in: [FinInvoiceStatus.ISSUED, FinInvoiceStatus.PARTIALLY_PAID] },
        balanceRemaining: { gt: 0 },
        dueDate: { lt: overdueThreshold },
      },
      include: {
        student: {
          include: {
            guardians: {
              include: { guardian: true },
            },
          },
        },
      },
    });

    const sentNotifications = [];
    const cycleDate = new Date().toISOString().slice(0, 10);

    for (const inv of invoices) {
      const activeGuardians = inv.student.guardians.map((sg: any) => sg.guardian);
      for (const guardian of activeGuardians) {
        const notifs = await this.dispatchNotification({
          tenantId: school.tenantId,
          schoolId,
          guardianId: guardian.id,
          studentId: inv.studentId,
          invoiceId: inv.id,
          eventType: FinNotificationEventType.INVOICE_OVERDUE_REMINDER,
          category: FinNotificationCategory.INVOICE_REMINDERS,
          reference: `${inv.invoiceNumber}:${cycleDate}`,
          amount: Number(inv.balanceRemaining),
          invoiceNumber: inv.invoiceNumber,
          dueDate: inv.dueDate,
        });
        sentNotifications.push(...notifs);
      }
    }

    const newlyDispatched = sentNotifications.filter((n: any) => !n.isSuppressedDuplicate);

    return {
      success: true,
      overdueInvoicesCount: invoices.length,
      dispatchedCount: newlyDispatched.length,
      suppressedCount: sentNotifications.length - newlyDispatched.length,
      notifications: sentNotifications,
    };
  }

  /**
   * Provider webhook delivery callback (WhatsApp & SendGrid / Email).
   * Updates state from SENT -> DELIVERED or FAILED.
   * Includes replay protection and guards against out-of-order regressions.
   */
  async handleDeliveryWebhook(
    provider: string,
    bodyOrMessageId: any,
    payloadRawOrStatus?: string | Buffer,
    signatureOrPayloadRaw?: string | Buffer,
    sigOrTimestamp?: string,
    optionalTimestamp?: string
  ) {
    let events: any[] = [];
    let payloadRaw: string | Buffer = '';
    let signature = '';
    let timestamp = '';

    if (typeof bodyOrMessageId === 'string' && typeof payloadRawOrStatus === 'string' && !Array.isArray(bodyOrMessageId)) {
      // Legacy signature: (provider, messageId, status, payloadRaw, signature)
      const messageId = bodyOrMessageId;
      const status = payloadRawOrStatus;
      payloadRaw = signatureOrPayloadRaw || '';
      signature = sigOrTimestamp || '';
      events = [{ messageId, status }];
    } else {
      // Modern signature: (provider, body, payloadRaw, signature, timestamp)
      const body = bodyOrMessageId;
      payloadRaw = payloadRawOrStatus || '';
      signature = typeof signatureOrPayloadRaw === 'string' ? signatureOrPayloadRaw : '';
      timestamp = sigOrTimestamp || optionalTimestamp || '';
      events = Array.isArray(body) ? body : [body];
    }

    // 1. Authenticate Provider Signature
    if (provider.toLowerCase().includes('whatsapp')) {
      const payloadStr = Buffer.isBuffer(payloadRaw) ? payloadRaw.toString('utf8') : payloadRaw;
      if (signature && !this.whatsAppAdapter.verifyWebhookSignature(payloadStr, signature)) {
        throw new ForbiddenException('Invalid WhatsApp webhook signature');
      }
    } else if (provider.toLowerCase().includes('email') || provider.toLowerCase().includes('sendgrid')) {
      const isSendGrid = provider.toLowerCase().includes('sendgrid') || !!timestamp;
      const sendGridKeyConfigured = !!(process.env.SENDGRID_WEBHOOK_PUBLIC_KEY || process.env.SENDGRID_WEBHOOK_VERIFY_KEY);

      if (isSendGrid) {
        // SendGrid ECDSA Verification: Enforce mandatory signature and timestamp when key is configured or signature is presented
        if (sendGridKeyConfigured || signature || timestamp) {
          if (!signature || !timestamp) {
            throw new ForbiddenException('Missing required SendGrid webhook signature or timestamp');
          }
          const isValid = this.emailAdapter.verifySendGridWebhookSignature(payloadRaw, signature, timestamp);
          if (!isValid) {
            throw new ForbiddenException('Invalid Email/SendGrid webhook signature');
          }
        }
      } else if (signature) {
        if (!this.emailAdapter.verifyWebhookSignature(payloadRaw, signature)) {
          throw new ForbiddenException('Invalid Email webhook signature');
        }
      }
    }

    const processedResults = [];

    for (const ev of events) {
      // Support SendGrid sg_message_id, Meta WAMID, or standard messageId / id
      let rawMsgId = ev.sg_message_id || ev.messageId || ev.id || ev.entry?.[0]?.changes?.[0]?.value?.statuses?.[0]?.id;
      if (!rawMsgId) continue;

      const rawStatus = String(ev.event || ev.status || ev.entry?.[0]?.changes?.[0]?.value?.statuses?.[0]?.status || '').toUpperCase();
      const isDelivered = rawStatus === 'DELIVERED';
      const isFailed = rawStatus === 'FAILED' || rawStatus === 'UNDELIVERED' || rawStatus === 'BOUNCE' || rawStatus === 'DROPPED' || rawStatus === 'BLOCKED';

      let notification = await this.prisma.finNotification.findFirst({
        where: { providerMessageId: rawMsgId },
      });

      if (!notification && ev.sg_message_id) {
        const sgBaseId = String(ev.sg_message_id).split('.')[0];
        notification = await this.prisma.finNotification.findFirst({
          where: { providerMessageId: sgBaseId },
        });
      }

      if (!notification) {
        this.logger.warn(`[FinanceNotifications] Webhook received for unknown messageId: ${rawMsgId}`);
        processedResults.push({ messageId: rawMsgId, success: false, reason: 'Message not found' });
        continue;
      }

      // Replay protection: already DELIVERED is terminal
      if (notification.status === FinNotificationStatus.DELIVERED) {
        this.logger.log(`[FinanceNotifications] Webhook replay ignored for already DELIVERED message: ${rawMsgId}`);
        processedResults.push({ messageId: rawMsgId, success: true, duplicate: true, status: FinNotificationStatus.DELIVERED, notification });
        continue;
      }

      // Out-of-order check: do not regress state if incoming is an older intermediate status like PROCESSED, SENT or QUEUED
      if (!isDelivered && !isFailed) {
        processedResults.push({ messageId: rawMsgId, success: true, status: notification.status, notification });
        continue;
      }

      const updated = await this.prisma.finNotification.update({
        where: { id: notification.id },
        data: {
          status: isDelivered ? FinNotificationStatus.DELIVERED : FinNotificationStatus.FAILED,
          deliveredAt: isDelivered ? new Date() : notification.deliveredAt,
          failedAt: isFailed ? new Date() : notification.failedAt,
          failureReason: isFailed ? (ev.reason || ev.response || 'Delivery failure reported by provider') : notification.failureReason,
        },
      });

      processedResults.push({ messageId: rawMsgId, success: true, status: updated.status, notification: updated });
    }

    const firstResult = processedResults[0] || {};
    return {
      ...firstResult,
      success: true,
      processedCount: processedResults.length,
    };
  }

  /**
   * Guardian query: strictly scoped to authenticated guardian's history.
   */
  async getGuardianNotifications(userId: string, query: QueryGuardianNotificationsDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, phone: true },
    });
    if (!user) throw new NotFoundException('User identity not found');

    const guardian = await this.prisma.guardian.findFirst({
      where: {
        OR: [
          ...(user.email ? [{ email: user.email }] : []),
          ...(user.phone ? [{ phone: user.phone }] : []),
        ],
      },
    });

    if (!guardian) {
      throw new ForbiddenException('No verified guardian profile found');
    }

    const where: any = {
      guardianId: guardian.id,
      schoolId: query.schoolId,
      ...(query.channel && { channel: query.channel }),
      ...(query.eventType && { eventType: query.eventType }),
      ...(query.status && { status: query.status }),
    };

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [total, data] = await Promise.all([
      this.prisma.finNotification.count({ where }),
      this.prisma.finNotification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    return {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      data,
    };
  }

  /**
   * Guardian single notification retrieval with IDOR lock.
   */
  async getGuardianNotificationDetails(userId: string, schoolId: string, notificationId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, phone: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const guardian = await this.prisma.guardian.findFirst({
      where: {
        OR: [
          ...(user.email ? [{ email: user.email }] : []),
          ...(user.phone ? [{ phone: user.phone }] : []),
        ],
      },
    });

    if (!guardian) throw new ForbiddenException('Guardian profile not found');

    const notification = await this.prisma.finNotification.findFirst({
      where: {
        id: notificationId,
        schoolId,
        guardianId: guardian.id,
      },
    });

    if (!notification) {
      throw new NotFoundException(`Notification ${notificationId} not found or access denied`);
    }

    return notification;
  }

  private deriveCategory(eventType: FinNotificationEventType): FinNotificationCategory {
    switch (eventType) {
      case FinNotificationEventType.PAYMENT_SUCCESS:
      case FinNotificationEventType.PAYMENT_FAILED:
      case FinNotificationEventType.PAYMENT_ABANDONED:
      case FinNotificationEventType.RECEIPT_AVAILABLE:
      case FinNotificationEventType.REFUND_COMPLETED:
        return FinNotificationCategory.TRANSACTIONAL_PAYMENTS;

      case FinNotificationEventType.WALLET_TOPUP_SUCCESS:
      case FinNotificationEventType.WALLET_SPEND_SUCCESS:
      case FinNotificationEventType.WALLET_REFUND_CREDIT:
      case FinNotificationEventType.WALLET_REVERSAL:
        return FinNotificationCategory.WALLET_ALERTS;

      case FinNotificationEventType.INVOICE_DUE_REMINDER:
      case FinNotificationEventType.INVOICE_OVERDUE_REMINDER:
        return FinNotificationCategory.INVOICE_REMINDERS;

      default:
        return FinNotificationCategory.GENERAL_ANNOUNCEMENTS;
    }
  }
}
