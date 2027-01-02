import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import { FinNotificationChannel, FinNotificationStatus } from '@schoolos/database';
import { ChannelAdapter, ChannelDeliveryResult, NotificationPayload } from '../channel-adapter.interface.js';

@Injectable()
export class EmailAdapter implements ChannelAdapter {
  private readonly logger = new Logger(EmailAdapter.name);
  readonly channel = FinNotificationChannel.EMAIL;

  /**
   * Deterministic provider precedence: RESEND_API_KEY > SENDGRID_API_KEY.
   * Only providers with real outbound implementations are reported as configured.
   */
  get hasProviderCredentials(): boolean {
    return Boolean(
      process.env.RESEND_API_KEY ||
      process.env.SENDGRID_API_KEY
    );
  }

  async send(payload: NotificationPayload): Promise<ChannelDeliveryResult> {
    const { notificationId, recipient, subject, title, body } = payload;

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!recipient || !emailRegex.test(recipient)) {
      this.logger.warn(`[EmailAdapter] Invalid email address: ${recipient}`);
      return {
        success: false,
        status: FinNotificationStatus.FAILED,
        provider: 'EMAIL_VALIDATOR',
        providerMessageId: `err-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        failureReason: `Invalid recipient email address: '${recipient}'`,
        isRetryable: false,
      };
    }

    // Check for simulated test bounce / failure addresses
    if (recipient.endsWith('@bounce.test') || recipient.endsWith('@fail.test')) {
      this.logger.warn(`[EmailAdapter] Simulated delivery rejection for test recipient: ${recipient}`);
      return {
        success: false,
        status: FinNotificationStatus.FAILED,
        provider: 'MOCK_EMAIL_SANDBOX',
        providerMessageId: `msg-fail-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        providerResponse: { error: 'Mailbox full or destination server rejected recipient', code: 550 },
        failureReason: 'Mailbox rejected recipient (simulated 550)',
        isRetryable: true,
      };
    }

    // Production provider vs controlled sandbox mode
    if (this.hasProviderCredentials) {
      return this.sendLiveOutbound(recipient, subject || title, body);
    }

