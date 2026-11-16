-- CreateEnum
CREATE TYPE "FinNotificationEventType" AS ENUM (
    'PAYMENT_SUCCESS',
    'PAYMENT_FAILED',
    'PAYMENT_ABANDONED',
    'WALLET_TOPUP_SUCCESS',
    'WALLET_SPEND_SUCCESS',
    'WALLET_REFUND_CREDIT',
    'WALLET_REVERSAL',
    'REFUND_COMPLETED',
    'RECEIPT_AVAILABLE',
    'INVOICE_DUE_REMINDER',
    'INVOICE_OVERDUE_REMINDER'
);

-- CreateEnum
CREATE TYPE "FinNotificationCategory" AS ENUM (
    'TRANSACTIONAL_PAYMENTS',
    'WALLET_ALERTS',
    'INVOICE_REMINDERS',
    'GENERAL_ANNOUNCEMENTS'
);

-- CreateEnum
CREATE TYPE "FinNotificationChannel" AS ENUM (
    'EMAIL',
    'WHATSAPP',
    'SMS'
);

-- CreateEnum
CREATE TYPE "FinNotificationStatus" AS ENUM (
    'PENDING',
    'PROCESSING',
    'SENT',
    'DELIVERED',
    'FAILED',
    'RETRYING'
);

-- CreateTable
CREATE TABLE "fin_notifications" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "guardianId" TEXT NOT NULL,
    "studentId" TEXT,
    "invoiceId" TEXT,
    "paymentId" TEXT,
    "walletId" TEXT,
    "eventType" "FinNotificationEventType" NOT NULL,
    "category" "FinNotificationCategory" NOT NULL DEFAULT 'TRANSACTIONAL_PAYMENTS',
    "channel" "FinNotificationChannel" NOT NULL,
    "recipient" TEXT NOT NULL,
    "subject" TEXT,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "FinNotificationStatus" NOT NULL DEFAULT 'PENDING',
    "idempotencyKey" TEXT NOT NULL,
    "provider" TEXT,
    "providerMessageId" TEXT,
    "providerResponse" JSONB,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "maxRetries" INTEGER NOT NULL DEFAULT 3,
    "failureReason" TEXT,
    "metadata" JSONB,
    "sentAt" TIMESTAMPTZ(3),
    "deliveredAt" TIMESTAMPTZ(3),
    "failedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fin_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fin_guardian_notification_preferences" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "guardianId" TEXT NOT NULL,
    "userId" TEXT,
    "emailEnabled" BOOLEAN NOT NULL DEFAULT true,
    "whatsappEnabled" BOOLEAN NOT NULL DEFAULT true,
    "smsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "notifyPaymentSuccess" BOOLEAN NOT NULL DEFAULT true,
    "notifyWalletActivity" BOOLEAN NOT NULL DEFAULT true,
    "notifyInvoiceReminders" BOOLEAN NOT NULL DEFAULT true,
    "notifyMarketing" BOOLEAN NOT NULL DEFAULT false,
    "preferredPhone" TEXT,
    "preferredEmail" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fin_guardian_notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fin_notification_templates" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT,
    "eventType" "FinNotificationEventType" NOT NULL,
    "channel" "FinNotificationChannel" NOT NULL,
    "subjectTemplate" TEXT,
    "bodyTemplate" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fin_notification_templates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fin_notifications_idempotencyKey_key" ON "fin_notifications"("idempotencyKey");

-- CreateIndex
CREATE INDEX "fin_notifications_tenantId_schoolId_idx" ON "fin_notifications"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_notifications_guardianId_idx" ON "fin_notifications"("guardianId");

-- CreateIndex
CREATE INDEX "fin_notifications_studentId_idx" ON "fin_notifications"("studentId");

-- CreateIndex
CREATE INDEX "fin_notifications_invoiceId_idx" ON "fin_notifications"("invoiceId");

-- CreateIndex
CREATE INDEX "fin_notifications_status_idx" ON "fin_notifications"("status");

-- CreateIndex
CREATE INDEX "fin_notifications_eventType_idx" ON "fin_notifications"("eventType");

-- CreateIndex
CREATE INDEX "fin_notifications_createdAt_idx" ON "fin_notifications"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "fin_guardian_notification_preferences_guardianId_schoolId_key" ON "fin_guardian_notification_preferences"("guardianId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_guardian_notification_preferences_tenantId_schoolId_idx" ON "fin_guardian_notification_preferences"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_guardian_notification_preferences_userId_idx" ON "fin_guardian_notification_preferences"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "fin_notification_templates_tenantId_schoolId_eventType_chan_key" ON "fin_notification_templates"("tenantId", "schoolId", "eventType", "channel");

-- CreateIndex
CREATE INDEX "fin_notification_templates_tenantId_schoolId_idx" ON "fin_notification_templates"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_notification_templates_eventType_channel_idx" ON "fin_notification_templates"("eventType", "channel");

-- AddForeignKey
ALTER TABLE "fin_notifications" ADD CONSTRAINT "fin_notifications_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_notifications" ADD CONSTRAINT "fin_notifications_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_notifications" ADD CONSTRAINT "fin_notifications_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "guardians"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_notifications" ADD CONSTRAINT "fin_notifications_tenantId_schoolId_studentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_notifications" ADD CONSTRAINT "fin_notifications_tenantId_schoolId_invoiceId_fkey" FOREIGN KEY ("tenantId", "schoolId", "invoiceId") REFERENCES "fin_invoices"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_notifications" ADD CONSTRAINT "fin_notifications_tenantId_schoolId_paymentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "paymentId") REFERENCES "fin_payments"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_notifications" ADD CONSTRAINT "fin_notifications_tenantId_schoolId_walletId_fkey" FOREIGN KEY ("tenantId", "schoolId", "walletId") REFERENCES "fin_family_wallets"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_guardian_notification_preferences" ADD CONSTRAINT "fin_guardian_notification_preferences_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_guardian_notification_preferences" ADD CONSTRAINT "fin_guardian_notification_preferences_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_guardian_notification_preferences" ADD CONSTRAINT "fin_guardian_notification_preferences_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "guardians"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_notification_templates" ADD CONSTRAINT "fin_notification_templates_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_notification_templates" ADD CONSTRAINT "fin_notification_templates_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
