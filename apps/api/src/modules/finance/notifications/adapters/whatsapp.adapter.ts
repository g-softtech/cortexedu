import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import { FinNotificationChannel, FinNotificationStatus } from '@schoolos/database';
import { ChannelAdapter, ChannelDeliveryResult, NotificationPayload } from '../channel-adapter.interface.js';

@Injectable()
export class WhatsAppAdapter implements ChannelAdapter {
  private readonly logger = new Logger(WhatsAppAdapter.name);
  readonly channel = FinNotificationChannel.WHATSAPP;

  get hasProviderCredentials(): boolean {
    return Boolean(
      process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
    );
  }

  /**
   * Normalizes Nigerian & International phone numbers into standard E.164 format.
   * e.g., "08031234567" -> "+2348031234567"
   * e.g., "2348031234567" -> "+2348031234567"
   */
  normalizePhoneNumber(phone: string): string | null {
    if (!phone) return null;
    const cleaned = phone.replace(/[\s\-\(\)]/g, '');
    if (/^\+234[789][01]\d{8}$/.test(cleaned)) {
      return cleaned;
    }
    if (/^234[789][01]\d{8}$/.test(cleaned)) {
      return `+${cleaned}`;
    }
    if (/^0[789][01]\d{8}$/.test(cleaned)) {
      return `+234${cleaned.slice(1)}`;
    }
    // Generic international E.164: + followed by 7 to 15 digits
    if (/^\+\d{7,15}$/.test(cleaned)) {
      return cleaned;
    }
    return null;
  }

  async send(payload: NotificationPayload): Promise<ChannelDeliveryResult> {
    const { notificationId, recipient, title, body } = payload;

    const normalizedRecipient = this.normalizePhoneNumber(recipient);
    if (!normalizedRecipient) {
      this.logger.warn(`[WhatsAppAdapter] Invalid phone number format: ${recipient}`);
      return {
        success: false,
        status: FinNotificationStatus.FAILED,
        provider: 'WHATSAPP_NUMBER_VALIDATOR',
        providerMessageId: `err-wa-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        failureReason: `Invalid recipient phone number: '${recipient}' (expected Nigerian or E.164 format)`,
        isRetryable: false,
      };
    }

    // Check for simulated failure numbers
    if (normalizedRecipient === '+2340000000000' || normalizedRecipient.endsWith('0000000')) {
      this.logger.warn(`[WhatsAppAdapter] Simulated delivery rejection for test phone: ${normalizedRecipient}`);
      return {
        success: false,
        status: FinNotificationStatus.FAILED,
        provider: 'MOCK_WHATSAPP_SANDBOX',
        providerMessageId: `msg-werr-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        providerResponse: { error: 'Recipient is not a valid WhatsApp user or opted out', code: 131026 },
        failureReason: 'Recipient not registered on WhatsApp (131026)',
        isRetryable: false,
      };
    }

    // Production provider vs controlled sandbox mode
    if (this.hasProviderCredentials) {
      return this.sendLiveOutbound(normalizedRecipient, title, body);
    }

    // Controlled sandbox fallback
    const providerName = 'MOCK_WHATSAPP_SANDBOX';
    const providerMessageId = `wamid.${Date.now()}.${crypto.randomBytes(8).toString('hex')}`;
    this.logger.log(`[WhatsAppAdapter] [SANDBOX] Sent WhatsApp message to ${normalizedRecipient}: "${title}" (WAMID: ${providerMessageId})`);

    return {
      success: true,
      status: FinNotificationStatus.SENT, // Accepted by sandbox
      provider: providerName,
      providerMessageId,
      providerResponse: {
        mode: 'SANDBOX',
        messaging_product: 'whatsapp',
        contacts: [{ input: normalizedRecipient, wa_id: normalizedRecipient.replace('+', '') }],
        messages: [{ id: providerMessageId }],
      },
    };
  }

  /**
   * Executes genuine outbound WhatsApp message via Meta Cloud API.
   */
  private async sendLiveOutbound(recipient: string, title: string, body: string): Promise<ChannelDeliveryResult> {
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID!;
    const apiToken = process.env.WHATSAPP_API_TOKEN!;
    const cleanRecipient = recipient.replace('+', '');

    try {
      const res = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: cleanRecipient,
          type: 'text',
          text: {
            preview_url: false,
            body: `*${title}*\n\n${body}`,
          },
        }),
      });

      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errorMsg = data?.error?.message || `HTTP ${res.status}`;
        const isRetryable = res.status >= 500 || data?.error?.code === 130429; // Rate limit
        return {
          success: false,
          status: FinNotificationStatus.FAILED,
          provider: 'META_WHATSAPP_CLOUD_API',
          providerMessageId: `err-wa-${Date.now()}`,
          failureReason: `Meta API error: ${errorMsg}`,
          providerResponse: data,
          isRetryable,
        };
      }

      const wamid = data?.messages?.[0]?.id || `wamid.${Date.now()}`;
      return {
        success: true,
        status: FinNotificationStatus.SENT,
        provider: 'META_WHATSAPP_CLOUD_API',
        providerMessageId: wamid,
        providerResponse: data,
      };
    } catch (err: any) {
      return {
        success: false,
        status: FinNotificationStatus.FAILED,
        provider: 'META_WHATSAPP_NETWORK_ERROR',
        providerMessageId: `err-wa-${Date.now()}`,
        failureReason: err.message,
        isRetryable: true,
      };
    }
  }

  verifyWebhookSignature(payload: string, signature: string, secret?: string): boolean {
    if (!signature) return false;
    const webhookSecret = secret || process.env.WHATSAPP_WEBHOOK_SECRET || 'default-whatsapp-webhook-secret';
    try {
      const expectedPrefix = 'sha256=';
      const actualHash = signature.startsWith(expectedPrefix) ? signature.slice(expectedPrefix.length) : signature;
      const computed = crypto.createHmac('sha256', webhookSecret).update(payload).digest('hex');
      const sigBuf = Buffer.from(actualHash);
      const compBuf = Buffer.from(computed);
      if (sigBuf.length !== compBuf.length) return false;
      return crypto.timingSafeEqual(sigBuf, compBuf);
    } catch {
      return false;
    }
  }
}
