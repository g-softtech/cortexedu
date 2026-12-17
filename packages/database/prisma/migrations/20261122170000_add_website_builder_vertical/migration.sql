-- =========================================================================
-- Stage 2 Forward Migration: Add Website Builder & Public School Sites Vertical
-- Target: SchoolOS v2 (PostgreSQL 16)
-- Target Database: schoolos_v2_test
-- Migration: 20261122170000_add_website_builder_vertical
-- =========================================================================

-- 1. Create Enums
DO $$ BEGIN
  CREATE TYPE "WebsiteSiteStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'MAINTENANCE', 'ARCHIVED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "WebsitePageStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "WebsiteTemplateTheme" AS ENUM ('ACADEMY_CLASSIC', 'INNOVATION_MODERN', 'MONTESSORI_VIBRANT');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "WebsiteSectionType" AS ENUM (
    'HERO_BANNER',
    'FEATURES_GRID',
    'ABOUT_INTRO',
    'ACADEMICS_SHOWCASE',
    'STATS_COUNTER',
    'PHOTO_GALLERY',
    'STAFF_GRID',
    'TESTIMONIALS',
    'FAQ_ACCORDION',
    'ADMISSIONS_CTA',
    'CONTACT_LOCATION',
    'RICH_TEXT'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "WebsiteEnquiryStatus" AS ENUM ('NEW', 'CONTACTED', 'SCHEDULED_TOUR', 'CONVERTED', 'ARCHIVED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 2. Create Table: website_sites
CREATE TABLE IF NOT EXISTS "public"."website_sites" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "subdomain" TEXT NOT NULL,
    "customDomain" TEXT,
    "isCustomVerified" BOOLEAN NOT NULL DEFAULT false,
    "title" TEXT NOT NULL,
    "tagline" TEXT,
    "description" TEXT,
    "status" "WebsiteSiteStatus" NOT NULL DEFAULT 'DRAFT',
    "templateTheme" "WebsiteTemplateTheme" NOT NULL DEFAULT 'ACADEMY_CLASSIC',
    "publishedAt" TIMESTAMP(3),
    "faviconUrl" TEXT,
    "socialLinks" JSONB,
    "analyticsId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_sites_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "website_sites_tenantId_schoolId_id_key" UNIQUE ("tenantId", "schoolId", "id"),
    CONSTRAINT "website_sites_tenantId_schoolId_key" UNIQUE ("tenantId", "schoolId"),
    CONSTRAINT "website_sites_subdomain_key" UNIQUE ("subdomain"),
    CONSTRAINT "website_sites_customDomain_key" UNIQUE ("customDomain")
);

CREATE INDEX IF NOT EXISTS "website_sites_tenantId_schoolId_status_idx" ON "public"."website_sites"("tenantId", "schoolId", "status");
CREATE INDEX IF NOT EXISTS "website_sites_subdomain_idx" ON "public"."website_sites"("subdomain");
CREATE INDEX IF NOT EXISTS "website_sites_customDomain_idx" ON "public"."website_sites"("customDomain");

-- 3. Create Table: website_pages
CREATE TABLE IF NOT EXISTS "public"."website_pages" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "isHome" BOOLEAN NOT NULL DEFAULT false,
    "status" "WebsitePageStatus" NOT NULL DEFAULT 'DRAFT',
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "metaTitle" TEXT,
    "metaDescription" TEXT,
    "ogImageUrl" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_pages_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "website_pages_tenantId_schoolId_id_key" UNIQUE ("tenantId", "schoolId", "id"),
    CONSTRAINT "website_pages_tenantId_schoolId_siteId_slug_key" UNIQUE ("tenantId", "schoolId", "siteId", "slug")
);

CREATE INDEX IF NOT EXISTS "website_pages_tenantId_schoolId_status_idx" ON "public"."website_pages"("tenantId", "schoolId", "status");
CREATE INDEX IF NOT EXISTS "website_pages_siteId_isHome_idx" ON "public"."website_pages"("siteId", "isHome");
CREATE INDEX IF NOT EXISTS "website_pages_siteId_displayOrder_idx" ON "public"."website_pages"("siteId", "displayOrder");

-- 4. Create Table: website_sections
CREATE TABLE IF NOT EXISTS "public"."website_sections" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "type" "WebsiteSectionType" NOT NULL,
    "title" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isVisible" BOOLEAN NOT NULL DEFAULT true,
    "content" JSONB NOT NULL,
    "styles" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_sections_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "website_sections_tenantId_schoolId_id_key" UNIQUE ("tenantId", "schoolId", "id")
);

