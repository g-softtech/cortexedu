-- CreateTable
CREATE TABLE "portal_school_configs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "isStudentPortalEnabled" BOOLEAN NOT NULL DEFAULT false,
    "allowStudentFinancials" BOOLEAN NOT NULL DEFAULT false,
    "allowStudentAttendanceView" BOOLEAN NOT NULL DEFAULT true,
    "allowStudentReportCardView" BOOLEAN NOT NULL DEFAULT true,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "portal_school_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "portal_school_configs_tenantId_schoolId_key" ON "portal_school_configs"("tenantId", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "portal_school_configs_tenantId_schoolId_id_key" ON "portal_school_configs"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE INDEX "portal_school_configs_tenantId_idx" ON "portal_school_configs"("tenantId");

-- CreateIndex
CREATE INDEX "portal_school_configs_schoolId_idx" ON "portal_school_configs"("schoolId");

-- AddForeignKey
ALTER TABLE "portal_school_configs" ADD CONSTRAINT "portal_school_configs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_school_configs" ADD CONSTRAINT "portal_school_configs_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
