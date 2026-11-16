-- CreateEnum
CREATE TYPE "FinGatewayProvider" AS ENUM ('PAYSTACK', 'MONNIFY');

-- CreateEnum
CREATE TYPE "FinGatewayTransactionStatus" AS ENUM ('INITIALIZED', 'PENDING', 'SUCCESS', 'FAILED', 'CANCELLED', 'REVERSED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "FinPlatformFeeStatus" AS ENUM ('ASSESSED', 'PARTIALLY_RECOVERED', 'FULLY_RECOVERED', 'INVOICED_DIRECT', 'CREDITED', 'CANCELLED');

-- CreateTable
CREATE TABLE "fin_gateway_configs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "provider" "FinGatewayProvider" NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT false,
    "isTestMode" BOOLEAN NOT NULL DEFAULT true,
    "publicKey" TEXT,
    "secretKeyEncrypted" TEXT,
    "webhookSecret" TEXT,
    "subaccountCode" TEXT,
    "feeBearer" TEXT NOT NULL DEFAULT 'CUSTOMER',
    "splitType" TEXT DEFAULT 'SINGLE_SUBACCOUNT',
    "virtualAccountEnabled" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_gateway_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fin_gateway_transactions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "campusId" TEXT,
    "provider" "FinGatewayProvider" NOT NULL,
    "reference" TEXT NOT NULL,
    "externalReference" TEXT,
    "paymentId" TEXT,
    "invoiceId" TEXT,
    "studentId" TEXT,
    "payerName" TEXT NOT NULL,
    "payerEmail" TEXT,
    "payerPhone" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "invoiceAmount" DECIMAL(12,2) NOT NULL,
    "gatewayFee" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "platformFee" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "netSchoolAmount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "status" "FinGatewayTransactionStatus" NOT NULL DEFAULT 'INITIALIZED',
    "checkoutUrl" TEXT,
    "paidAt" TIMESTAMP(3),
    "settledAt" TIMESTAMP(3),
    "settlementBatchId" TEXT,
    "rawWebhookPayload" JSONB,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_gateway_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fin_platform_commercial_policies" (
    "id" TEXT NOT NULL,
    "policyVersion" INTEGER NOT NULL,
    "feePerStudent" DECIMAL(12,2) NOT NULL DEFAULT 1000.00,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "billingFrequency" TEXT NOT NULL DEFAULT 'TERMLY',
    "feePayer" TEXT NOT NULL DEFAULT 'SCHOOL',
    "recoveryMethod" TEXT NOT NULL DEFAULT 'TUITION_COLLECTION_FIRST',
    "staffFee" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "billableCategories" TEXT[] DEFAULT ARRAY['REGULAR', 'SCHOLARSHIP', 'SPONSORED', 'FREE_EDUCATION']::TEXT[],
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effectiveTo" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "changeReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_platform_commercial_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fin_platform_commercial_policy_audits" (
    "id" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "previousValues" JSONB NOT NULL,
    "newValues" JSONB NOT NULL,
    "changeReason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fin_platform_commercial_policy_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fin_platform_fee_assessments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicTermId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "policyVersion" INTEGER NOT NULL,
    "assessedAmount" DECIMAL(12,2) NOT NULL,
    "recoveredAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "outstandingAmount" DECIMAL(12,2) NOT NULL,
    "status" "FinPlatformFeeStatus" NOT NULL DEFAULT 'ASSESSED',
    "studentCategory" TEXT NOT NULL DEFAULT 'REGULAR',
    "firstPaymentId" TEXT,
    "directInvoiceId" TEXT,
    "creditAdjustmentAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "assessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recoveredAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_platform_fee_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fin_platform_fee_statements" (
    "id" TEXT NOT NULL,
    "statementNumber" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicTermId" TEXT NOT NULL,
    "policyVersion" INTEGER NOT NULL,
    "billableStudentCount" INTEGER NOT NULL,
    "ratePerStudent" DECIMAL(12,2) NOT NULL,
    "totalAssessed" DECIMAL(12,2) NOT NULL,
    "totalRecovered" DECIMAL(12,2) NOT NULL,
    "totalDirectInvoiced" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "totalOutstanding" DECIMAL(12,2) NOT NULL,
    "totalCredits" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "reconciliationStatus" TEXT NOT NULL DEFAULT 'RECONCILED',
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "generatedById" TEXT NOT NULL,

    CONSTRAINT "fin_platform_fee_statements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fin_gateway_configs_tenantId_schoolId_id_key" ON "fin_gateway_configs"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX "fin_gateway_configs_schoolId_provider_key" ON "fin_gateway_configs"("schoolId", "provider");
CREATE INDEX "fin_gateway_configs_tenantId_schoolId_idx" ON "fin_gateway_configs"("tenantId", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "fin_gateway_transactions_reference_key" ON "fin_gateway_transactions"("reference");
CREATE UNIQUE INDEX "fin_gateway_transactions_tenantId_schoolId_id_key" ON "fin_gateway_transactions"("tenantId", "schoolId", "id");
CREATE INDEX "fin_gateway_transactions_tenantId_schoolId_idx" ON "fin_gateway_transactions"("tenantId", "schoolId");
CREATE INDEX "fin_gateway_transactions_reference_idx" ON "fin_gateway_transactions"("reference");
CREATE INDEX "fin_gateway_transactions_externalReference_idx" ON "fin_gateway_transactions"("externalReference");
CREATE INDEX "fin_gateway_transactions_status_idx" ON "fin_gateway_transactions"("status");
CREATE INDEX "fin_gateway_transactions_paymentId_idx" ON "fin_gateway_transactions"("paymentId");
CREATE INDEX "fin_gateway_transactions_invoiceId_idx" ON "fin_gateway_transactions"("invoiceId");
CREATE INDEX "fin_gateway_transactions_studentId_idx" ON "fin_gateway_transactions"("studentId");
CREATE INDEX "fin_gateway_transactions_createdAt_idx" ON "fin_gateway_transactions"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "fin_platform_commercial_policies_policyVersion_key" ON "fin_platform_commercial_policies"("policyVersion");

-- CreateIndex
CREATE INDEX "fin_platform_commercial_policy_audits_policyId_idx" ON "fin_platform_commercial_policy_audits"("policyId");
CREATE INDEX "fin_platform_commercial_policy_audits_adminId_idx" ON "fin_platform_commercial_policy_audits"("adminId");

-- CreateIndex
CREATE UNIQUE INDEX "fin_platform_fee_assessments_tenantId_schoolId_id_key" ON "fin_platform_fee_assessments"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX "fin_platform_fee_assessments_schoolId_academicTermId_student_key" ON "fin_platform_fee_assessments"("schoolId", "academicTermId", "studentId");
CREATE INDEX "fin_platform_fee_assessments_tenantId_schoolId_idx" ON "fin_platform_fee_assessments"("tenantId", "schoolId");
CREATE INDEX "fin_platform_fee_assessments_academicTermId_idx" ON "fin_platform_fee_assessments"("academicTermId");
CREATE INDEX "fin_platform_fee_assessments_studentId_idx" ON "fin_platform_fee_assessments"("studentId");
CREATE INDEX "fin_platform_fee_assessments_status_idx" ON "fin_platform_fee_assessments"("status");

-- CreateIndex
CREATE UNIQUE INDEX "fin_platform_fee_statements_statementNumber_key" ON "fin_platform_fee_statements"("statementNumber");
CREATE UNIQUE INDEX "fin_platform_fee_statements_tenantId_schoolId_id_key" ON "fin_platform_fee_statements"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX "fin_platform_fee_statements_schoolId_academicTermId_key" ON "fin_platform_fee_statements"("schoolId", "academicTermId");
CREATE INDEX "fin_platform_fee_statements_tenantId_schoolId_idx" ON "fin_platform_fee_statements"("tenantId", "schoolId");
CREATE INDEX "fin_platform_fee_statements_academicTermId_idx" ON "fin_platform_fee_statements"("academicTermId");

-- AddForeignKey
ALTER TABLE "fin_gateway_configs" ADD CONSTRAINT "fin_gateway_configs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_gateway_configs" ADD CONSTRAINT "fin_gateway_configs_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_gateway_transactions" ADD CONSTRAINT "fin_gateway_transactions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_gateway_transactions" ADD CONSTRAINT "fin_gateway_transactions_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_gateway_transactions" ADD CONSTRAINT "fin_gateway_transactions_tenantId_schoolId_campusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "campusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_gateway_transactions" ADD CONSTRAINT "fin_gateway_transactions_tenantId_schoolId_paymentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "paymentId") REFERENCES "fin_payments"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_gateway_transactions" ADD CONSTRAINT "fin_gateway_transactions_tenantId_schoolId_invoiceId_fkey" FOREIGN KEY ("tenantId", "schoolId", "invoiceId") REFERENCES "fin_invoices"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_gateway_transactions" ADD CONSTRAINT "fin_gateway_transactions_tenantId_schoolId_studentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_commercial_policies" ADD CONSTRAINT "fin_platform_commercial_policies_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_commercial_policy_audits" ADD CONSTRAINT "fin_platform_commercial_policy_audits_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "fin_platform_commercial_policies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_platform_commercial_policy_audits" ADD CONSTRAINT "fin_platform_commercial_policy_audits_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_assessments" ADD CONSTRAINT "fin_platform_fee_assessments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_platform_fee_assessments" ADD CONSTRAINT "fin_platform_fee_assessments_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_platform_fee_assessments" ADD CONSTRAINT "fin_platform_fee_assessments_tenantId_schoolId_academicTermId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicTermId") REFERENCES "academic_terms"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_platform_fee_assessments" ADD CONSTRAINT "fin_platform_fee_assessments_tenantId_schoolId_studentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_platform_fee_assessments" ADD CONSTRAINT "fin_platform_fee_assessments_tenantId_schoolId_firstPaymentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "firstPaymentId") REFERENCES "fin_payments"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_platform_fee_assessments" ADD CONSTRAINT "fin_platform_fee_assessments_tenantId_schoolId_directInvoiceId_fkey" FOREIGN KEY ("tenantId", "schoolId", "directInvoiceId") REFERENCES "fin_invoices"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_statements" ADD CONSTRAINT "fin_platform_fee_statements_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_platform_fee_statements" ADD CONSTRAINT "fin_platform_fee_statements_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_platform_fee_statements" ADD CONSTRAINT "fin_platform_fee_statements_tenantId_schoolId_academicTermId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicTermId") REFERENCES "academic_terms"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_platform_fee_statements" ADD CONSTRAINT "fin_platform_fee_statements_generatedById_fkey" FOREIGN KEY ("generatedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