CREATE INDEX IF NOT EXISTS "website_sections_pageId_displayOrder_idx" ON "public"."website_sections"("pageId", "displayOrder");
CREATE INDEX IF NOT EXISTS "website_sections_pageId_isVisible_idx" ON "public"."website_sections"("pageId", "isVisible");

-- 5. Create Table: website_navigation_items
CREATE TABLE IF NOT EXISTS "public"."website_navigation_items" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "target" TEXT NOT NULL DEFAULT '_self',
    "location" TEXT NOT NULL DEFAULT 'HEADER',
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "parentItemId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_navigation_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "website_navigation_items_tenantId_schoolId_id_key" UNIQUE ("tenantId", "schoolId", "id")
);

CREATE INDEX IF NOT EXISTS "website_navigation_items_siteId_location_displayOrder_idx" ON "public"."website_navigation_items"("siteId", "location", "displayOrder");

-- 6. Create Table: website_media_assets
CREATE TABLE IF NOT EXISTS "public"."website_media_assets" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "originalFileName" TEXT NOT NULL,
    "storedFileName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "storageDriver" TEXT NOT NULL DEFAULT 'R2',
    "mimeType" TEXT NOT NULL,
    "fileSizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "altText" TEXT,
    "caption" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_media_assets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "website_media_assets_tenantId_schoolId_id_key" UNIQUE ("tenantId", "schoolId", "id"),
    CONSTRAINT "website_media_assets_tenantId_schoolId_storageKey_key" UNIQUE ("tenantId", "schoolId", "storageKey")
);

CREATE INDEX IF NOT EXISTS "website_media_assets_siteId_mimeType_idx" ON "public"."website_media_assets"("siteId", "mimeType");

