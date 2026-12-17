import { Injectable, Logger } from "@nestjs/common";
import * as crypto from "crypto";

export type TransactionalEmailStatus = "SENT" | "FAILED" | "MANUAL_ONLY";

export interface TransactionalEmailPayload {
  recipient: string;
  recipientName?: string;
  subject: string;
  text: string;
  html?: string;
}

export interface TransactionalEmailResult {
  success: boolean;
  deliveryStatus: TransactionalEmailStatus;
  provider: string;
  providerMessageId: string | null;
  failureReason: string | null;
}

@Injectable()
export class TransactionalEmailService {
  private readonly logger = new Logger(TransactionalEmailService.name);

  get resendApiKey(): string {
    return (process.env.RESEND_API_KEY || "").trim();
  }

  get resendFromEmail(): string {
    return (process.env.RESEND_FROM_EMAIL || process.env.EMAIL_FROM || "").trim();
  }

  get resendFromName(): string {
    return (process.env.RESEND_FROM_NAME || "CortexEdu").trim() || "CortexEdu";
  }

  get hasResendConfigured(): boolean {
    return Boolean(this.resendApiKey && this.resendFromEmail);
  }

  get requestTimeoutMs(): number {
    const parsed = Number(process.env.RESEND_TIMEOUT_MS || "10000");
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 10000;
  }

  /**
   * Sends a transactional email via Resend REST API (only live provider),
   * or returns MANUAL_ONLY when Resend is not configured.
   * Never logs email bodies, HTML, or raw activation tokens.
   */
  async send(payload: TransactionalEmailPayload): Promise<TransactionalEmailResult> {
    const recipient = (payload.recipient || "").trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!recipient || !emailRegex.test(recipient)) {
      this.logger.warn(`[TransactionalEmail] Rejected invalid recipient address.`);
      return {
        success: false,
        deliveryStatus: "FAILED",
        provider: "EMAIL_VALIDATOR",
        providerMessageId: null,
        failureReason: `Invalid recipient email address.`,
      };
    }

    // Controlled test bounce / failure simulation
    if (recipient.endsWith("@bounce.test") || recipient.endsWith("@fail.test")) {
      this.logger.warn(`[TransactionalEmail] Simulated delivery rejection for <${recipient}>`);
      return {
        success: false,
        deliveryStatus: "FAILED",
        provider: "MOCK_EMAIL_SANDBOX",
        providerMessageId: `msg-fail-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
        failureReason: "Mailbox rejected recipient (simulated 550)",
      };
    }

    // Primary & Only Live Provider: Resend REST API
    if (this.hasResendConfigured) {
      return this.sendViaResend(payload, recipient);
    }

    // Unconfigured: do NOT report SENT
    const msgId = `manual-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    this.logger.log(
      `[TransactionalEmail] Resend is not configured; manual fallback required for <${recipient}>.`
    );
    return {
      success: true,
      deliveryStatus: "MANUAL_ONLY",
      provider: "MANUAL_LINK_ONLY",
      providerMessageId: msgId,
      failureReason: null,
    };
  }

  private async sendViaResend(
    payload: TransactionalEmailPayload,
    recipient: string
  ): Promise<TransactionalEmailResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);

    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${this.resendApiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          from: `${this.resendFromName} <${this.resendFromEmail}>`,
          to: [recipient],
          subject: payload.subject,
          text: payload.text,
          ...(payload.html ? { html: payload.html } : {}),
        }),
      });

      const rawText = await response.text().catch(() => "");
      let parsed: any = null;
      try {
        parsed = rawText ? JSON.parse(rawText) : null;
      } catch {
        parsed = null;
      }

      if (!response.ok || !parsed?.id) {
        const reason =
          parsed?.message ||
          parsed?.error?.message ||
          `Resend API rejected message (HTTP ${response.status})`;
        this.logger.warn(
          `[TransactionalEmail] Resend delivery failed for <${recipient}>: HTTP ${response.status}`
        );
        return {
          success: false,
          deliveryStatus: "FAILED",
          provider: "RESEND",
          providerMessageId: parsed?.id || null,
          failureReason: String(reason).slice(0, 300),
        };
      }

      const providerMessageId = String(parsed.id);
      this.logger.log(
        `[TransactionalEmail] Resend accepted message for <${recipient}> (MsgId: ${providerMessageId})`
      );
      return {
        success: true,
        deliveryStatus: "SENT",
        provider: "RESEND",
        providerMessageId,
        failureReason: null,
      };
    } catch (err: any) {
      const isTimeout = err?.name === "AbortError";
      const reason = isTimeout
        ? `Resend API request timed out after ${this.requestTimeoutMs}ms.`
        : err?.message || "Resend API request failed.";
      this.logger.warn(
        `[TransactionalEmail] Resend ${isTimeout ? "timeout" : "network error"} for <${recipient}>: ${reason}`
      );
      return {
        success: false,
        deliveryStatus: "FAILED",
        provider: "RESEND",
        providerMessageId: null,
        failureReason: String(reason).slice(0, 300),
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
