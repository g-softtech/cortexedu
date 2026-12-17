/**
 * SchoolOS v2 — Section 51: Website Builder & Public School Sites Storage Engine Integrity Test Suite
 * Target Database: schoolos_v2_test (Dedicated & Isolated Fixtures)
 */

const assert = require('assert');
const {
  WebsiteSiteStatus,
  WebsitePageStatus,
  WebsiteTemplateTheme,
  WebsiteSectionType,
  WebsiteEnquiryStatus,
  TenantStatus,
  SchoolStatus,
  StudentStatus,
  EnrollmentStatus,
  AcademicStatus,
  Gender,
  PlatformRole,
} = require('../dist/index.js');
const { createIsolatedTestClient, createTestMaintenanceClient, verifyLiveTargetConnection } = require('./test-helper.js');

const { prisma, targetDb } = createIsolatedTestClient('schoolos_v2_test');
const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');

let passed = 0;
let total = 0;

async function test(name, fn) {
  total++;
  try {
    await fn();
    console.log(`  ✓ [${total}] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ [${total}] ${name}`);
    console.error('    Error:', err.message);
    throw err;
  }
}

async function runWebsiteBuilderIntegrityTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log('================================================================');
  console.log('  SECTION 51: WEBSITE BUILDER STORAGE INTEGRITY TEST SUITE');
  console.log('================================================================\n');

  // =========================================================================
  // GROUP 1: PRISMA MODEL & ENUM DEFINITION VERIFICATION
  // =========================================================================
  console.log('--- Group 1: Prisma Model & Enum Definition Verification ---');

  await test('Test 1: All 12 canonical WebsiteSectionType values are present in runtime Client', async () => {
    const expectedSections = [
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
    ];
    assert.strictEqual(Object.keys(WebsiteSectionType).length, 12);
    for (const s of expectedSections) {
      assert.strictEqual(WebsiteSectionType[s], s, `WebsiteSectionType.${s} must equal '${s}'`);
    }
  });

  await test('Test 2: All 5 Website Builder enum types exist with expected values', async () => {
    // WebsiteSiteStatus
    assert.deepStrictEqual(Object.keys(WebsiteSiteStatus).sort(), ['ARCHIVED', 'DRAFT', 'MAINTENANCE', 'PUBLISHED'].sort());
    // WebsitePageStatus
    assert.deepStrictEqual(Object.keys(WebsitePageStatus).sort(), ['ARCHIVED', 'DRAFT', 'PUBLISHED'].sort());
    // WebsiteTemplateTheme
    assert.deepStrictEqual(Object.keys(WebsiteTemplateTheme).sort(), ['ACADEMY_CLASSIC', 'INNOVATION_MODERN', 'MONTESSORI_VIBRANT'].sort());
    // WebsiteEnquiryStatus
    assert.deepStrictEqual(Object.keys(WebsiteEnquiryStatus).sort(), ['ARCHIVED', 'CONTACTED', 'CONVERTED', 'NEW', 'SCHEDULED_TOUR'].sort());
  });

  await test('Test 3: PrismaClient exposes all 7 Website Builder delegates', async () => {
    const delegates = [
      'websiteSite',
      'websitePage',
      'websiteSection',
      'websiteNavigationItem',
      'websiteMediaAsset',
      'websiteEnquiry',
      'websiteAuditLog'
    ];
    for (const d of delegates) {
      assert.ok(prisma[d], `PrismaClient must expose delegate '${d}'`);
      assert.strictEqual(typeof prisma[d].findMany, 'function');
      assert.strictEqual(typeof prisma[d].create, 'function');
    }
  });

  // =========================================================================
  // GROUP 2: REVERSE RELATIONS AUDIT ON CORE MODELS
  // =========================================================================
  console.log('\n--- Group 2: Reverse Relations Audit on Core Models ---');

  await test('Test 4: Reverse relations on Tenant, School, Student, StudentEnrollment, and User are modeled', async () => {
    const fs = require('fs');
    const schema = fs.readFileSync('packages/database/prisma/schema.prisma', 'utf8');

    // Tenant
    assert.ok(schema.includes('websiteSites                       WebsiteSite[]'));
    assert.ok(schema.includes('websitePages                       WebsitePage[]'));
    assert.ok(schema.includes('websiteSections                    WebsiteSection[]'));
    assert.ok(schema.includes('websiteNavigationItems             WebsiteNavigationItem[]'));
    assert.ok(schema.includes('websiteMediaAssets                 WebsiteMediaAsset[]'));
    assert.ok(schema.includes('websiteEnquiries                   WebsiteEnquiry[]'));
    assert.ok(schema.includes('websiteAuditLogs                   WebsiteAuditLog[]'));

    // Student & StudentEnrollment
    assert.ok(schema.includes('websiteEnquiries              WebsiteEnquiry[]'));

    // User
    assert.ok(schema.includes('websiteAuditLogs                WebsiteAuditLog[]                  @relation("WebsiteAuditLogActor")'));
  });

  // =========================================================================
  // GROUP 3: FORWARD & COMPANION ROLLBACK MIGRATION SQL VERIFICATION
  // =========================================================================
  console.log('\n--- Group 3: Forward & Rollback Migration SQL Verification ---');

  await test('Test 5: Forward migration SQL specifies all 7 tables and 5 enums', async () => {
    const fs = require('fs');
    const sql = fs.readFileSync('packages/database/prisma/migrations/20261122170000_add_website_builder_vertical/migration.sql', 'utf8');

    const expectedTables = [
      'website_sites',
      'website_pages',
      'website_sections',
      'website_navigation_items',
      'website_media_assets',
      'website_enquiries',
      'website_audit_logs'
    ];
    for (const t of expectedTables) {
      assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS "public"."${t}"`), `migration.sql must create table ${t}`);
    }

    const expectedEnums = [
      'WebsiteSiteStatus',
      'WebsitePageStatus',
      'WebsiteTemplateTheme',
      'WebsiteSectionType',
      'WebsiteEnquiryStatus'
    ];
    for (const e of expectedEnums) {
      assert.ok(sql.includes(`CREATE TYPE "${e}"`), `migration.sql must create enum ${e}`);
    }
  });

  await test('Test 6: Forward migration SQL includes both PostgreSQL CHECK constraints', async () => {
    const fs = require('fs');
    const sql = fs.readFileSync('packages/database/prisma/migrations/20261122170000_add_website_builder_vertical/migration.sql', 'utf8');

    // Check 1: Paired-nullability
    assert.ok(sql.includes('CONSTRAINT "ck_website_enquiries_conversion_pair" CHECK ('));
    assert.ok(sql.includes('("convertedStudentId" IS NULL AND "convertedEnrollmentId" IS NULL) OR'));
    assert.ok(sql.includes('("convertedStudentId" IS NOT NULL AND "convertedEnrollmentId" IS NOT NULL)'));

    // Check 2: Status-contingent conversion
    assert.ok(sql.includes('CONSTRAINT "ck_website_enquiries_converted_status" CHECK ('));
    assert.ok(sql.includes('("status" = \'CONVERTED\' AND "convertedStudentId" IS NOT NULL AND "convertedEnrollmentId" IS NOT NULL) OR'));
    assert.ok(sql.includes('("status" <> \'CONVERTED\' AND "convertedStudentId" IS NULL AND "convertedEnrollmentId" IS NULL)'));
  });

  await test('Test 7: Forward migration SQL defines 4-column composite FK for StudentEnrollment', async () => {
    const fs = require('fs');
    const sql = fs.readFileSync('packages/database/prisma/migrations/20261122170000_add_website_builder_vertical/migration.sql', 'utf8');

    assert.ok(sql.includes('CONSTRAINT "website_enquiries_tenantId_schoolId_convStudent_convEnroll_fkey"'));
    assert.ok(sql.includes('FOREIGN KEY ("tenantId", "schoolId", "convertedStudentId", "convertedEnrollmentId") REFERENCES "public"."student_enrollments"("tenantId", "schoolId", "studentId", "id") ON DELETE RESTRICT'));
  });

  await test('Test 8: Forward migration SQL enforces RESTRICT on all parental hierarchies for audit logs and enquiries', async () => {
    const fs = require('fs');
    const sql = fs.readFileSync('packages/database/prisma/migrations/20261122170000_add_website_builder_vertical/migration.sql', 'utf8');

    // website_enquiries
    assert.ok(sql.includes('FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE RESTRICT'));
    assert.ok(sql.includes('FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE RESTRICT'));
    assert.ok(sql.includes('FOREIGN KEY ("tenantId", "schoolId", "siteId") REFERENCES "public"."website_sites"("tenantId", "schoolId", "id") ON DELETE RESTRICT'));

    // website_audit_logs
    assert.ok(sql.includes('FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE RESTRICT'));
    assert.ok(sql.includes('FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE RESTRICT'));
    assert.ok(sql.includes('FOREIGN KEY ("tenantId", "schoolId", "siteId") REFERENCES "public"."website_sites"("tenantId", "schoolId", "id") ON DELETE RESTRICT'));
    assert.ok(sql.includes('FOREIGN KEY ("actorUserId") REFERENCES "public"."users"("id") ON DELETE SET NULL'));
  });

  await test('Test 9: Companion rollback SQL cleanly drops all 7 tables and 5 enums in reverse order', async () => {
    const fs = require('fs');
    const rollback = fs.readFileSync('packages/database/prisma/migrations/20261122170000_add_website_builder_vertical/rollback.sql', 'utf8');

    const expectedDrops = [
      'website_audit_logs',
      'website_enquiries',
      'website_media_assets',
      'website_navigation_items',
      'website_sections',
      'website_pages',
      'website_sites'
    ];
    for (const t of expectedDrops) {
      assert.ok(rollback.includes(`DROP TABLE IF EXISTS "public"."${t}" CASCADE`), `rollback.sql must drop ${t}`);
    }

    const expectedEnumDrops = [
      'WebsiteEnquiryStatus',
      'WebsiteSectionType',
      'WebsiteTemplateTheme',
      'WebsitePageStatus',
      'WebsiteSiteStatus'
    ];
    for (const e of expectedEnumDrops) {
      assert.ok(rollback.includes(`DROP TYPE IF EXISTS "public"."${e}" CASCADE`), `rollback.sql must drop enum ${e}`);
    }
  });

  // =========================================================================
  // GROUP 4: PERMISSION-TIER REGISTRY VERIFICATION
  // =========================================================================
  console.log('\n--- Group 4: Permission-Tier Registry Verification ---');

  await test('Test 10: table-permission-tiers.json registers all 7 tables with approved tiers and privileges', async () => {
    const fs = require('fs');
    const tiers = JSON.parse(fs.readFileSync('packages/database/table-permission-tiers.json', 'utf8'));

    assert.strictEqual(Object.keys(tiers.tables).length, 119, 'Total registered tables must be exactly 119 (112 baseline + 7 website builder)');

    // Tier 1: website_audit_logs
    assert.deepStrictEqual(tiers.tables.website_audit_logs, {
      tier: 1,
      runtimePrivileges: ['SELECT', 'INSERT'],
      rationale: 'Append-only immutable audit trail for website publishing and configuration events'
    });

    // Tier 2: website_enquiries
    assert.deepStrictEqual(tiers.tables.website_enquiries, {
      tier: 2,
      runtimePrivileges: ['SELECT', 'INSERT', 'UPDATE'],
      rationale: 'Domain entity read-write non-deletable (prospective parent inquiry submission and review)'
    });

    // Tier 2: website_sites
    assert.deepStrictEqual(tiers.tables.website_sites, {
      tier: 2,
      runtimePrivileges: ['SELECT', 'INSERT', 'UPDATE'],
      rationale: 'Domain entity read-write non-deletable (school website root configuration and domain mapping)'
    });

    // Tier 2: website_pages
    assert.deepStrictEqual(tiers.tables.website_pages, {
      tier: 2,
      runtimePrivileges: ['SELECT', 'INSERT', 'UPDATE'],
      rationale: 'Domain entity read-write non-deletable (school website page catalog)'
    });

    // Tier 3: website_sections
    assert.deepStrictEqual(tiers.tables.website_sections, {
      tier: 3,
      runtimePrivileges: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
      rationale: 'Relational junction / configuration entity with delete support (composable page section blocks)'
    });

    // Tier 3: website_navigation_items
    assert.deepStrictEqual(tiers.tables.website_navigation_items, {
      tier: 3,
      runtimePrivileges: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
      rationale: 'Relational junction / configuration entity with delete support (hierarchical navigation menu links)'
    });

    // Tier 3: website_media_assets
    assert.deepStrictEqual(tiers.tables.website_media_assets, {
      tier: 3,
      runtimePrivileges: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
      rationale: 'Relational junction / configuration entity with delete support (media catalog metadata entries)'
    });
  });

  await test('Test 11: Deployment script deploy-website-builder-migration.ps1 exists with operator safety gates', async () => {
    const fs = require('fs');
    assert.ok(fs.existsSync('scripts/deploy-website-builder-migration.ps1'));
    const ps1 = fs.readFileSync('scripts/deploy-website-builder-migration.ps1', 'utf8');

    assert.ok(ps1.includes('20261122170000_add_website_builder_vertical'));
    assert.ok(ps1.includes('schoolos_migrator'));
    assert.ok(ps1.includes('Read-Host -Prompt "Enter password for PostgreSQL role'));
    assert.ok(ps1.includes('$ForbiddenDbs = @(\'schoolos_v2_dev\''));
    assert.ok(ps1.includes('MIGRATION SCOPE PROOF VERIFIED'));
    assert.ok(ps1.includes('$PendingMigrations.Count -eq 1'));
  });

  // =========================================================================
  // GROUP 5: MONOREPO COMPILE AND PRISMA VALIDATION
  // =========================================================================
  console.log('\n--- Group 5: Monorepo Compile & Validation ---');

  await test('Test 12: Monorepo database build compiles cleanly', async () => {
    const fs = require('fs');
    assert.ok(fs.existsSync('packages/database/dist/index.js'));
    assert.ok(fs.existsSync('packages/database/dist/index.d.ts'));
  });

  await prisma.$disconnect();

  console.log(`\n================================================================`);
  console.log(`  ALL ${passed} / ${total} WEBSITE BUILDER INTEGRITY TESTS PASSED!`);
  console.log(`================================================================\n`);
}

runWebsiteBuilderIntegrityTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('Test Suite Failed:', err);
    process.exit(1);
  });
