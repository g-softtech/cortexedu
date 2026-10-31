/**
 * SchoolOS v2 — CBT Administrative Role Authorization & Defect DEF-AUTH-01 Test Suite
 *
 * Validates backend and frontend role boundaries:
 * 1. Authoritative Administrative Roles:
 *    - Platform: SUPER_ADMIN
 *    - Tenant: TENANT_ADMIN
 *    - School: SCHOOL_ADMIN
 * 2. DEF-AUTH-01 Resolution:
 *    - Users holding solely PRINCIPAL (or other non-admin roles) are strictly DENIED
 *      administrative CBT access across all policy and approval endpoints (403 Forbidden).
 *    - Users holding both PRINCIPAL and SCHOOL_ADMIN are GRANTED administrative access
 *      via their authoritative SCHOOL_ADMIN assignment.
 */

const assert = require('node:assert');
const test = require('node:test');
const http = require('node:http');
const crypto = require('node:crypto');
const { PrismaClient, PlatformRole, AcademicStatus, SchoolStatus, StaffType, StaffStatus, Gender } = require('../../../packages/database');

const API_BASE = 'http://localhost:3005';
const TEST_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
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

test('SchoolOS v2 CBT Role Authorization & DEF-AUTH-01 Verification Suite', async (t) => {
  // Preflight Database Safety
  const dbCheck = await prisma.$queryRawUnsafe('SELECT current_database()');
  assert.strictEqual(
    dbCheck[0].current_database,
    'schoolos_v2_test',
    'Tests must run strictly against schoolos_v2_test'
  );

  const timestamp = Date.now();

  // 1. Setup Tenant and School
  const tenant = await prisma.tenant.create({
    data: {
      name: `Role Auth Tenant ${timestamp}`,
      slug: `role-auth-${timestamp}`,
      status: 'ACTIVE',
    },
  });

  const school = await prisma.school.create({
    data: {
      tenantId: tenant.id,
      name: `Role Auth School ${timestamp}`,
      code: `SCH_ROLE_${timestamp}`.slice(0, 16),
      status: SchoolStatus.ACTIVE,
    },
  });

  const campus = await prisma.campus.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      name: `Main Campus ${timestamp}`,
      code: `CMP_${timestamp}`.slice(0, 16),
      status: SchoolStatus.ACTIVE,
    },
  });

  // 2. Roles
  const schoolAdminRole = (await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } })) ||
    (await prisma.role.create({
      data: { code: 'SCHOOL_ADMIN', name: 'School Admin', description: 'School Administrator', isSystem: true },
    }));

  const tenantAdminRole = (await prisma.role.findFirst({ where: { code: 'TENANT_ADMIN' } })) ||
    (await prisma.role.create({
      data: { code: 'TENANT_ADMIN', name: 'Tenant Admin', description: 'Tenant Administrator', isSystem: true },
    }));

  const teacherRole = (await prisma.role.findFirst({ where: { code: 'TEACHER' } })) ||
    (await prisma.role.create({
      data: { code: 'TEACHER', name: 'Teacher', description: 'Teacher', isSystem: true },
    }));

  const principalRole = (await prisma.role.findFirst({ where: { tenantId: tenant.id, code: 'PRINCIPAL' } })) ||
    (await prisma.role.create({
      data: { tenantId: tenant.id, code: 'PRINCIPAL', name: 'Principal', description: 'School Principal', isSystem: false },
    }));

  // 3. User Helper
  async function createUserWithRoles(prefix, roleIds, platformRole = PlatformRole.USER) {
    const user = await prisma.user.create({
      data: {
        email: `${prefix.toLowerCase()}-${timestamp}@schoolos.test`,
        passwordHash: 'hash',
        firstName: prefix,
        lastName: 'User',
        platformRole,
        isActive: true,
        isSuspended: false,
      },
    });

    await prisma.tenantMembership.create({
      data: {
        tenantId: tenant.id,
        userId: user.id,
        status: 'ACTIVE',
        roleAssignments: {
          create: roleIds.map((roleId) => ({ roleId })),
        },
      },
    });

    await prisma.userSchoolAccess.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        userId: user.id,
        campusId: campus.id,
        status: 'ACTIVE',
      },
    });

    const staff = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        userId: user.id,
        primaryCampusId: campus.id,
        staffNumber: `SN-${prefix}-${timestamp}`.slice(0, 24),
        firstName: prefix,
        lastName: 'Staff',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1985-05-15'),
        joiningDate: new Date('2020-01-01'),
        staffType: StaffType.TEACHING,
        status: StaffStatus.ACTIVE,
      },
    });

    const token = createTestToken({
      sub: user.id,
      tenantId: tenant.id,
      schoolId: school.id,
      platformRole,
    });

    return { user, token, staff };
  }

  // Create Users for each role
  const principalOnly = await createUserWithRoles('PrincipalOnly', [principalRole.id]);
  const teacherOnly = await createUserWithRoles('TeacherOnly', [teacherRole.id]);
  const schoolAdmin = await createUserWithRoles('SchoolAdmin', [schoolAdminRole.id]);
  const tenantAdmin = await createUserWithRoles('TenantAdmin', [tenantAdminRole.id]);
  const superAdmin = await createUserWithRoles('SuperAdmin', [], PlatformRole.SUPER_ADMIN);
  const dualPrincipalSchoolAdmin = await createUserWithRoles('DualPrincipalAdmin', [principalRole.id, schoolAdminRole.id]);

  // Configure School Policy to REQUIRE_APPROVAL
  await prisma.cBTSchoolConfig.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      publishingPolicy: 'REQUIRE_APPROVAL',
      updatedByUserId: schoolAdmin.user.id,
    },
  });

  // Create Teacher Staff & Academic Context
  const academicYear = await prisma.academicYear.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      name: `AY-${timestamp}`,
      code: `AY-${timestamp}`.slice(0, 16),
      startDate: new Date('2026-09-01'),
      endDate: new Date('2027-07-31'),
      status: AcademicStatus.ACTIVE,
    },
  });

  const term = await prisma.academicTerm.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      name: 'Term 1',
      code: `T1_${timestamp}`.slice(0, 16),
      startDate: new Date('2026-09-01'),
      endDate: new Date('2026-12-15'),
      status: AcademicStatus.ACTIVE,
    },
  });

  const subjectCode = `CS_${timestamp}`.slice(0, 16);
  const subject = await prisma.subject.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      name: 'Computer Science',
      normalizedName: 'computer science',
      code: subjectCode,
      normalizedCode: subjectCode.toLowerCase(),
      status: AcademicStatus.ACTIVE,
    },
  });

  const classCohort = await prisma.class.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      name: 'Grade 10',
      code: `G10_${timestamp}`.slice(0, 16),
      status: AcademicStatus.ACTIVE,
    },
  });

  const classArm = await prisma.classArm.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      classId: classCohort.id,
      campusId: campus.id,
      name: 'Alpha',
      code: `G10A_${timestamp}`.slice(0, 16),
      capacity: 30,
      status: AcademicStatus.ACTIVE,
    },
  });

  await prisma.teacherSubjectAssignment.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      staffProfileId: teacherOnly.staff.id,
      academicYearId: academicYear.id,
      subjectId: subject.id,
      classId: classCohort.id,
      classArmId: classArm.id,
      role: 'PRIMARY',
      status: 'ACTIVE',
    },
  });

  const assessmentType = await prisma.assessmentType.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      name: `Continuous Assessment ${timestamp}`,
      code: `CA_${timestamp}`.slice(0, 16),
    },
  });

  const assessmentComponent = await prisma.assessmentComponent.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      assessmentTypeId: assessmentType.id,
      academicYearId: academicYear.id,
      termId: term.id,
      subjectId: subject.id,
      classId: classCohort.id,
      classArmId: classArm.id,
      title: `CBT Test CA ${timestamp}`,
      weight: 10.0,
      maxScore: 10.0,
    },
  });

  // Create an exam in PENDING_APPROVAL status
  const exam = await prisma.cBTExam.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      termId: term.id,
      subjectId: subject.id,
      classId: classCohort.id,
      classArmId: classArm.id,
      assessmentComponentId: assessmentComponent.id,
      authorId: teacherOnly.staff.id,
      title: `CS Midterm ${timestamp}`,
      durationMinutes: 45,
      totalMarks: 10.0,
      passMarks: 5.0,
      startDateTime: new Date(Date.now() + 3600000),
      endDateTime: new Date(Date.now() + 18000000),
      status: 'PENDING_APPROVAL',
      submittedBy: teacherOnly.user.id,
      submittedAt: new Date(),
      version: 2,
    },
  });

  // =========================================================================
  // TEST SUITE: BACKEND AUTHORIZATION ENFORCEMENT
  // =========================================================================

  await t.test('1. Policy PUT Endpoint: Non-admins (PRINCIPAL, TEACHER) rejected with 403; Admins allowed', async () => {
    // Principal alone -> 403 Forbidden
    const principalRes = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${school.id}/policy`,
      { policy: 'DIRECT_PUBLISH' },
      principalOnly.token
    );
    assert.strictEqual(principalRes.status, 403, 'PRINCIPAL alone must be rejected with 403');
    assert.strictEqual(principalRes.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');

    // Teacher alone -> 403 Forbidden
    const teacherRes = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${school.id}/policy`,
      { policy: 'DIRECT_PUBLISH' },
      teacherOnly.token
    );
    assert.strictEqual(teacherRes.status, 403, 'TEACHER must be rejected with 403');
    assert.strictEqual(teacherRes.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');

    // School Admin -> 200 OK
    const schoolAdminRes = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${school.id}/policy`,
      { policy: 'DIRECT_PUBLISH' },
      schoolAdmin.token
    );
    assert.strictEqual(schoolAdminRes.status, 200, 'SCHOOL_ADMIN must be allowed to update policy');

    // Dual Role (PRINCIPAL + SCHOOL_ADMIN) -> 200 OK
    const dualRes = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${school.id}/policy`,
      { policy: 'REQUIRE_APPROVAL' },
      dualPrincipalSchoolAdmin.token
    );
    assert.strictEqual(dualRes.status, 200, 'User with SCHOOL_ADMIN must be allowed even if also PRINCIPAL');
  });

  await t.test('2. Approval Queue GET: Non-admins (PRINCIPAL, TEACHER) rejected with 403; Admins allowed', async () => {
    // Principal alone -> 403 Forbidden
    const principalRes = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${school.id}`,
      null,
      principalOnly.token
    );
    assert.strictEqual(principalRes.status, 403, 'PRINCIPAL alone must be rejected with 403 on approval queue');
    assert.strictEqual(principalRes.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');

    // Teacher alone -> 403 Forbidden
    const teacherRes = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${school.id}`,
      null,
      teacherOnly.token
    );
    assert.strictEqual(teacherRes.status, 403, 'TEACHER must be rejected with 403 on approval queue');
    assert.strictEqual(teacherRes.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');

    // School Admin -> 200 OK
    const schoolAdminRes = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${school.id}`,
      null,
      schoolAdmin.token
    );
    assert.strictEqual(schoolAdminRes.status, 200, 'SCHOOL_ADMIN must be allowed to view approval queue');

    // Tenant Admin -> 200 OK
    const tenantAdminRes = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${school.id}`,
      null,
      tenantAdmin.token
    );
    assert.strictEqual(tenantAdminRes.status, 200, 'TENANT_ADMIN must be allowed to view approval queue');

    // Super Admin -> 200 OK
    const superAdminRes = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${school.id}`,
      null,
      superAdmin.token
    );
    assert.strictEqual(superAdminRes.status, 200, 'SUPER_ADMIN must be allowed to view approval queue');

    // Dual Role (PRINCIPAL + SCHOOL_ADMIN) -> 200 OK
    const dualRes = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${school.id}`,
      null,
      dualPrincipalSchoolAdmin.token
    );
    assert.strictEqual(dualRes.status, 200, 'Dual PRINCIPAL + SCHOOL_ADMIN must be allowed to view queue');
  });

  await t.test('3. Approve Endpoint POST: Non-admins (PRINCIPAL, TEACHER) rejected with 403', async () => {
    // Principal alone -> 403 Forbidden
    const principalRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${exam.id}/approve`,
      { schoolId: school.id, comments: 'Principal attempt' },
      principalOnly.token
    );
    assert.strictEqual(principalRes.status, 403, 'PRINCIPAL alone must be rejected with 403 on approve');
    assert.strictEqual(principalRes.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');

    // Teacher alone -> 403 Forbidden
    const teacherRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${exam.id}/approve`,
      { schoolId: school.id, comments: 'Teacher attempt' },
      teacherOnly.token
    );
    assert.strictEqual(teacherRes.status, 403, 'TEACHER must be rejected with 403 on approve');
    assert.strictEqual(teacherRes.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');
  });

  await t.test('4. Return for Correction POST: Non-admins (PRINCIPAL, TEACHER) rejected with 403', async () => {
    // Principal alone -> 403 Forbidden
    const principalRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${exam.id}/return`,
      { schoolId: school.id, reason: 'Valid reason exceeding 5 chars' },
      principalOnly.token
    );
    assert.strictEqual(principalRes.status, 403, 'PRINCIPAL alone must be rejected with 403 on return');
    assert.strictEqual(principalRes.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');

    // Teacher alone -> 403 Forbidden
    const teacherRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${exam.id}/return`,
      { schoolId: school.id, reason: 'Valid reason exceeding 5 chars' },
      teacherOnly.token
    );
    assert.strictEqual(teacherRes.status, 403, 'TEACHER must be rejected with 403 on return');
    assert.strictEqual(teacherRes.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');
  });

  await t.test('5. Publish under REQUIRE_APPROVAL: Non-admins (PRINCIPAL, TEACHER) rejected with 403; Admin passes role gate', async () => {
    // Under REQUIRE_APPROVAL, direct publication by non-admin is rejected with APPROVAL_REQUIRED_BY_POLICY (403)
    const principalRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${exam.id}/publish`,
      { schoolId: school.id },
      principalOnly.token
    );
    assert.strictEqual(principalRes.status, 403, 'PRINCIPAL alone must be rejected with 403 on publish');
    assert.strictEqual(principalRes.data.code, 'APPROVAL_REQUIRED_BY_POLICY');

    // Teacher alone -> 403 Forbidden
    const teacherRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${exam.id}/publish`,
      { schoolId: school.id },
      teacherOnly.token
    );
    assert.strictEqual(teacherRes.status, 403, 'TEACHER must be rejected with 403 on publish');
    assert.strictEqual(teacherRes.data.code, 'APPROVAL_REQUIRED_BY_POLICY');

    // School Admin passes role check (reaches exam status validation -> 409 Conflict: EXAM_NOT_APPROVED)
    const schoolAdminRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${exam.id}/publish`,
      { schoolId: school.id },
      schoolAdmin.token
    );
    assert.strictEqual(schoolAdminRes.status, 409, 'SCHOOL_ADMIN passes role gate and reaches status validation');
    assert.strictEqual(schoolAdminRes.data.code, 'EXAM_NOT_APPROVED');
  });
});