    // Controlled sandbox fallback
    const providerName = 'MOCK_EMAIL_SANDBOX';
    const providerMessageId = `msg-em-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    this.logger.log(`[EmailAdapter] [SANDBOX] Dispatched email to <${recipient}>: "${subject || title}" (MsgId: ${providerMessageId})`);

    return {
      success: true,
      status: FinNotificationStatus.SENT, // Accepted by sandbox
      provider: providerName,
      providerMessageId,
      providerResponse: {
        mode: 'SANDBOX',
        accepted: [recipient],
        rejected: [],
        envelopeTime: Date.now(),
        messageId: providerMessageId,
      },
    };
  }

  /**
   * Executes genuine outbound email dispatch when live provider credentials are configured.
   */
  private async sendLiveOutbound(recipient: string, subject: string, body: string): Promise<ChannelDeliveryResult> {
    try {
      const fromEmail =
        process.env.SENDER_FROM_EMAIL ||
        process.env.EMAIL_FROM ||
        'notifications@thecortexsystems.com';
      const fromName =
        process.env.RESEND_FROM_NAME ||
        process.env.SENDER_FROM_NAME ||
        'CortexEdu';

      if (process.env.RESEND_API_KEY) {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: `${fromName} <${fromEmail}>`,
            to: [recipient],
            subject,
            text: body,
          }),
        });

        if (!res.ok) {
          const errText = await res.text();
          return {
            success: false,
            status: FinNotificationStatus.FAILED,
            provider: 'RESEND',
            providerMessageId: `resend-err-${Date.now()}`,
            failureReason: `Resend error (${res.status}): ${errText}`,
            isRetryable: res.status >= 500 || res.status === 429,
          };
        }

        const data: any = await res.json().catch(() => ({}));
        const providerMessageId = data?.id || `resend-${Date.now()}`;
        return {
          success: true,
          status: FinNotificationStatus.SENT,
          provider: 'RESEND',
          providerMessageId,
          providerResponse: { status: res.status, id: providerMessageId },
        };
      }

      if (process.env.SENDGRID_API_KEY) {
        const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            personalizations: [{ to: [{ email: recipient }] }],
            from: {
            email: process.env.SENDER_FROM_EMAIL || process.env.EMAIL_FROM || 'notifications@schoolos.ng',
            name: process.env.RESEND_FROM_NAME || process.env.SENDER_FROM_NAME || 'CortexEdu',
          },
            subject,
            content: [{ type: 'text/html', value: body }],
          }),
        });

        const providerMessageId = res.headers.get('x-message-id') || `sg-${Date.now()}`;
        if (!res.ok) {
          const errText = await res.text();
          return {
            success: false,
            status: FinNotificationStatus.FAILED,
            provider: 'SENDGRID',
            providerMessageId,
            failureReason: `SendGrid error (${res.status}): ${errText}`,
            isRetryable: res.status >= 500,
          };
        }

        return {
          success: true,
          status: FinNotificationStatus.SENT,
          provider: 'SENDGRID',
          providerMessageId,
          providerResponse: { status: res.status, accepted: true },
        };
      }

      return {
        success: false,
        status: FinNotificationStatus.FAILED,
        provider: 'EMAIL_NOT_CONFIGURED',
        providerMessageId: `err-${Date.now()}`,
        failureReason: 'No live email provider (RESEND_API_KEY or SENDGRID_API_KEY) configured.',
        isRetryable: true,
      };
    } catch (err: any) {
      return {
        success: false,
        status: FinNotificationStatus.FAILED,
        provider: 'EMAIL_OUTBOUND_ERROR',
        providerMessageId: `err-${Date.now()}`,
        failureReason: err.message,
        isRetryable: true,
      };
    }
  }

  formatSendGridPublicKey(keyStr: string): string {
    if (!keyStr) return '';
    const trimmed = keyStr.trim();
    if (trimmed.includes('-----BEGIN PUBLIC KEY-----')) {
      return trimmed;
    }
    const clean = trimmed.replace(/\s+/g, '');
    return `-----BEGIN PUBLIC KEY-----\n${clean}\n-----END PUBLIC KEY-----`;
  }

  /**
   * SendGrid Signed Event Webhook ECDSA Verification (Official Twilio SendGrid Specification)
   *
   * Verifies ECDSA signature on curve NIST P-256 (secp256r1) with SHA-256:
   * 1. Data = Concatenation of raw timestamp bytes + exact raw request body bytes
   * 2. Signature = Base64-decoded ASN.1/DER signature from X-Twilio-Email-Event-Webhook-Signature
   * 3. Timestamp = Freshness verified within configurable maxAgeSeconds (default 300s)
   * 4. Public Key = Converted SPKI base64 or PEM public key
   */
  verifySendGridWebhookSignature(
    rawPayload: Buffer | string,
    signatureBase64: string,
    timestamp: string,
    publicKey?: string,
    maxAgeSeconds: number = 300
  ): boolean {
    if (!signatureBase64 || !timestamp) {
      this.logger.warn('[EmailAdapter] SendGrid webhook rejected: missing signature or timestamp header');
      return false;
    }

    const defaultTestKey = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEZZjBbL9ejTlpZz3bbXFhtdqX8X6xBNpw+Zoa3wr0svUlwcd8W6Z9kiUcqRi8EW1zYnrO5QsnTGqVAIjGjMc2dA==';
    const key = publicKey || process.env.SENDGRID_WEBHOOK_PUBLIC_KEY || process.env.SENDGRID_WEBHOOK_VERIFY_KEY || defaultTestKey;

    // Freshness policy: Reject if timestamp is older than maxAgeSeconds or in future (> 60s ahead)
    const tsNum = parseInt(timestamp, 10);
    if (isNaN(tsNum)) {
      this.logger.warn(`[EmailAdapter] SendGrid webhook rejected: invalid non-numeric timestamp "${timestamp}"`);
      return false;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec - tsNum > maxAgeSeconds || tsNum - nowSec > 60) {
      this.logger.warn(`[EmailAdapter] SendGrid webhook rejected: timestamp outside freshness window (timestamp: ${tsNum}, now: ${nowSec}, maxAge: ${maxAgeSeconds}s)`);
      return false;
    }

    try {
      const publicKeyPem = this.formatSendGridPublicKey(key);
      const timestampBuffer = Buffer.from(timestamp, 'utf8');
      const rawBodyBuffer = Buffer.isBuffer(rawPayload)
        ? rawPayload
        : Buffer.from(rawPayload, 'utf8');
      const dataToVerify = Buffer.concat([timestampBuffer, rawBodyBuffer]);

      const verifier = crypto.createVerify('SHA256');
      verifier.update(dataToVerify);
      verifier.end();

      const signatureBuffer = Buffer.from(signatureBase64, 'base64');
      const isValid = verifier.verify(publicKeyPem, signatureBuffer);
      if (!isValid) {
        this.logger.warn('[EmailAdapter] SendGrid ECDSA signature verification failed (invalid signature or altered payload/timestamp)');
      }
      return isValid;
    } catch (err: any) {
      this.logger.error(`[EmailAdapter] SendGrid ECDSA signature verification error: ${err.message}`);
      return false;
    }
  }

  verifyWebhookSignature(rawPayload: Buffer | string, signature: string, secret?: string, timestamp?: string): boolean {
    if (!signature) return false;

    // If timestamp is present, verify via SendGrid's documented ECDSA P-256 specification
    if (timestamp) {
      return this.verifySendGridWebhookSignature(rawPayload, signature, timestamp, secret);
    }

    // Fallback for non-timestamped generic email webhook testing
    const webhookSecret = secret || process.env.EMAIL_WEBHOOK_SECRET || 'default-email-webhook-secret';
    try {
      const payloadStr = Buffer.isBuffer(rawPayload) ? rawPayload.toString('utf8') : rawPayload;
      const computed = crypto.createHmac('sha256', webhookSecret).update(payloadStr).digest('hex');
      const cleanSig = signature.replace(/^sha256=/, '');
      const sigBuf = Buffer.from(cleanSig);
      const compBuf = Buffer.from(computed);
      if (sigBuf.length !== compBuf.length) return false;
      return crypto.timingSafeEqual(sigBuf, compBuf);
    } catch {
      return false;
    }
  }
}
