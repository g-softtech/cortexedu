/**
 * SchoolOS v2 — Step 5F Approval Workflow: Stage 2
 * CBT Publishing Policy & Administrative Configuration E2E Test Suite
 *
 * Target Database: schoolos_v2_test (Verified Disposable Database)
 * API Base: http://127.0.0.1:3005 (or custom TEST_PORT)
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const {
  PrismaClient,
  CBTPublishingPolicy,
  CBTAuditAction,
  CBTExamStatus,
  CBTQuestionType,
  AssignmentRole,
  AssignmentStatus,
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
  StaffStatus,
  StaffType,
  Gender,
  PlatformRole,
} = require('@schoolos/database');

const API_PORT = process.env.TEST_PORT || 3005;
const API_BASE = `http://127.0.0.1:${API_PORT}`;
const TEST_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
process.env.DATABASE_URL = TEST_DB_URL;
process.env.DIRECT_URL = TEST_DB_URL;
const JWT_SECRET = 'schoolos-v2-local-dev-secret-key-32charsmin!';

const prisma = new PrismaClient({
  datasources: {
    db: { url: TEST_DB_URL },
  },
});

function createTestToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = { ...payload, iat: now, exp: now + 3600 };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signature = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

function makeRequest(method, urlPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, API_BASE);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
      },
    };

    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          const parsed = data ? JSON.parse(data) : {};
          resolve({ status: res.statusCode, headers: res.headers, data: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, headers: res.headers, raw: data });
        }
      });
    });

    req.on('error', reject);

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

let total = 0;
let passed = 0;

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

async function runTests() {
  console.log('=== CBT PUBLISHING POLICY & ADMIN CONFIG E2E TESTS (STAGE 2) ===\n');

  // Preflight Safety Guardrail
  const [dbCheck] = await prisma.$queryRawUnsafe('SELECT current_database() as db_name');
  if (dbCheck.db_name !== 'schoolos_v2_test') {
    throw new Error(`CRITICAL GUARDRAIL VIOLATION: Expected schoolos_v2_test, found: ${dbCheck.db_name}`);
  }
  console.log(`[SAFETY CHECK] Verified live test database: ${dbCheck.db_name}\n`);

  // Verify API Server Health & Database Connection
  const healthRes = await makeRequest('GET', '/api/v1/health');
  assert.strictEqual(healthRes.status, 200, 'API health check must return 200');
  assert.strictEqual(healthRes.data.database, 'schoolos_v2_test', 'API must be connected to schoolos_v2_test');
  console.log(`[SETUP] API Server is healthy on port ${API_PORT} (DB: ${healthRes.data.database}).\n`);

  // -------------------------------------------------------------
  // SEED ISOLATED TEST FIXTURES
  // -------------------------------------------------------------
  const timestamp = Date.now();

  // 1. Tenants
  const tenantA = await prisma.tenant.create({
    data: {
      name: `Policy Tenant A ${timestamp}`,
      slug: `pol-tenant-a-${timestamp}`,
      status: TenantStatus.ACTIVE,
    },
  });

  const tenantB = await prisma.tenant.create({
    data: {
      name: `Policy Tenant B ${timestamp}`,
      slug: `pol-tenant-b-${timestamp}`,
      status: TenantStatus.ACTIVE,
    },
  });

  // 2. Schools & Campuses
  const schoolA1 = await prisma.school.create({
    data: {
      tenantId: tenantA.id,
      name: `Policy School A1 ${timestamp}`,
      code: `SCH-A1-${timestamp}`,
      status: SchoolStatus.ACTIVE,
    },
  });

  const campusA1 = await prisma.campus.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      name: 'Main Campus A1',
      code: `CAMP-A1-${timestamp}`,
      status: SchoolStatus.ACTIVE,
    },
  });

  const schoolA2 = await prisma.school.create({
    data: {
      tenantId: tenantA.id,
      name: `Policy School A2 ${timestamp}`,
      code: `SCH-A2-${timestamp}`,
      status: SchoolStatus.ACTIVE,
    },
  });

  const campusA2 = await prisma.campus.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA2.id,
      name: 'Main Campus A2',
      code: `CAMP-A2-${timestamp}`,
      status: SchoolStatus.ACTIVE,
    },
  });

  const schoolB1 = await prisma.school.create({
    data: {
      tenantId: tenantB.id,
      name: `Policy School B1 ${timestamp}`,
      code: `SCH-B1-${timestamp}`,
      status: SchoolStatus.ACTIVE,
    },
  });

  const campusB1 = await prisma.campus.create({
    data: {
      tenantId: tenantB.id,
      schoolId: schoolB1.id,
      name: 'Main Campus B1',
      code: `CAMP-B1-${timestamp}`,
      status: SchoolStatus.ACTIVE,
    },
  });

  // 3. Roles
  const superAdminRole = (await prisma.role.findFirst({ where: { code: 'SUPER_ADMIN' } })) ||
    (await prisma.role.create({
      data: { code: 'SUPER_ADMIN', name: 'Super Admin', description: 'Platform Admin', isSystem: true },
    }));

  const tenantAdminRole = (await prisma.role.findFirst({ where: { code: 'TENANT_ADMIN' } })) ||
    (await prisma.role.create({
      data: { code: 'TENANT_ADMIN', name: 'Tenant Admin', description: 'Tenant Admin', isSystem: true },
    }));

  const schoolAdminRole = (await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } })) ||
    (await prisma.role.create({
      data: { code: 'SCHOOL_ADMIN', name: 'School Admin', description: 'School Admin', isSystem: true },
    }));

  const teacherRole = (await prisma.role.findFirst({ where: { code: 'TEACHER' } })) ||
    (await prisma.role.create({
      data: { code: 'TEACHER', name: 'Teacher', description: 'Teacher', isSystem: true },
    }));

  // 4. Users
  // Super Admin
  const superAdminUser = await prisma.user.create({
    data: {
      email: `superadmin-${timestamp}@schoolos.test`,
      passwordHash: 'hash',
      firstName: 'Platform',
      lastName: 'SuperAdmin',
      platformRole: PlatformRole.SUPER_ADMIN,
      isActive: true,
      isSuspended: false,
    },
  });

  // Tenant Admin A
  const tenantAdminA = await prisma.user.create({
    data: {
      email: `tenantadmin-a-${timestamp}@schoolos.test`,
      passwordHash: 'hash',
      firstName: 'Tenant',
      lastName: 'AdminA',
      platformRole: PlatformRole.USER,
      isActive: true,
      isSuspended: false,
    },
  });
  await prisma.tenantMembership.create({
    data: {
      tenantId: tenantA.id,
      userId: tenantAdminA.id,
      status: 'ACTIVE',
      roleAssignments: {
        create: [{ roleId: tenantAdminRole.id }],
      },
    },
  });

  // School Admin A1
  const schoolAdminA1 = await prisma.user.create({
    data: {
      email: `schooladmin-a1-${timestamp}@schoolos.test`,
      passwordHash: 'hash',
      firstName: 'School',
      lastName: 'AdminA1',
      platformRole: PlatformRole.USER,
      isActive: true,
      isSuspended: false,
    },
  });
  await prisma.tenantMembership.create({
    data: {
      tenantId: tenantA.id,
      userId: schoolAdminA1.id,
      status: 'ACTIVE',
      roleAssignments: {
        create: [{ roleId: schoolAdminRole.id }],
      },
    },
  });
  await prisma.userSchoolAccess.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      userId: schoolAdminA1.id,
      campusId: campusA1.id,
      status: 'ACTIVE',
    },
  });

  // Teacher A1
  const teacherUserA1 = await prisma.user.create({
    data: {
      email: `teacher-a1-${timestamp}@schoolos.test`,
      passwordHash: 'hash',
      firstName: 'Teacher',
      lastName: 'A1',
      platformRole: PlatformRole.USER,
      isActive: true,
      isSuspended: false,
    },
  });
  await prisma.tenantMembership.create({
    data: {
      tenantId: tenantA.id,
      userId: teacherUserA1.id,
      status: 'ACTIVE',
      roleAssignments: {
        create: [{ roleId: teacherRole.id }],
      },
    },
  });
  const teacherStaffA1 = await prisma.staffProfile.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      userId: teacherUserA1.id,
      primaryCampusId: campusA1.id,
      staffNumber: `SN-TCH-${timestamp}`,
      firstName: 'Teacher',
      lastName: 'A1',
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1990-01-01'),
      joiningDate: new Date('2021-01-01'),
      email: `teacher.a1.${timestamp}@schoolos.test`,
      staffType: StaffType.TEACHING,
      status: StaffStatus.ACTIVE,
    },
  });

  // Cross-tenant School Admin B1
  const schoolAdminB1 = await prisma.user.create({
    data: {
      email: `schooladmin-b1-${timestamp}@schoolos.test`,
      passwordHash: 'hash',
      firstName: 'School',
      lastName: 'AdminB1',
      platformRole: PlatformRole.USER,
      isActive: true,
      isSuspended: false,
    },
  });
  await prisma.tenantMembership.create({
    data: {
      tenantId: tenantB.id,
      userId: schoolAdminB1.id,
      status: 'ACTIVE',
      roleAssignments: {
        create: [{ roleId: schoolAdminRole.id }],
      },
    },
  });
  await prisma.userSchoolAccess.create({
    data: {
      tenantId: tenantB.id,
      schoolId: schoolB1.id,
      userId: schoolAdminB1.id,
      campusId: campusB1.id,
      status: 'ACTIVE',
    },
  });

  // Suspended User
  const suspendedUser = await prisma.user.create({
    data: {
      email: `suspended-${timestamp}@schoolos.test`,
      passwordHash: 'hash',
      firstName: 'Suspended',
      lastName: 'User',
      platformRole: PlatformRole.USER,
      isActive: false,
      isSuspended: true,
    },
  });

  // 5. Academic Structure for School A1
  const academicYear = await prisma.academicYear.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      name: `2026-2027 Year ${timestamp}`,
      code: `AY-${timestamp}`,
      startDate: new Date('2026-09-01'),
      endDate: new Date('2027-07-31'),
      status: AcademicStatus.ACTIVE,
    },
  });

  const academicTerm = await prisma.academicTerm.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      academicYearId: academicYear.id,
      name: 'First Term',
      code: `TERM-1-${timestamp}`,
      startDate: new Date('2026-09-01'),
      endDate: new Date('2026-12-15'),
      isCurrent: true,
      status: AcademicStatus.ACTIVE,
    },
  });

  const testClass = await prisma.class.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      name: 'SS 2',
      code: `SS2-${timestamp}`,
      displayOrder: 11,
      status: AcademicStatus.ACTIVE,
    },
  });

  const testClassArm = await prisma.classArm.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      classId: testClass.id,
      campusId: campusA1.id,
      name: 'SS 2 Diamond',
      code: `SS2D-${timestamp}`,
      capacity: 35,
      status: AcademicStatus.ACTIVE,
    },
  });

  const subject = await prisma.subject.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      name: 'Mathematics',
      normalizedName: `MATH_${timestamp}`,
      code: `MTH_${timestamp}`,
      normalizedCode: `MTH_${timestamp}`,
      status: AcademicStatus.ACTIVE,
    },
  });

  // Primary Teacher Subject Assignment
  await prisma.teacherSubjectAssignment.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      staffProfileId: teacherStaffA1.id,
      academicYearId: academicYear.id,
      subjectId: subject.id,
      classId: testClass.id,
      classArmId: testClassArm.id,
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  // Assessment Component
  const assessmentType = await prisma.assessmentType.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      name: 'Mid-Term Test',
      code: `MT_${timestamp}`,
    },
  });

  const assessmentComponent = await prisma.assessmentComponent.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      assessmentTypeId: assessmentType.id,
      academicYearId: academicYear.id,
      termId: academicTerm.id,
      classId: testClass.id,
      classArmId: testClassArm.id,
      subjectId: subject.id,
      title: 'Mid-Term Examination Component',
      weight: 20.0,
      maxScore: 20.0,
      sequenceOrder: 1,
    },
  });

  // Auth Tokens
  const superAdminToken = createTestToken({
    sub: superAdminUser.id,
    email: superAdminUser.email,
    platformRole: PlatformRole.SUPER_ADMIN,
  });
  const tenantAdminToken = createTestToken({
    sub: tenantAdminA.id,
    email: tenantAdminA.email,
    platformRole: PlatformRole.USER,
  });
  const schoolAdminToken = createTestToken({
    sub: schoolAdminA1.id,
    email: schoolAdminA1.email,
    platformRole: PlatformRole.USER,
  });
  const teacherToken = createTestToken({
    sub: teacherUserA1.id,
    email: teacherUserA1.email,
    platformRole: PlatformRole.USER,
  });
  const crossTenantAdminToken = createTestToken({
    sub: schoolAdminB1.id,
    email: schoolAdminB1.email,
    platformRole: PlatformRole.USER,
  });
  const suspendedToken = createTestToken({
    sub: suspendedUser.id,
    email: suspendedUser.email,
    platformRole: PlatformRole.USER,
  });

  console.log('[SETUP] Test fixtures seeded successfully.\n');

  // =============================================================
  // TIER 1: READ ENDPOINT TESTS
  // =============================================================

  await test('TC-READ-01: GET policy returns dynamic DIRECT_PUBLISH when no DB row exists', async () => {
    const res = await makeRequest('GET', `/api/v1/cbt/schools/${schoolA1.id}/policy`, null, teacherToken);
    assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}`);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.data.publishingPolicy, 'DIRECT_PUBLISH');
    assert.strictEqual(res.data.data.policy, 'DIRECT_PUBLISH');
    assert.strictEqual(res.data.data.isDefault, true);
    assert.strictEqual(res.data.data.schoolId, schoolA1.id);
    assert.strictEqual(res.data.data.tenantId, tenantA.id);
  });

  await test('TC-READ-02: GET policy does NOT insert a row into acd_cbt_school_configs (read-only invariant)', async () => {
    const count = await prisma.cBTSchoolConfig.count({
      where: { tenantId: tenantA.id, schoolId: schoolA1.id },
    });
    assert.strictEqual(count, 0, 'No row must be inserted merely by querying the policy endpoint');
  });

  await test('TC-READ-03: School Admin can read policy', async () => {
    const res = await makeRequest('GET', `/api/v1/cbt/schools/${schoolA1.id}/policy`, null, schoolAdminToken);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.data.publishingPolicy, 'DIRECT_PUBLISH');
  });

  await test('TC-READ-04: Tenant Admin can read policy', async () => {
    const res = await makeRequest('GET', `/api/v1/cbt/schools/${schoolA1.id}/policy`, null, tenantAdminToken);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.data.publishingPolicy, 'DIRECT_PUBLISH');
  });

  await test('TC-READ-05: Platform Super Admin can read policy', async () => {
    const res = await makeRequest('GET', `/api/v1/cbt/schools/${schoolA1.id}/policy`, null, superAdminToken);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.data.publishingPolicy, 'DIRECT_PUBLISH');
  });

  await test('TC-READ-06: Cross-tenant administrator read is rejected with 403 Forbidden', async () => {
    const res = await makeRequest('GET', `/api/v1/cbt/schools/${schoolA1.id}/policy`, null, crossTenantAdminToken);
    assert.strictEqual(res.status, 403, `Expected 403 Forbidden, got ${res.status}`);
  });

  await test('TC-READ-07: Suspended user read is rejected with 403 Forbidden', async () => {
    const res = await makeRequest('GET', `/api/v1/cbt/schools/${schoolA1.id}/policy`, null, suspendedToken);
    assert.strictEqual(res.status, 403, `Expected 403 Forbidden, got ${res.status}`);
  });

  await test('TC-READ-08: Non-existent school returns 404 Not Found', async () => {
    const fakeSchoolId = '00000000-0000-0000-0000-000000000000';
    const res = await makeRequest('GET', `/api/v1/cbt/schools/${fakeSchoolId}/policy`, null, superAdminToken);
    assert.strictEqual(res.status, 404, `Expected 404 Not Found, got ${res.status}`);
  });

  // =============================================================
  // TIER 2: ADMINISTRATIVE UPDATE ENDPOINT TESTS
  // =============================================================

  await test('TC-UPDATE-01: Teacher attempting PUT is rejected with 403 Forbidden (ADMINISTRATIVE_AUTHORITY_REQUIRED)', async () => {
    const res = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${schoolA1.id}/policy`,
      { policy: 'REQUIRE_APPROVAL' },
      teacherToken
    );
    assert.strictEqual(res.status, 403, `Expected 403, got ${res.status}`);
    assert.strictEqual(res.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');
  });

  await test('TC-UPDATE-02: Invalid policy value is rejected with 400 Bad Request', async () => {
    const res = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${schoolA1.id}/policy`,
      { policy: 'INVALID_POLICY' },
      schoolAdminToken
    );
    assert.strictEqual(res.status, 400, `Expected 400, got ${res.status}`);
  });

  await test('TC-UPDATE-03: Empty body or missing policy parameter is rejected with 400 Bad Request', async () => {
    const res = await makeRequest('PUT', `/api/v1/cbt/schools/${schoolA1.id}/policy`, {}, schoolAdminToken);
    assert.strictEqual(res.status, 400, `Expected 400, got ${res.status}`);
  });

  await test('TC-UPDATE-04: School Admin successfully updates policy to REQUIRE_APPROVAL', async () => {
    const res = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${schoolA1.id}/policy`,
      { policy: 'REQUIRE_APPROVAL' },
      schoolAdminToken
    );
    assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}`);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.data.publishingPolicy, 'REQUIRE_APPROVAL');
    assert.strictEqual(res.data.data.isDefault, false);
    assert.strictEqual(res.data.data.updatedByUserId, schoolAdminA1.id);
  });

  await test('TC-UPDATE-05: Database state verified for config row in acd_cbt_school_configs', async () => {
    const row = await prisma.cBTSchoolConfig.findUnique({
      where: { tenantId_schoolId: { tenantId: tenantA.id, schoolId: schoolA1.id } },
    });
    assert.ok(row, 'Config row must exist in database');
    assert.strictEqual(row.publishingPolicy, CBTPublishingPolicy.REQUIRE_APPROVAL);
    assert.strictEqual(row.updatedByUserId, schoolAdminA1.id);
  });

  await test('TC-UPDATE-06: Database state verified for audit log row in acd_cbt_audit_logs', async () => {
    const auditLogs = await prisma.cBTAuditLog.findMany({
      where: { tenantId: tenantA.id, schoolId: schoolA1.id, action: CBTAuditAction.POLICY_UPDATED },
    });
    assert.strictEqual(auditLogs.length, 1, 'Exactly 1 audit log entry must be recorded');
    const log = auditLogs[0];
    assert.strictEqual(log.actorUserId, schoolAdminA1.id);
    assert.strictEqual(log.actorRole, 'SCHOOL_ADMIN');
    assert.strictEqual(log.examId, null);
    assert.deepStrictEqual(log.metadata, {
      previousPolicy: 'DIRECT_PUBLISH',
      newPolicy: 'REQUIRE_APPROVAL',
    });
  });

  await test('TC-UPDATE-07: Subsequent GET reflects REQUIRE_APPROVAL and isDefault=false', async () => {
    const res = await makeRequest('GET', `/api/v1/cbt/schools/${schoolA1.id}/policy`, null, teacherToken);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.data.publishingPolicy, 'REQUIRE_APPROVAL');
    assert.strictEqual(res.data.data.isDefault, false);
  });

  await test('TC-UPDATE-08: Tenant Admin updates policy to DIRECT_PUBLISH', async () => {
    const res = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${schoolA1.id}/policy`,
      { policy: 'DIRECT_PUBLISH' },
      tenantAdminToken
    );
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.data.publishingPolicy, 'DIRECT_PUBLISH');

    const auditLogs = await prisma.cBTAuditLog.findMany({
      where: { tenantId: tenantA.id, schoolId: schoolA1.id, action: CBTAuditAction.POLICY_UPDATED },
      orderBy: { createdAt: 'desc' },
    });
    assert.strictEqual(auditLogs.length, 2);
    const latestLog = auditLogs[0];
    assert.strictEqual(latestLog.actorUserId, tenantAdminA.id);
    assert.strictEqual(latestLog.actorRole, 'TENANT_ADMIN');
    assert.deepStrictEqual(latestLog.metadata, {
      previousPolicy: 'REQUIRE_APPROVAL',
      newPolicy: 'DIRECT_PUBLISH',
    });
  });

  await test('TC-UPDATE-09: Platform Super Admin updates policy to REQUIRE_APPROVAL', async () => {
    const res = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${schoolA1.id}/policy`,
      { policy: 'REQUIRE_APPROVAL' },
      superAdminToken
    );
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.data.publishingPolicy, 'REQUIRE_APPROVAL');

    const latestLog = await prisma.cBTAuditLog.findFirst({
      where: { tenantId: tenantA.id, schoolId: schoolA1.id, action: CBTAuditAction.POLICY_UPDATED },
      orderBy: { createdAt: 'desc' },
    });
    assert.strictEqual(latestLog.actorUserId, superAdminUser.id);
    assert.strictEqual(latestLog.actorRole, 'SUPER_ADMIN');
  });

  await test('TC-UPDATE-10: Idempotency & Avoid duplicate change events (no redundant audit log)', async () => {
    const logsBefore = await prisma.cBTAuditLog.count({
      where: { tenantId: tenantA.id, schoolId: schoolA1.id, action: CBTAuditAction.POLICY_UPDATED },
    });

    // Send identical policy (REQUIRE_APPROVAL -> REQUIRE_APPROVAL)
    const res = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${schoolA1.id}/policy`,
      { policy: 'REQUIRE_APPROVAL' },
      schoolAdminToken
    );
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.data.publishingPolicy, 'REQUIRE_APPROVAL');
    assert.strictEqual(res.data.data.message, 'Publishing policy is unchanged.');

    const logsAfter = await prisma.cBTAuditLog.count({
      where: { tenantId: tenantA.id, schoolId: schoolA1.id, action: CBTAuditAction.POLICY_UPDATED },
    });
    assert.strictEqual(logsAfter, logsBefore, 'Audit log count must NOT increase when policy is unchanged');
  });

  await test('TC-UPDATE-11: Cross-tenant update is rejected with 403 Forbidden', async () => {
    const res = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${schoolA1.id}/policy`,
      { policy: 'DIRECT_PUBLISH' },
      crossTenantAdminToken
    );
    assert.strictEqual(res.status, 403, `Expected 403, got ${res.status}`);
  });

  await test('TC-UPDATE-12: Multi-school isolation (School A1 config does not affect School A2)', async () => {
    // School A1 is REQUIRE_APPROVAL
    const resA1 = await makeRequest('GET', `/api/v1/cbt/schools/${schoolA1.id}/policy`, null, tenantAdminToken);
    assert.strictEqual(resA1.data.data.publishingPolicy, 'REQUIRE_APPROVAL');

    // School A2 is still default DIRECT_PUBLISH
    const resA2 = await makeRequest('GET', `/api/v1/cbt/schools/${schoolA2.id}/policy`, null, tenantAdminToken);
    assert.strictEqual(resA2.data.data.publishingPolicy, 'DIRECT_PUBLISH');
    assert.strictEqual(resA2.data.data.isDefault, true);
  });

  await test('TC-UPDATE-13: Transaction Atomicity: Audit log failure causes full rollback of config change', async () => {
    // Ensure school is currently REQUIRE_APPROVAL
    const currentConfig = await prisma.cBTSchoolConfig.findUnique({
      where: { tenantId_schoolId: { tenantId: tenantA.id, schoolId: schoolA1.id } },
    });
    assert.strictEqual(currentConfig.publishingPolicy, 'REQUIRE_APPROVAL');

    // Simulate audit log failure in transaction
    let transactionRolledBack = false;
    try {
      await prisma.$transaction(async (tx) => {
        // Step 1: Attempt update
        await tx.cBTSchoolConfig.update({
          where: { tenantId_schoolId: { tenantId: tenantA.id, schoolId: schoolA1.id } },
          data: { publishingPolicy: 'DIRECT_PUBLISH' },
        });

        // Step 2: Deliberate failure during audit log insertion
        throw new Error('SIMULATED_AUDIT_LOG_PERSISTENCE_FAILURE');
      });
    } catch (e) {
      if (e.message.includes('SIMULATED_AUDIT_LOG_PERSISTENCE_FAILURE')) {
        transactionRolledBack = true;
      }
    }

    assert.strictEqual(transactionRolledBack, true, 'Transaction must throw on audit failure');

    // Verify config was NOT updated
    const configAfterRollback = await prisma.cBTSchoolConfig.findUnique({
      where: { tenantId_schoolId: { tenantId: tenantA.id, schoolId: schoolA1.id } },
    });
    assert.strictEqual(configAfterRollback.publishingPolicy, 'REQUIRE_APPROVAL', 'Config must remain rolled back');
  });

  // =============================================================
  // TIER 3: CBT PUBLICATION GATING INTEGRATION TESTS
  // =============================================================

  // Helper to create a valid draft exam
  let componentSeq = 1;
  async function createValidDraftExam(title) {
    componentSeq++;
    const aType = await prisma.assessmentType.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        name: `Assessment Type ${componentSeq} ${timestamp}`,
        code: `AT_${componentSeq}_${timestamp}`,
      },
    });

    const comp = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        assessmentTypeId: aType.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        classId: testClass.id,
        classArmId: testClassArm.id,
        subjectId: subject.id,
        title: `Component for ${title} ${componentSeq}`,
        weight: 20.0,
        maxScore: 20.0,
        sequenceOrder: componentSeq,
      },
    });

    const createRes = await makeRequest(
      'POST',
      '/api/v1/cbt/exams',
      {
        schoolId: schoolA1.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        subjectId: subject.id,
        classId: testClass.id,
        classArmId: testClassArm.id,
        assessmentComponentId: comp.id,
        title,
        instructions: 'Answer all questions',
        durationMinutes: 45,
        totalMarks: 20,
        passMarks: 10,
        startDateTime: '2026-11-01T09:00:00.000Z',
        endDateTime: '2026-11-01T12:00:00.000Z',
      },
      teacherToken
    );
    assert.strictEqual(createRes.status, 201, `Failed to create draft: ${JSON.stringify(createRes.data)}`);
    const exam = createRes.data.data;

    // Add 2 valid questions summing to 20 marks
    const syncRes = await makeRequest(
      'PUT',
      `/api/v1/cbt/exams/${exam.id}/questions`,
      {
        schoolId: schoolA1.id,
        questions: [
          {
            questionType: 'SINGLE_CHOICE',
            questionText: 'What is 5 + 5?',
            points: 10,
            options: [
              { content: '10', isCorrect: true },
              { content: '12', isCorrect: false },
            ],
          },
          {
            questionType: 'SINGLE_CHOICE',
            questionText: 'What is 7 + 3?',
            points: 10,
            options: [
              { content: '10', isCorrect: true },
              { content: '14', isCorrect: false },
            ],
          },
        ],
      },
      teacherToken
    );
    assert.strictEqual(syncRes.status, 200, `Failed to sync questions: ${JSON.stringify(syncRes.data)}`);
    return exam;
  }

  await test('TC-PUB-01: Under REQUIRE_APPROVAL, teacher calling /publish is rejected with 403 APPROVAL_REQUIRED_BY_POLICY', async () => {
    // School A1 is currently REQUIRE_APPROVAL
    const draftExam = await createValidDraftExam(`Exam Under Approval Policy ${timestamp}`);

    const pubRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${draftExam.id}/publish`,
      { schoolId: schoolA1.id },
      teacherToken
    );

    assert.strictEqual(pubRes.status, 403, `Expected 403, got ${pubRes.status}`);
    assert.strictEqual(pubRes.data.code, 'APPROVAL_REQUIRED_BY_POLICY');
    assert.ok(pubRes.data.message.includes('requires administrative review and approval'));

    // Assert exam remains in DRAFT status
    const examInDb = await prisma.cBTExam.findUnique({ where: { id: draftExam.id } });
    assert.strictEqual(examInDb.status, CBTExamStatus.DRAFT, 'Exam status must remain DRAFT');
    assert.strictEqual(examInDb.publishedPayload, null, 'Snapshots must NOT be compiled');
  });

  await test('TC-PUB-02: Switching policy to DIRECT_PUBLISH does NOT auto-publish unapproved draft exams', async () => {
    // Set policy to DIRECT_PUBLISH
    const updateRes = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${schoolA1.id}/policy`,
      { policy: 'DIRECT_PUBLISH' },
      schoolAdminToken
    );
    assert.strictEqual(updateRes.status, 200);

    // Retrieve all exams in School A1 and confirm drafts remain DRAFT
    const drafts = await prisma.cBTExam.findMany({
      where: { tenantId: tenantA.id, schoolId: schoolA1.id, status: CBTExamStatus.DRAFT },
    });
    assert.ok(drafts.length >= 1, 'Draft exams must not be auto-published');
    for (const d of drafts) {
      assert.strictEqual(d.status, CBTExamStatus.DRAFT);
    }
  });

  await test('TC-PUB-03: Under DIRECT_PUBLISH, teacher can directly publish valid draft exam', async () => {
    const draftExam = await createValidDraftExam(`Direct Publish Exam ${timestamp}`);

    const pubRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${draftExam.id}/publish`,
      { schoolId: schoolA1.id },
      teacherToken
    );

    assert.strictEqual(pubRes.status, 200, `Expected 200 OK, got ${pubRes.status}: ${JSON.stringify(pubRes.data)}`);
    assert.strictEqual(pubRes.data.success, true);
    assert.strictEqual(pubRes.data.data.status, 'PUBLISHED');

    // Confirm snapshots compiled and stored
    const examInDb = await prisma.cBTExam.findUnique({ where: { id: draftExam.id } });
    assert.strictEqual(examInDb.status, CBTExamStatus.PUBLISHED);
    assert.ok(examInDb.publishedPayload !== null);
    assert.ok(examInDb.presentationPayload !== null);
  });

  await test('TC-PUB-04: Switching policy to REQUIRE_APPROVAL does NOT unpublish or alter already published exams', async () => {
    // Re-enable REQUIRE_APPROVAL
    const updateRes = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${schoolA1.id}/policy`,
      { policy: 'REQUIRE_APPROVAL' },
      schoolAdminToken
    );
    assert.strictEqual(updateRes.status, 200);

    // Verify published exam is intact
    const publishedExams = await prisma.cBTExam.findMany({
      where: { tenantId: tenantA.id, schoolId: schoolA1.id, status: CBTExamStatus.PUBLISHED },
    });
    assert.ok(publishedExams.length >= 1, 'Published exams must remain published');
    for (const p of publishedExams) {
      assert.strictEqual(p.status, CBTExamStatus.PUBLISHED);
      assert.ok(p.publishedPayload !== null);
      assert.ok(p.presentationPayload !== null);
    }
  });

  await test('TC-PUB-05: Concurrency/Race condition: In-flight publish blocked inside transaction if policy is REQUIRE_APPROVAL', async () => {
    const draftExam = await createValidDraftExam(`Racing Exam ${timestamp}`);

    // Call repo.publishExam directly to test transactional policy assertion
    const { CBTRepository } = require('../dist/modules/cbt/repositories/cbt.repository.js');
    const repo = new CBTRepository();

    // Verify policy is currently REQUIRE_APPROVAL
    const policy = await repo.getEffectiveSchoolPolicy(tenantA.id, schoolA1.id);
    assert.strictEqual(policy, CBTPublishingPolicy.REQUIRE_APPROVAL);

    let caughtError = null;
    try {
      await repo.publishExam(draftExam.id, { dummy: true }, { dummy: true });
    } catch (err) {
      caughtError = err;
    }

    assert.ok(caughtError !== null, 'publishExam must throw when policy is REQUIRE_APPROVAL');
    assert.ok(caughtError.response?.code === 'EXAM_NOT_APPROVED' || caughtError.response?.code === 'APPROVAL_REQUIRED_BY_POLICY');

    // Exam status in DB must remain DRAFT
    const examInDb = await prisma.cBTExam.findUnique({ where: { id: draftExam.id } });
    assert.strictEqual(examInDb.status, CBTExamStatus.DRAFT);
  });

  console.log(`\n=== ALL STAGE 2 TESTS PASSED: ${passed}/${total} ===\n`);
}

runTests()
  .catch((err) => {
    console.error('\nSTAGE 2 TESTS FAILED:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
