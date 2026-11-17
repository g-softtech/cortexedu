-- CreateEnum
CREATE TYPE "FinPaymentMethodOwnershipType" AS ENUM ('SCHOOL_OWNED', 'PROPRIETOR_PERSONAL', 'DIRECTOR_PERSONAL');

-- CreateEnum
CREATE TYPE "FinPaymentMethodStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'REVOKED', 'EXPIRED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "FinPaymentMethodVerificationStatus" AS ENUM ('UNVERIFIED', 'TOKEN_RECORDED', 'VERIFIED', 'FAILED');

-- CreateEnum
CREATE TYPE "FinMandateCaptureMethod" AS ENUM ('ONLINE_CHECKOUT_AUTH', 'DIGITAL_CONSENT_FORM', 'BOARD_RESOLUTION', 'MANUAL_DIRECTOR_MANDATE');

-- CreateEnum
CREATE TYPE "FinPaymentMethodAuditAction" AS ENUM ('METHOD_REGISTERED', 'MANDATE_CONSENT_RECORDED', 'SCHOOL_AUTHORIZED', 'METHOD_ACTIVATED', 'METHOD_REPLACED', 'METHOD_REVOKED', 'ELIGIBILITY_CHANGED', 'TOKEN_ROTATED');

-- CreateTable
CREATE TABLE "fin_school_payment_methods" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "provider" "FinGatewayProvider" NOT NULL,
    "ownershipType" "FinPaymentMethodOwnershipType" NOT NULL,
    "cardholderName" TEXT NOT NULL,
    "cardholderEmail" TEXT,
    "cardholderPhone" TEXT,
    "cardholderRole" TEXT NOT NULL,
    "tokenEncrypted" TEXT NOT NULL,
    "keyId" TEXT NOT NULL DEFAULT 'primary',
    "maskedPan" TEXT,
    "last4" TEXT,
    "cardBrand" TEXT,
    "expiryMonth" INTEGER,
    "expiryYear" INTEGER,
    "status" "FinPaymentMethodStatus" NOT NULL DEFAULT 'ACTIVE',
    "verificationStatus" "FinPaymentMethodVerificationStatus" NOT NULL DEFAULT 'TOKEN_RECORDED',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isChargeEligible" BOOLEAN NOT NULL DEFAULT false,
    "replacesMethodId" TEXT,
    "replacedByMethodId" TEXT,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,
    "revokedByUserId" TEXT,
    "registeredByUserId" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_school_payment_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fin_school_payment_mandates" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "paymentMethodId" TEXT NOT NULL,
    "mandateReference" TEXT NOT NULL,
    "mandateVersion" INTEGER NOT NULL DEFAULT 1,
    "ownershipType" "FinPaymentMethodOwnershipType" NOT NULL,
    "termsVersion" TEXT NOT NULL DEFAULT '2026.1',
    "termsSnapshot" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'TERM_PLATFORM_FEE_FALLBACK',
    "captureMethod" "FinMandateCaptureMethod" NOT NULL DEFAULT 'DIGITAL_CONSENT_FORM',
    "termsAccepted" BOOLEAN NOT NULL DEFAULT true,
    "cardholderConsentedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cardholderConsentIp" TEXT,
    "cardholderConsentUserAgent" TEXT,
    "isSchoolAuthorized" BOOLEAN NOT NULL DEFAULT false,
    "schoolAuthorizedAt" TIMESTAMP(3),
    "schoolAuthorizerUserId" TEXT,
    "schoolAuthorizationReference" TEXT,
    "schoolAuthorizationDocumentRef" TEXT,
    "isRevoked" BOOLEAN NOT NULL DEFAULT false,
    "revokedAt" TIMESTAMP(3),
    "revocationReason" TEXT,
    "revokedByUserId" TEXT,
    "auditChecksum" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_school_payment_mandates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fin_payment_method_audit_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "paymentMethodId" TEXT NOT NULL,
    "action" "FinPaymentMethodAuditAction" NOT NULL,
    "performedByUserId" TEXT NOT NULL,
    "details" JSONB,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fin_payment_method_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fin_school_payment_methods_tenantId_schoolId_id_key" ON "fin_school_payment_methods"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE INDEX "fin_school_payment_methods_tenantId_schoolId_idx" ON "fin_school_payment_methods"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_school_payment_methods_schoolId_status_idx" ON "fin_school_payment_methods"("schoolId", "status");

-- CreateIndex
CREATE INDEX "fin_school_payment_methods_schoolId_isChargeEligible_idx" ON "fin_school_payment_methods"("schoolId", "isChargeEligible");

-- CreateIndex
CREATE INDEX "fin_school_payment_methods_provider_idx" ON "fin_school_payment_methods"("provider");

-- CreateIndex
CREATE UNIQUE INDEX "fin_school_payment_mandates_mandateReference_key" ON "fin_school_payment_mandates"("mandateReference");

-- CreateIndex
CREATE UNIQUE INDEX "fin_school_payment_mandates_tenantId_schoolId_id_key" ON "fin_school_payment_mandates"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE INDEX "fin_school_payment_mandates_tenantId_schoolId_idx" ON "fin_school_payment_mandates"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_school_payment_mandates_paymentMethodId_idx" ON "fin_school_payment_mandates"("paymentMethodId");

-- CreateIndex
CREATE INDEX "fin_payment_method_audit_logs_paymentMethodId_idx" ON "fin_payment_method_audit_logs"("paymentMethodId");

-- CreateIndex
CREATE INDEX "fin_payment_method_audit_logs_tenantId_schoolId_idx" ON "fin_payment_method_audit_logs"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_payment_method_audit_logs_action_idx" ON "fin_payment_method_audit_logs"("action");

-- AddForeignKey
ALTER TABLE "fin_school_payment_methods" ADD CONSTRAINT "fin_school_payment_methods_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_school_payment_methods" ADD CONSTRAINT "fin_school_payment_methods_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_school_payment_methods" ADD CONSTRAINT "fin_school_payment_methods_registeredByUserId_fkey" FOREIGN KEY ("registeredByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_school_payment_methods" ADD CONSTRAINT "fin_school_payment_methods_revokedByUserId_fkey" FOREIGN KEY ("revokedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_school_payment_mandates" ADD CONSTRAINT "fin_school_payment_mandates_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_school_payment_mandates" ADD CONSTRAINT "fin_school_payment_mandates_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_school_payment_mandates" ADD CONSTRAINT "fin_school_payment_mandates_paymentMethodId_fkey" FOREIGN KEY ("paymentMethodId") REFERENCES "fin_school_payment_methods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_school_payment_mandates" ADD CONSTRAINT "fin_school_payment_mandates_schoolAuthorizerUserId_fkey" FOREIGN KEY ("schoolAuthorizerUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_school_payment_mandates" ADD CONSTRAINT "fin_school_payment_mandates_revokedByUserId_fkey" FOREIGN KEY ("revokedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_payment_method_audit_logs" ADD CONSTRAINT "fin_payment_method_audit_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_payment_method_audit_logs" ADD CONSTRAINT "fin_payment_method_audit_logs_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_payment_method_audit_logs" ADD CONSTRAINT "fin_payment_method_audit_logs_paymentMethodId_fkey" FOREIGN KEY ("paymentMethodId") REFERENCES "fin_school_payment_methods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_payment_method_audit_logs" ADD CONSTRAINT "fin_payment_method_audit_logs_performedByUserId_fkey" FOREIGN KEY ("performedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
