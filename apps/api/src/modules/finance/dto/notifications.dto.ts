import { IsString, IsNotEmpty, IsOptional, IsBoolean, IsEnum, IsNumber, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import {
  FinNotificationEventType,
  FinNotificationChannel,
  FinNotificationStatus,
  FinNotificationCategory,
} from '@schoolos/database';

export class UpdateGuardianPreferencesDto {
  @IsOptional()
  @IsString()
  schoolId?: string;

  @IsOptional()
  @IsBoolean()
  emailEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  whatsappEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  smsEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyPaymentSuccess?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyWalletActivity?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyInvoiceReminders?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyMarketing?: boolean;

  @IsOptional()
  @IsString()
  preferredPhone?: string;

  @IsOptional()
  @IsString()
  preferredEmail?: string;
}

export class QueryGuardianNotificationsDto {
  @IsNotEmpty()
  @IsString()
  schoolId!: string;

  @IsOptional()
  @IsEnum(FinNotificationChannel)
  channel?: FinNotificationChannel;

  @IsOptional()
  @IsEnum(FinNotificationEventType)
  eventType?: FinNotificationEventType;

  @IsOptional()
  @IsEnum(FinNotificationStatus)
  status?: FinNotificationStatus;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

export class TriggerRemindersDto {
  @IsNotEmpty()
  @IsString()
  schoolId!: string;

  @IsNotEmpty()
  @IsEnum(['UPCOMING', 'OVERDUE'])
  type!: 'UPCOMING' | 'OVERDUE';

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  daysThreshold?: number = 3;
}

export class WebhookDeliveryDto {
  @IsNotEmpty()
  @IsString()
  messageId!: string;

  @IsNotEmpty()
  @IsString()
  status!: string;

  @IsOptional()
  error?: string;

  @IsOptional()
  timestamp?: string;
}
