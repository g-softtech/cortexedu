import { FinNotificationChannel, FinNotificationStatus } from '@schoolos/database';

export interface ChannelDeliveryResult {
  success: boolean;
  status: FinNotificationStatus;
  provider: string;
  providerMessageId: string;
  providerResponse?: any;
  failureReason?: string;
  isRetryable?: boolean;
}

export interface NotificationPayload {
  notificationId: string;
  recipient: string;
  subject?: string;
  title: string;
  body: string;
  metadata?: Record<string, any>;
}

export interface ChannelAdapter {
  readonly channel: FinNotificationChannel;
  send(payload: NotificationPayload): Promise<ChannelDeliveryResult>;
  verifyWebhookSignature(payload: string, signature: string, secret?: string): boolean;
}
