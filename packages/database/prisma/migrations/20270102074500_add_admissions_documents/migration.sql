-- CreateEnum
CREATE TYPE "AdmDocumentStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'RESUBMISSION_REQUIRED');

-- AlterTable
ALTER TABLE "adm_published_forms" ADD COLUMN "requiredDocuments" JSONB;

-- CreateTable
CREATE TABLE "adm_application_documents" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "documentKey" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "status" "AdmDocumentStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewRemarks" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "adm_application_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "adm_application_documents_storageKey_key" ON "adm_application_documents"("storageKey");

-- CreateIndex
CREATE INDEX "adm_application_documents_tenantId_schoolId_applicationId_idx" ON "adm_application_documents"("tenantId", "schoolId", "applicationId");

-- CreateIndex
CREATE INDEX "adm_application_documents_applicationId_status_idx" ON "adm_application_documents"("applicationId", "status");

-- AddForeignKey
ALTER TABLE "adm_application_documents" ADD CONSTRAINT "adm_application_documents_tenantId_schoolId_applicationId_fkey" FOREIGN KEY ("tenantId", "schoolId", "applicationId") REFERENCES "adm_applications"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