-- 7. Create Table: website_enquiries
CREATE TABLE IF NOT EXISTS "public"."website_enquiries" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "enquiryType" TEXT NOT NULL DEFAULT 'ADMISSIONS',
    "senderName" TEXT NOT NULL,
    "senderEmail" TEXT NOT NULL,
    "senderPhone" TEXT,
    "childName" TEXT,
    "childAge" INTEGER,
    "targetGrade" TEXT,
    "message" TEXT NOT NULL,
    "status" "WebsiteEnquiryStatus" NOT NULL DEFAULT 'NEW',
    "convertedStudentId" TEXT,
    "convertedEnrollmentId" TEXT,
    "adminNotes" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_enquiries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "website_enquiries_tenantId_schoolId_id_key" UNIQUE ("tenantId", "schoolId", "id"),
    
    -- CHECK CONSTRAINT 1: Paired-Nullability Invariant
    CONSTRAINT "ck_website_enquiries_conversion_pair" CHECK (
      ("convertedStudentId" IS NULL AND "convertedEnrollmentId" IS NULL) OR
      ("convertedStudentId" IS NOT NULL AND "convertedEnrollmentId" IS NOT NULL)
    ),
    
    -- CHECK CONSTRAINT 2: Status-Contingent Conversion Lifecycle Invariant
    CONSTRAINT "ck_website_enquiries_converted_status" CHECK (
      ("status" = 'CONVERTED' AND "convertedStudentId" IS NOT NULL AND "convertedEnrollmentId" IS NOT NULL) OR
      ("status" <> 'CONVERTED' AND "convertedStudentId" IS NULL AND "convertedEnrollmentId" IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS "website_enquiries_siteId_status_idx" ON "public"."website_enquiries"("siteId", "status");
CREATE INDEX IF NOT EXISTS "website_enquiries_createdAt_idx" ON "public"."website_enquiries"("createdAt");

-- 8. Create Table: website_audit_logs
CREATE TABLE IF NOT EXISTS "public"."website_audit_logs" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "actorUserId" TEXT,
    "action" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "previousState" JSONB,
    "newState" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_audit_logs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "website_audit_logs_tenantId_schoolId_id_key" UNIQUE ("tenantId", "schoolId", "id")
);

CREATE INDEX IF NOT EXISTS "website_audit_logs_siteId_createdAt_idx" ON "public"."website_audit_logs"("siteId", "createdAt");

-- 9. Add Foreign Key Constraints with Exact Composite Isolation and Deletion Rules

-- website_sites FKs
ALTER TABLE "public"."website_sites"
    ADD CONSTRAINT "website_sites_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."website_sites"
    ADD CONSTRAINT "website_sites_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- website_pages FKs
ALTER TABLE "public"."website_pages"
    ADD CONSTRAINT "website_pages_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."website_pages"
    ADD CONSTRAINT "website_pages_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."website_pages"
    ADD CONSTRAINT "website_pages_tenantId_schoolId_siteId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "siteId") REFERENCES "public"."website_sites"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- website_sections FKs
ALTER TABLE "public"."website_sections"
    ADD CONSTRAINT "website_sections_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."website_sections"
    ADD CONSTRAINT "website_sections_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."website_sections"
    ADD CONSTRAINT "website_sections_tenantId_schoolId_pageId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "pageId") REFERENCES "public"."website_pages"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- website_navigation_items FKs
ALTER TABLE "public"."website_navigation_items"
    ADD CONSTRAINT "website_navigation_items_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."website_navigation_items"
    ADD CONSTRAINT "website_navigation_items_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."website_navigation_items"
    ADD CONSTRAINT "website_navigation_items_tenantId_schoolId_siteId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "siteId") REFERENCES "public"."website_sites"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."website_navigation_items"
    ADD CONSTRAINT "website_navigation_items_tenantId_schoolId_parentItemId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "parentItemId") REFERENCES "public"."website_navigation_items"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- website_media_assets FKs
ALTER TABLE "public"."website_media_assets"
    ADD CONSTRAINT "website_media_assets_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."website_media_assets"
    ADD CONSTRAINT "website_media_assets_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."website_media_assets"
    ADD CONSTRAINT "website_media_assets_tenantId_schoolId_siteId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "siteId") REFERENCES "public"."website_sites"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- website_enquiries FKs (STRICT RESTRICT ON TENANT, SCHOOL, SITE, STUDENT, ENROLLMENT)
ALTER TABLE "public"."website_enquiries"
    ADD CONSTRAINT "website_enquiries_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."website_enquiries"
    ADD CONSTRAINT "website_enquiries_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."website_enquiries"
    ADD CONSTRAINT "website_enquiries_tenantId_schoolId_siteId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "siteId") REFERENCES "public"."website_sites"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."website_enquiries"
    ADD CONSTRAINT "website_enquiries_tenantId_schoolId_convertedStudentId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "convertedStudentId") REFERENCES "public"."students"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."website_enquiries"
    ADD CONSTRAINT "website_enquiries_tenantId_schoolId_convStudent_convEnroll_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "convertedStudentId", "convertedEnrollmentId") REFERENCES "public"."student_enrollments"("tenantId", "schoolId", "studentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- website_audit_logs FKs (STRICT RESTRICT ON TENANT, SCHOOL, SITE; SET NULL ON ACTOR USER)
ALTER TABLE "public"."website_audit_logs"
    ADD CONSTRAINT "website_audit_logs_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."website_audit_logs"
    ADD CONSTRAINT "website_audit_logs_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."website_audit_logs"
    ADD CONSTRAINT "website_audit_logs_tenantId_schoolId_siteId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "siteId") REFERENCES "public"."website_sites"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."website_audit_logs"
    ADD CONSTRAINT "website_audit_logs_actorUserId_fkey"
    FOREIGN KEY ("actorUserId") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 10. Table Ownership & Permission Grants
DO $$
BEGIN
  -- Set table ownership to schoolos_schema_owner if the role exists
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'schoolos_schema_owner') THEN
    ALTER TABLE "public"."website_sites" OWNER TO schoolos_schema_owner;
    ALTER TABLE "public"."website_pages" OWNER TO schoolos_schema_owner;
    ALTER TABLE "public"."website_sections" OWNER TO schoolos_schema_owner;
    ALTER TABLE "public"."website_navigation_items" OWNER TO schoolos_schema_owner;
    ALTER TABLE "public"."website_media_assets" OWNER TO schoolos_schema_owner;
    ALTER TABLE "public"."website_enquiries" OWNER TO schoolos_schema_owner;
    ALTER TABLE "public"."website_audit_logs" OWNER TO schoolos_schema_owner;
  END IF;

  -- Grant permissions to runtime role 'schoolos' if the role exists
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'schoolos') THEN
    -- Tier 1: Append-only ledgers (SELECT, INSERT only)
    GRANT SELECT, INSERT ON "public"."website_audit_logs" TO schoolos;

    -- Tier 2: Domain entities read-write non-deletable (SELECT, INSERT, UPDATE only)
    GRANT SELECT, INSERT, UPDATE ON "public"."website_sites" TO schoolos;
    GRANT SELECT, INSERT, UPDATE ON "public"."website_pages" TO schoolos;
    GRANT SELECT, INSERT, UPDATE ON "public"."website_enquiries" TO schoolos;

    -- Tier 3: Relational configuration & junction entities (full DML: SELECT, INSERT, UPDATE, DELETE)
    GRANT SELECT, INSERT, UPDATE, DELETE ON "public"."website_sections" TO schoolos;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "public"."website_navigation_items" TO schoolos;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "public"."website_media_assets" TO schoolos;
  END IF;
END $$;
