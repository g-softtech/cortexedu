-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'PORTAL_IDENTITY_LINKED';
ALTER TYPE "AuditAction" ADD VALUE 'PORTAL_IDENTITY_UNLINKED';

-- AlterTable
ALTER TABLE "guardians" ADD COLUMN "userId" TEXT;

-- AlterTable
ALTER TABLE "students" ADD COLUMN "userId" TEXT;

-- CreateIndex
CREATE INDEX "guardians_userId_idx" ON "guardians"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "guardians_tenantId_userId_key" ON "guardians"("tenantId", "userId");

-- CreateIndex
CREATE INDEX "students_userId_idx" ON "students"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "students_schoolId_userId_key" ON "students"("schoolId", "userId");

-- AddForeignKey
ALTER TABLE "students" ADD CONSTRAINT "students_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guardians" ADD CONSTRAINT "guardians_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
