-- CreateTable
CREATE TABLE IF NOT EXISTS "schools_branding" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "logoUrl" TEXT,
    "primaryColor" TEXT,
    "secondaryColor" TEXT,
    "accentColor" TEXT,
    "motto" TEXT,
    "address" TEXT,
    "city" TEXT,
    "state" TEXT,
    "country" TEXT DEFAULT 'Nigeria',
    "postalCode" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "website" TEXT,
    "reportHeaderLayout" TEXT DEFAULT 'STANDARD',
    "watermarkEnabled" BOOLEAN NOT NULL DEFAULT true,
    "showRank" BOOLEAN NOT NULL DEFAULT true,
    "showAttendance" BOOLEAN NOT NULL DEFAULT true,
    "showGradeScale" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "schools_branding_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "schools_branding_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "schools_branding_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "schools_branding_tenantId_schoolId_id_key" ON "schools_branding"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "schools_branding_tenantId_schoolId_key" ON "schools_branding"("tenantId", "schoolId");
CREATE INDEX IF NOT EXISTS "schools_branding_tenantId_idx" ON "schools_branding"("tenantId");
CREATE INDEX IF NOT EXISTS "schools_branding_schoolId_idx" ON "schools_branding"("schoolId");

