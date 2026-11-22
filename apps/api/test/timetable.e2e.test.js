/**
 * SchoolOS v2 — Timetable Stage 2 API E2E Test Suite
 * Targets NestJS API server on port 3039 against schoolos_v2_test (PostgreSQL 16)
 * Runtime user: schoolos (least-privilege)
 */

const http = require('http');
const assert = require('assert');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const {
  PrismaClient,
  PlatformRole,
  TenantStatus,
  SchoolStatus,
  StaffStatus,
  SubjectStatus,
  Gender,
  DayOfWeek,
  PeriodSlotType,
  VenueType,
  VenueStatus,
  TimetableScheduleStatus,
  OfferingType,
  OfferingStatus,
  AssignmentRole,
  AssignmentStatus,
} = require('../node_modules/@schoolos/database');
const { ConflictDetectorService } = require('../dist/modules/timetable/services/conflict-detector.service');

const TEST_PORT = process.env.TEST_PORT || 3005;
const API_BASE = `http://127.0.0.1:${TEST_PORT}`;
const TEST_DB_URL =
  process.env.DATABASE_URL ||
  'postgresql://schoolos:schoolos_password@127.0.0.1:5432/schoolos_v2_test';

const prisma = new PrismaClient({
  datasources: {
    db: { url: TEST_DB_URL },
  },
});

function makeRequest(method, urlPath, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, API_BASE);
    const reqHeaders = {
      'Content-Type': 'application/json',
      ...headers,
    };

    let postData = null;
    if (body) {
      postData = JSON.stringify(body);
      reqHeaders['Content-Length'] = Buffer.byteLength(postData);
    }

    const req = http.request(
      url,
      {
        method,
        headers: reqHeaders,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          let parsed;
          try {
            parsed = JSON.parse(data);
          } catch {
            parsed = data;
          }
          resolve({ status: res.statusCode, body: parsed });
        });
      }
    );

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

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

async function queryApiDatabaseIdentity() {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${TEST_PORT}/api/v1/health`, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          resolve({ ok: res.statusCode === 200, database: parsed.database, error: null });
        } catch (e) {
          resolve({ ok: false, database: null, error: e.message });
        }
      });
    });
    req.on('error', (err) => resolve({ ok: false, database: null, error: err.message }));
    req.setTimeout(1500, () => {
      req.destroy();
      resolve({ ok: false, database: null, error: 'Timeout' });
    });
  });
}

async function runTimetableE2ETests() {
  console.log('================================================================');
  console.log('  SCHOOLOS V2: TIMETABLE STAGE 2 API E2E TEST SUITE');
  console.log(`  Target: ${API_BASE} against schoolos_v2_test`);
  console.log('================================================================\n');

  let serverProcess = null;
  const initialCheck = await queryApiDatabaseIdentity();

  if (initialCheck.ok) {
    console.log(`[SETUP] Reusing existing healthy API server on port ${TEST_PORT}...\n`);
  } else {
    console.log(`[SETUP] Spawning dedicated test API server on port ${TEST_PORT}...`);
    const apiEntry = path.resolve(__dirname, '../dist/main.js');

    serverProcess = spawn('node', [apiEntry], {
      cwd: path.resolve(__dirname, '..'),
      env: {
        ...process.env,
        PORT: String(TEST_PORT),
        DATABASE_URL: TEST_DB_URL,
        DIRECT_URL: TEST_DB_URL,
        JWT_SECRET: 'schoolos-v2-local-dev-secret-key-32charsmin!',
        JWT_EXPIRES_IN: '15m',
        NODE_ENV: 'test',
      },
      stdio: 'pipe',
    });

    serverProcess.on('error', (err) => {
      console.error('[API Server ERROR]:', err);
    });

    serverProcess.stdout.on('data', (d) => {
      // console.log('[API Server STDOUT]:', d.toString().trim());
    });

    serverProcess.stderr.on('data', (d) => {
      const s = d.toString();
      if (!s.includes('ExperimentalWarning')) {
        console.error('[API Server STDERR]:', s.trim());
      }
    });

    let serverReady = false;
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const health = await queryApiDatabaseIdentity();
      if (health.ok) {
        serverReady = true;
        console.log(`[SETUP] API server live on port ${TEST_PORT}.\n`);
        break;
      }
    }

    if (!serverReady) {
      throw new Error(`Failed to start test API server on port ${TEST_PORT}`);
    }
  }

  const timestamp = Date.now();
  const tenantId = crypto.randomUUID();
  const schoolId = crypto.randomUUID();
  const campusId = crypto.randomUUID();
  const otherCampusId = crypto.randomUUID();
  const otherTenantId = crypto.randomUUID();
  const otherSchoolId = crypto.randomUUID();

  const academicYearId = crypto.randomUUID();
  const termId = crypto.randomUUID();

  const adminUserId = crypto.randomUUID();
  const teacherUserId1 = crypto.randomUUID();
  const teacherUserId2 = crypto.randomUUID();
  const unassignedTeacherUserId = crypto.randomUUID();
  const otherTenantUserId = crypto.randomUUID();

  const teacherProfileId1 = crypto.randomUUID();
  const teacherProfileId2 = crypto.randomUUID();
  const unassignedStaffId = crypto.randomUUID();

  const classId = crypto.randomUUID();
  const classId2 = crypto.randomUUID();
  const classArmId = crypto.randomUUID();

  const mathSubjectId = crypto.randomUUID();
  const engSubjectId = crypto.randomUUID();
  const phySubjectId = crypto.randomUUID();
  const chmSubjectId = crypto.randomUUID();
  const bioSubjectId = crypto.randomUUID();

  const adminHeaders = {
    'x-user-id': adminUserId,
    'x-school-id': schoolId,
  };
  const teacherHeaders = {
    'x-user-id': teacherUserId1,
    'x-school-id': schoolId,
  };
  const otherTenantHeaders = {
    'x-user-id': otherTenantUserId,
    'x-school-id': otherSchoolId,
  };

  try {
    console.log('[SETUP] Provisioning isolated database fixtures on schoolos_v2_test...');

    // 1. Tenants & Schools
    await prisma.tenant.create({
      data: {
        id: tenantId,
        name: `Timetable Test Tenant ${timestamp}`,
        slug: `tt-tenant-${timestamp}`,
        status: TenantStatus.ACTIVE,
      },
    });

    await prisma.tenant.create({
      data: {
        id: otherTenantId,
        name: `Other Test Tenant ${timestamp}`,
        slug: `other-tt-${timestamp}`,
        status: TenantStatus.ACTIVE,
      },
    });

    await prisma.school.create({
      data: {
        id: schoolId,
        tenantId,
        name: 'Main Secondary School',
        code: `MSS-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });

    await prisma.school.create({
      data: {
        id: otherSchoolId,
        tenantId: otherTenantId,
        name: 'Other Secondary School',
        code: `OSS-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });

    await prisma.campus.create({
      data: {
        id: campusId,
        tenantId,
        schoolId,
        name: 'Main Campus',
        code: `MC-${timestamp}`,
      },
    });

    await prisma.campus.create({
      data: {
        id: otherCampusId,
        tenantId,
        schoolId,
        name: 'Annex Campus',
        code: `AC-${timestamp}`,
      },
    });

    // 2. Roles
    const adminRole = await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } });
    const teacherRole = await prisma.role.findFirst({ where: { code: 'TEACHER' } });

    // 3. Users & Memberships
    await prisma.user.create({
      data: {
        id: adminUserId,
        email: `admin-${timestamp}@timetable.test`,
        passwordHash: 'hash',
        firstName: 'School',
        lastName: 'Admin',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId,
            status: 'ACTIVE',
            ...(adminRole ? { roleAssignments: { create: { roleId: adminRole.id } } } : {}),
          },
        },
        schoolAccess: {
          create: { tenantId, schoolId, campusId, status: 'ACTIVE' },
        },
      },
    });

    await prisma.user.create({
      data: {
        id: teacherUserId1,
        email: `teacher1-${timestamp}@timetable.test`,
        passwordHash: 'hash',
        firstName: 'Ada',
        lastName: 'Lovelace',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId,
            status: 'ACTIVE',
            ...(teacherRole ? { roleAssignments: { create: { roleId: teacherRole.id } } } : {}),
          },
        },
        schoolAccess: {
          create: { tenantId, schoolId, campusId, status: 'ACTIVE' },
        },
      },
    });

    await prisma.user.create({
      data: {
        id: teacherUserId2,
        email: `teacher2-${timestamp}@timetable.test`,
        passwordHash: 'hash',
        firstName: 'Alan',
        lastName: 'Turing',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId,
            status: 'ACTIVE',
            ...(teacherRole ? { roleAssignments: { create: { roleId: teacherRole.id } } } : {}),
          },
        },
        schoolAccess: {
          create: { tenantId, schoolId, campusId, status: 'ACTIVE' },
        },
      },
    });

    await prisma.user.create({
      data: {
        id: unassignedTeacherUserId,
        email: `unassigned-${timestamp}@timetable.test`,
        passwordHash: 'hash',
        firstName: 'Unassigned',
        lastName: 'Teacher',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId,
            status: 'ACTIVE',
            ...(teacherRole ? { roleAssignments: { create: { roleId: teacherRole.id } } } : {}),
          },
        },
        schoolAccess: {
          create: { tenantId, schoolId, campusId, status: 'ACTIVE' },
        },
      },
    });

    await prisma.user.create({
      data: {
        id: otherTenantUserId,
        email: `other-${timestamp}@timetable.test`,
        passwordHash: 'hash',
        firstName: 'Other',
        lastName: 'TenantUser',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId: otherTenantId,
            status: 'ACTIVE',
            ...(adminRole ? { roleAssignments: { create: { roleId: adminRole.id } } } : {}),
          },
        },
        schoolAccess: {
          create: { tenantId: otherTenantId, schoolId: otherSchoolId, status: 'ACTIVE' },
        },
      },
    });

    // 4. Staff Profiles
    await prisma.staffProfile.create({
      data: {
        id: teacherProfileId1,
        tenantId,
        schoolId,
        userId: teacherUserId1,
        primaryCampusId: campusId,
        staffNumber: `STF-TT1-${timestamp}`,
        firstName: 'Ada',
        lastName: 'Lovelace',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1990-01-01'),
        status: StaffStatus.ACTIVE,
      },
    });

    await prisma.staffProfile.create({
      data: {
        id: teacherProfileId2,
        tenantId,
        schoolId,
        userId: teacherUserId2,
        primaryCampusId: campusId,
        staffNumber: `STF-TT2-${timestamp}`,
        firstName: 'Alan',
        lastName: 'Turing',
        gender: Gender.MALE,
        dateOfBirth: new Date('1992-06-23'),
        status: StaffStatus.ACTIVE,
      },
    });

    await prisma.staffProfile.create({
      data: {
        id: unassignedStaffId,
        tenantId,
        schoolId,
        userId: unassignedTeacherUserId,
        primaryCampusId: campusId,
        staffNumber: `STF-TT3-${timestamp}`,
        firstName: 'Unassigned',
        lastName: 'Staff',
        gender: Gender.MALE,
        dateOfBirth: new Date('1995-10-10'),
        status: StaffStatus.ACTIVE,
      },
    });

    await prisma.staffCampusAllocation.create({
      data: {
        tenantId,
        schoolId,
        staffProfileId: teacherProfileId1,
        campusId,
        isPrimary: true,
      },
    });

    await prisma.staffCampusAllocation.create({
      data: {
        tenantId,
        schoolId,
        staffProfileId: teacherProfileId2,
        campusId,
        isPrimary: true,
      },
    });

    // 5. Academic Year & Term
    await prisma.academicYear.create({
      data: {
        id: academicYearId,
        tenantId,
        schoolId,
        name: '2026/2027 Academic Session',
        code: `AY-TT-${timestamp}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
      },
    });

    await prisma.academicTerm.create({
      data: {
        id: termId,
        tenantId,
        schoolId,
        academicYearId,
        name: 'First Term',
        code: `TERM1-TT-${timestamp}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        isCurrent: true,
      },
    });

    // 6. Class & Class Arm
    await prisma.class.create({
      data: {
        id: classId,
        tenantId,
        schoolId,
        name: 'Senior Secondary 1',
        code: `SS1-TT-${timestamp}`,
      },
    });

    await prisma.class.create({
      data: {
        id: classId2,
        tenantId,
        schoolId,
        name: 'Senior Secondary 2',
        code: `SS2-TT-${timestamp}`,
      },
    });

    await prisma.classArm.create({
      data: {
        id: classArmId,
        tenantId,
        schoolId,
        classId,
        name: 'Gold',
        code: `SS1-GOLD-${timestamp}`,
      },
    });

    // 7. Subjects
    const subjectsData = [
      { id: mathSubjectId, name: 'Mathematics', code: `MTH-${timestamp}` },
      { id: engSubjectId, name: 'English Language', code: `ENG-${timestamp}` },
      { id: phySubjectId, name: 'Physics', code: `PHY-${timestamp}` },
      { id: chmSubjectId, name: 'Chemistry', code: `CHM-${timestamp}` },
      { id: bioSubjectId, name: 'Biology', code: `BIO-${timestamp}` },
    ];

    for (const sub of subjectsData) {
      await prisma.subject.create({
        data: {
          id: sub.id,
          tenantId,
          schoolId,
          name: sub.name,
          normalizedName: sub.name.toLowerCase().replace(/\s+/g, '-'),
          code: sub.code,
          normalizedCode: sub.code.toLowerCase(),
          status: SubjectStatus.ACTIVE,
        },
      });
    }

    // 8. Class Subject Offerings (40-Period Curriculum Model)
    // SS1 Curriculum: Math (8), Eng (8), Phy (8), Chm (8), Bio (8) = 40 periods/week
    const offeringsData = [
      { subjectId: mathSubjectId, periodsPerWeek: 8 },
      { subjectId: engSubjectId, periodsPerWeek: 8 },
      { subjectId: phySubjectId, periodsPerWeek: 8 },
      { subjectId: chmSubjectId, periodsPerWeek: 8 },
      { subjectId: bioSubjectId, periodsPerWeek: 8 },
    ];

    for (const off of offeringsData) {
      await prisma.classSubjectOffering.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          classId,
          classArmId: null, // class-wide offering
          subjectId: off.subjectId,
          periodsPerWeek: off.periodsPerWeek,
          offeringType: OfferingType.COMPULSORY,
          status: OfferingStatus.ACTIVE,
        },
      });
    }

    // 9. Teacher Subject Assignments
    // Teacher 1: Math, Physics
    // Teacher 2: English, Chemistry, Biology
    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        classId,
        classArmId: null,
        subjectId: mathSubjectId,
        staffProfileId: teacherProfileId1,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        classId,
        classArmId: null,
        subjectId: phySubjectId,
        staffProfileId: teacherProfileId1,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        classId,
        classArmId: null,
        subjectId: engSubjectId,
        staffProfileId: teacherProfileId2,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        classId,
        classArmId: null,
        subjectId: chmSubjectId,
        staffProfileId: teacherProfileId2,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        classId,
        classArmId: null,
        subjectId: bioSubjectId,
        staffProfileId: teacherProfileId2,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });

    // Offerings and assignments for Class 2 (for conflict testing)
    await prisma.classSubjectOffering.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        classId: classId2,
        subjectId: phySubjectId,
        periodsPerWeek: 8,
        offeringType: OfferingType.COMPULSORY,
        status: OfferingStatus.ACTIVE,
      },
    });

    await prisma.classSubjectOffering.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        classId: classId2,
        subjectId: engSubjectId,
        periodsPerWeek: 8,
        offeringType: OfferingType.COMPULSORY,
        status: OfferingStatus.ACTIVE,
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        classId: classId2,
        classArmId: null,
        subjectId: phySubjectId,
        staffProfileId: teacherProfileId1,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        classId: classId2,
        classArmId: null,
        subjectId: engSubjectId,
        staffProfileId: teacherProfileId2,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });

    console.log('[SETUP] Isolated database fixtures successfully provisioned.\n');

    // =========================================================================
    // TEST PHASE 1: CLASSROOM VENUES API
    // =========================================================================
    let venueClassroomId = null;
    let venueLabId = null;
    let venueHallId = null;

    await test('POST /api/v1/timetable/venues — Admin creates classroom venue', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/timetable/venues',
        {
          campusId,
          name: 'Room 101',
          code: `R101-${timestamp}`,
          type: VenueType.CLASSROOM,
          capacity: 40,
        },
        adminHeaders
      );
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.name, 'Room 101');
      assert.strictEqual(res.body.type, VenueType.CLASSROOM);
      assert.strictEqual(res.body.capacity, 40);
      assert.strictEqual(res.body.status, VenueStatus.AVAILABLE);
      venueClassroomId = res.body.id;
    });

    await test('POST /api/v1/timetable/venues — Admin creates lab and hall venues', async () => {
      const resLab = await makeRequest(
        'POST',
        '/api/v1/timetable/venues',
        {
          campusId,
          name: 'Physics Lab',
          code: `PLAB-${timestamp}`,
          type: VenueType.LABORATORY,
          capacity: 30,
        },
        adminHeaders
      );
      assert.strictEqual(resLab.status, 201);
      venueLabId = resLab.body.id;

      const resHall = await makeRequest(
        'POST',
        '/api/v1/timetable/venues',
        {
          campusId,
          name: 'Main Assembly Hall',
          code: `HALL-${timestamp}`,
          type: VenueType.HALL,
          capacity: 500,
        },
        adminHeaders
      );
      assert.strictEqual(resHall.status, 201);
      venueHallId = resHall.body.id;
    });

    await test('POST /api/v1/timetable/venues — Non-admin teacher mutation is rejected with 403', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/timetable/venues',
        {
          campusId,
          name: 'Unauthorized Room',
          type: VenueType.CLASSROOM,
          capacity: 30,
        },
        teacherHeaders
      );
      assert.strictEqual(res.status, 403);
    });

    await test('GET /api/v1/timetable/venues — Query venues with filters', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/timetable/venues?campusId=${campusId}&type=${VenueType.CLASSROOM}`,
        null,
        adminHeaders
      );
      assert.strictEqual(res.status, 200);
      assert(Array.isArray(res.body));
      assert(res.body.some((v) => v.id === venueClassroomId));
    });

    await test('GET /api/v1/timetable/venues/:id — Fetch venue by ID', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/timetable/venues/${venueClassroomId}`,
        null,
        teacherHeaders
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.id, venueClassroomId);
      assert.strictEqual(res.body.name, 'Room 101');
    });

    await test('PATCH /api/v1/timetable/venues/:id — Admin updates venue capacity', async () => {
      const res = await makeRequest(
        'PATCH',
        `/api/v1/timetable/venues/${venueClassroomId}`,
        { capacity: 45 },
        adminHeaders
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.capacity, 45);
    });

    // =========================================================================
    // TEST PHASE 2: BELL SCHEDULES & PERIOD SLOTS API
    // =========================================================================
    let bellScheduleId = null;
    let periodSlotIds = [];
    let breakSlotId = null;

    await test('POST /api/v1/timetable/bell-schedules — Admin creates 40-period bell schedule', async () => {
      const slotsPayload = [
        { name: 'Period 1', periodOrder: 1, slotType: PeriodSlotType.LESSON, startTime: '08:00', endTime: '08:45' },
        { name: 'Period 2', periodOrder: 2, slotType: PeriodSlotType.LESSON, startTime: '08:45', endTime: '09:30' },
        { name: 'Period 3', periodOrder: 3, slotType: PeriodSlotType.LESSON, startTime: '09:30', endTime: '10:15' },
        { name: 'Morning Break', periodOrder: 4, slotType: PeriodSlotType.BREAK, startTime: '10:15', endTime: '10:45' },
        { name: 'Period 4', periodOrder: 5, slotType: PeriodSlotType.LESSON, startTime: '10:45', endTime: '11:30' },
        { name: 'Period 5', periodOrder: 6, slotType: PeriodSlotType.LESSON, startTime: '11:30', endTime: '12:15' },
        { name: 'Period 6', periodOrder: 7, slotType: PeriodSlotType.LESSON, startTime: '12:15', endTime: '13:00' },
        { name: 'Lunch Break', periodOrder: 8, slotType: PeriodSlotType.BREAK, startTime: '13:00', endTime: '13:45' },
        { name: 'Period 7', periodOrder: 9, slotType: PeriodSlotType.LESSON, startTime: '13:45', endTime: '14:30' },
        { name: 'Period 8', periodOrder: 10, slotType: PeriodSlotType.LESSON, startTime: '14:30', endTime: '15:15' },
      ];

      const res = await makeRequest(
        'POST',
        '/api/v1/timetable/bell-schedules',
        {
          academicYearId,
          campusId,
          name: 'Standard 40-Period Secondary Schedule',
          description: '8 teaching periods per day across 5 weekdays',
          isDefault: true,
          slots: slotsPayload,
        },
        adminHeaders
      );

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.name, 'Standard 40-Period Secondary Schedule');
      assert.strictEqual(res.body.slots.length, 10);
      bellScheduleId = res.body.id;

      periodSlotIds = res.body.slots
        .filter((s) => s.slotType === PeriodSlotType.LESSON)
        .map((s) => s.id);
      breakSlotId = res.body.slots.find((s) => s.slotType === PeriodSlotType.BREAK)?.id;

      assert.strictEqual(periodSlotIds.length, 8);
      assert(breakSlotId !== null);
    });

    await test('POST /api/v1/timetable/bell-schedules — Teacher creation is rejected with 403', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/timetable/bell-schedules',
        {
          academicYearId,
          name: 'Unauthorized Bell Schedule',
          slots: [
            { name: 'P1', periodOrder: 1, startTime: '08:00', endTime: '09:00' },
          ],
        },
        teacherHeaders
      );
      assert.strictEqual(res.status, 403);
    });

    await test('GET /api/v1/timetable/bell-schedules/:id — Retrieve bell schedule with ordered slots', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/timetable/bell-schedules/${bellScheduleId}`,
        null,
        teacherHeaders
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.id, bellScheduleId);
      assert.strictEqual(res.body.slots.length, 10);
      // Verify ordering
      for (let i = 0; i < res.body.slots.length - 1; i++) {
        assert(res.body.slots[i].periodOrder < res.body.slots[i + 1].periodOrder);
      }
    });

    // =========================================================================
    // TEST PHASE 3: TIMETABLE SCHEDULES LIFECYCLE (DRAFT)
    // =========================================================================
    let scheduleId1 = null;
    let scheduleId2 = null;

    await test('POST /api/v1/timetable/schedules — Admin creates timetable schedule in DRAFT', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/timetable/schedules',
        {
          academicYearId,
          academicTermId: termId,
          campusId,
          bellScheduleId,
          name: 'Term 1 Main Timetable Draft',
          description: 'Initial weekly master timetable draft',
        },
        adminHeaders
      );

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.status, TimetableScheduleStatus.DRAFT);
      assert.strictEqual(res.body.name, 'Term 1 Main Timetable Draft');
      scheduleId1 = res.body.id;
    });

    await test('GET /api/v1/timetable/schedules — Query schedules by status and term', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/timetable/schedules?academicTermId=${termId}&status=${TimetableScheduleStatus.DRAFT}`,
        null,
        adminHeaders
      );
      assert.strictEqual(res.status, 200);
      assert(Array.isArray(res.body));
      assert(res.body.some((s) => s.id === scheduleId1));
    });

    await test('PATCH /api/v1/timetable/schedules/:id — Admin updates schedule metadata', async () => {
      const res = await makeRequest(
        'PATCH',
        `/api/v1/timetable/schedules/${scheduleId1}`,
        { description: 'Updated weekly master timetable draft' },
        adminHeaders
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.description, 'Updated weekly master timetable draft');
    });

    // =========================================================================
    // TEST PHASE 4: GRID ENTRY ALLOCATIONS (SINGLE & BATCH CRUD)
    // =========================================================================
    let crudScheduleId = null;
    let createdEntryId = null;

    await test('POST /api/v1/timetable/schedules/:id/entries — Create single grid entry', async () => {
      const resSchedule = await makeRequest(
        'POST',
        '/api/v1/timetable/schedules',
        {
          academicYearId,
          academicTermId: termId,
          campusId,
          bellScheduleId,
          name: 'CRUD Entry Test Schedule',
        },
        adminHeaders
      );
      assert.strictEqual(resSchedule.status, 201);
      crudScheduleId = resSchedule.body.id;

      const res = await makeRequest(
        'POST',
        `/api/v1/timetable/schedules/${crudScheduleId}/entries`,
        {
          classId,
          classArmId: null,
          subjectId: mathSubjectId,
          staffProfileId: teacherProfileId1,
          venueId: venueClassroomId,
          periodSlotId: periodSlotIds[0],
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:00',
          endTime: '08:45',
        },
        adminHeaders
      );
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.dayOfWeek, DayOfWeek.MONDAY);
      assert.strictEqual(res.body.startTime, '08:00');
      assert.strictEqual(res.body.endTime, '08:45');
      createdEntryId = res.body.id;
    });

    await test('PATCH /api/v1/timetable/schedules/:id/entries/:entryId — Update single entry', async () => {
      const res = await makeRequest(
        'PATCH',
        `/api/v1/timetable/schedules/${crudScheduleId}/entries/${createdEntryId}`,
        { venueId: venueLabId },
        adminHeaders
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.venueId, venueLabId);
    });

    await test('DELETE /api/v1/timetable/schedules/:id/entries/:entryId — Delete single entry', async () => {
      const res = await makeRequest(
        'DELETE',
        `/api/v1/timetable/schedules/${crudScheduleId}/entries/${createdEntryId}`,
        null,
        adminHeaders
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
    });

    // =========================================================================
    // TEST PHASE 5: CONFLICT DETECTION ENGINE (HARD & SOFT CONFLICTS)
    // =========================================================================
    let conflictScheduleId = null;

    await test('Conflict Detector — Detects TEACHER_COLLISION (Hard Conflict)', async () => {
      const resConflict = await makeRequest(
        'POST',
        '/api/v1/timetable/schedules',
        {
          academicYearId,
          academicTermId: termId,
          campusId,
          bellScheduleId,
          name: 'Conflict Audit Test Schedule',
        },
        adminHeaders
      );
      assert.strictEqual(resConflict.status, 201);
      conflictScheduleId = resConflict.body.id;

      const detector = new ConflictDetectorService();
      const analysis = detector.analyzeSchedule({
        id: conflictScheduleId,
        name: 'Conflict Test Candidate',
        status: TimetableScheduleStatus.DRAFT,
        campusId,
        entries: [
          {
            id: 'e1',
            scheduleId: conflictScheduleId,
            classId,
            subjectId: mathSubjectId,
            staffProfileId: teacherProfileId1,
            venueId: venueClassroomId,
            periodSlotId: periodSlotIds[0],
            dayOfWeek: DayOfWeek.MONDAY,
            startTime: '08:00',
            endTime: '08:45',
            startMinute: 480,
            endMinute: 525,
            teacher: { firstName: 'Ada', lastName: 'Lovelace' },
          },
          {
            id: 'e2',
            scheduleId: conflictScheduleId,
            classId: classId2,
            subjectId: phySubjectId,
            staffProfileId: teacherProfileId1,
            venueId: venueLabId,
            periodSlotId: periodSlotIds[1],
            dayOfWeek: DayOfWeek.MONDAY,
            startTime: '08:30',
            endTime: '09:15',
            startMinute: 510,
            endMinute: 555,
            teacher: { firstName: 'Ada', lastName: 'Lovelace' },
          },
        ],
      });

      assert(analysis.hardConflictCount > 0);
      assert.strictEqual(analysis.canPublish, false);
      const teacherConflict = analysis.hardConflicts.find(
        (c) => c.type === 'TEACHER_COLLISION'
      );
      assert(teacherConflict !== undefined);
      assert(teacherConflict.message.includes('double-booked'));
    });

    await test('Conflict Detector — Detects VENUE_COLLISION (Hard Conflict)', async () => {
      const detector = new ConflictDetectorService();
      const analysis = detector.analyzeSchedule({
        id: conflictScheduleId,
        name: 'Conflict Test Candidate',
        status: TimetableScheduleStatus.DRAFT,
        campusId,
        entries: [
          {
            id: 'e1',
            scheduleId: conflictScheduleId,
            classId,
            subjectId: mathSubjectId,
            staffProfileId: teacherProfileId1,
            venueId: venueClassroomId,
            periodSlotId: periodSlotIds[2],
            dayOfWeek: DayOfWeek.TUESDAY,
            startTime: '09:30',
            endTime: '10:15',
            startMinute: 570,
            endMinute: 615,
            venue: { name: 'Room 101', campusId },
          },
          {
            id: 'e2',
            scheduleId: conflictScheduleId,
            classId: classId2,
            subjectId: engSubjectId,
            staffProfileId: teacherProfileId2,
            venueId: venueClassroomId,
            periodSlotId: periodSlotIds[3],
            dayOfWeek: DayOfWeek.TUESDAY,
            startTime: '09:45',
            endTime: '10:30',
            startMinute: 585,
            endMinute: 630,
            venue: { name: 'Room 101', campusId },
          },
        ],
      });

      assert(analysis.hardConflictCount > 0);
      assert.strictEqual(analysis.canPublish, false);
      const venueConflict = analysis.hardConflicts.find(
        (c) => c.type === 'VENUE_COLLISION'
      );
      assert(venueConflict !== undefined);
      assert(venueConflict.message.includes('double-booked') || venueConflict.message.includes('Venue'));
    });

    await test('Conflict Detector — Detects NON_TEACHING_SLOT (Hard Conflict)', async () => {
      // Allocate teaching subject during morning break slot
      const e = await makeRequest(
        'POST',
        `/api/v1/timetable/schedules/${conflictScheduleId}/entries`,
        {
          classId,
          subjectId: mathSubjectId,
          staffProfileId: teacherProfileId1,
          venueId: venueClassroomId,
          periodSlotId: breakSlotId,
          dayOfWeek: DayOfWeek.WEDNESDAY,
          startTime: '10:15',
          endTime: '10:45',
        },
        adminHeaders
      );
      assert.strictEqual(e.status, 201);

      const res = await makeRequest(
        'POST',
        `/api/v1/timetable/schedules/${conflictScheduleId}/conflicts`,
        {},
        adminHeaders
      );
      assert([200, 201].includes(res.status));
      assert(res.body.hardConflictCount > 0);
      const slotConflict = res.body.hardConflicts.find(
        (c) => c.type === 'NON_TEACHING_SLOT'
      );
      assert(slotConflict !== undefined);
    });

    await test('Conflict Detector — Detects CAMPUS_MISMATCH (Hard Conflict)', async () => {
      const detector = new ConflictDetectorService();
      const analysis = detector.analyzeSchedule({
        id: conflictScheduleId,
        name: 'Conflict Test Candidate',
        status: TimetableScheduleStatus.DRAFT,
        campusId,
        entries: [
          {
            id: 'e1',
            scheduleId: conflictScheduleId,
            classId,
            subjectId: mathSubjectId,
            staffProfileId: teacherProfileId1,
            venueId: 'annex-venue-id',
            periodSlotId: periodSlotIds[0],
            dayOfWeek: DayOfWeek.THURSDAY,
            startTime: '11:00',
            endTime: '11:45',
            startMinute: 660,
            endMinute: 705,
            venue: { name: 'Annex Room 1', campusId: otherCampusId },
          },
        ],
      });

      assert(analysis.hardConflictCount > 0);
      assert.strictEqual(analysis.canPublish, false);
      const campusConflict = analysis.hardConflicts.find(
        (c) => c.type === 'CAMPUS_MISMATCH'
      );
      assert(campusConflict !== undefined);
    });

    // =========================================================================
    // TEST PHASE 6: AUTOMATED TIMETABLE GENERATION ENGINE (40-PERIOD MODEL)
    // =========================================================================
    await test('POST /api/v1/timetable/schedules/:id/generate — Automated generation of 40-period curriculum', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/timetable/schedules/${scheduleId1}/generate`,
        {
          classIds: [classId],
          preserveExistingEntries: false,
          defaultVenueId: venueClassroomId,
          enforceCurriculumWorkload: true,
        },
        adminHeaders
      );

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.scheduleId, scheduleId1);
      assert.strictEqual(res.body.totalPeriodsScheduled, 40);
      assert.strictEqual(res.body.totalPeriodsRequired, 40);
      assert.strictEqual(res.body.unallocatedPeriods, 0);

      // Verify that class summary accounts for all 5 subjects (8 periods each)
      const classSummary = res.body.classesSummary[0];
      assert.strictEqual(classSummary.classId, classId);
      assert.strictEqual(classSummary.totalScheduled, 40);
      assert.strictEqual(classSummary.subjects.length, 5);
      for (const subj of classSummary.subjects) {
        assert.strictEqual(subj.requiredPeriods, 8);
        assert.strictEqual(subj.scheduledPeriods, 8);
        assert(subj.teacherId !== null);
      }
    });

    await test('Conflict Detector on Generated Schedule — Asserts 0 Hard Conflicts', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/timetable/schedules/${scheduleId1}/conflicts`,
        {},
        adminHeaders
      );
      assert([200, 201].includes(res.status));
      assert.strictEqual(res.body.hardConflictCount, 0);
      assert.strictEqual(res.body.canPublish, true);
    });

    // =========================================================================
    // TEST PHASE 7: PUBLISHING WORKFLOW (STORED PROCEDURE sp_publish_timetable_schedule)
    // =========================================================================
    await test('POST /api/v1/timetable/schedules/:id/publish — Blocking hard conflicts prevent publication', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/timetable/schedules/${conflictScheduleId}/publish`,
        {},
        adminHeaders
      );

      // Must be rejected with 400 Bad Request
      assert.strictEqual(res.status, 400);
      assert(res.body.message.includes('blocking hard conflicts'));
    });

    await test('POST /api/v1/timetable/schedules/:id/publish — Successful publication via stored procedure', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/timetable/schedules/${scheduleId1}/publish`,
        {},
        adminHeaders
      );

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.id, scheduleId1);
      assert.strictEqual(res.body.status, TimetableScheduleStatus.PUBLISHED);
      assert(res.body.publishedAt !== null);
      assert.strictEqual(res.body.publishedBy, adminUserId);

      // Verify directly in DB
      const dbSchedule = await prisma.timetableSchedule.findUnique({
        where: { id: scheduleId1 },
      });
      assert.strictEqual(dbSchedule?.status, TimetableScheduleStatus.PUBLISHED);
      assert.strictEqual(dbSchedule?.publishedBy, adminUserId);
    });

    await test('Immutability Check — Entries on PUBLISHED schedule cannot be mutated', async () => {
      const resCreate = await makeRequest(
        'POST',
        `/api/v1/timetable/schedules/${scheduleId1}/entries`,
        {
          classId,
          subjectId: mathSubjectId,
          periodSlotId: periodSlotIds[0],
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:00',
          endTime: '08:45',
        },
        adminHeaders
      );
      assert.strictEqual(resCreate.status, 400);
      assert(resCreate.body.message.includes('DRAFT'));
    });

    await test('Predecessor Replacement — Publishing candidate schedule archives active predecessor', async () => {
      // 1. Create second schedule in DRAFT
      const resSchedule2 = await makeRequest(
        'POST',
        '/api/v1/timetable/schedules',
        {
          academicYearId,
          academicTermId: termId,
          campusId,
          bellScheduleId,
          name: 'Term 1 Revised Timetable (Schedule 2)',
        },
        adminHeaders
      );
      assert.strictEqual(resSchedule2.status, 201);
      scheduleId2 = resSchedule2.body.id;

      // 2. Generate allocations for schedule 2
      const resGen = await makeRequest(
        'POST',
        `/api/v1/timetable/schedules/${scheduleId2}/generate`,
        { classIds: [classId], defaultVenueId: venueClassroomId },
        adminHeaders
      );
      assert.strictEqual(resGen.status, 201);

      // 3. Publish schedule 2 declaring schedule 1 as expected predecessor
      const resPub2 = await makeRequest(
        'POST',
        `/api/v1/timetable/schedules/${scheduleId2}/publish`,
        { expectedPredecessorId: scheduleId1 },
        adminHeaders
      );
      assert.strictEqual(resPub2.status, 201);
      assert.strictEqual(resPub2.body.status, TimetableScheduleStatus.PUBLISHED);

      // 4. Verify Schedule 1 is now ARCHIVED
      const s1 = await prisma.timetableSchedule.findUnique({ where: { id: scheduleId1 } });
      assert.strictEqual(s1?.status, TimetableScheduleStatus.ARCHIVED);
    });

    // =========================================================================
    // TEST PHASE 8: ARCHIVING WORKFLOW (STORED PROCEDURE sp_archive_timetable_schedule)
    // =========================================================================
    await test('POST /api/v1/timetable/schedules/:id/archive — Archive active schedule via stored procedure', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/timetable/schedules/${scheduleId2}/archive`,
        {},
        adminHeaders
      );

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.id, scheduleId2);
      assert.strictEqual(res.body.status, TimetableScheduleStatus.ARCHIVED);

      // Verify directly in DB
      const dbSchedule = await prisma.timetableSchedule.findUnique({
        where: { id: scheduleId2 },
      });
      assert.strictEqual(dbSchedule?.status, TimetableScheduleStatus.ARCHIVED);
      assert(dbSchedule?.archivedAt !== null);
    });

    await test('POST /api/v1/timetable/schedules/:id/archive — Archiving non-PUBLISHED schedule is rejected', async () => {
      // Schedule 2 is already ARCHIVED
      const res = await makeRequest(
        'POST',
        `/api/v1/timetable/schedules/${scheduleId2}/archive`,
        {},
        adminHeaders
      );
      assert.strictEqual(res.status, 400);
      assert(res.body.message.includes('Only PUBLISHED schedules can be archived'));
    });

    // =========================================================================
    // TEST PHASE 9: PUBLISHED TIMETABLE VIEW ENDPOINTS
    // =========================================================================
    // Create Schedule 3 and publish it to test view queries
    let scheduleId3 = null;
    await test('Setup published schedule for view endpoints', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/timetable/schedules',
        {
          academicYearId,
          academicTermId: termId,
          campusId,
          bellScheduleId,
          name: 'Term 1 Active Viewable Schedule',
        },
        adminHeaders
      );
      assert.strictEqual(res.status, 201);
      scheduleId3 = res.body.id;

      await makeRequest(
        'POST',
        `/api/v1/timetable/schedules/${scheduleId3}/generate`,
        { classIds: [classId], defaultVenueId: venueClassroomId },
        adminHeaders
      );

      const pubRes = await makeRequest(
        'POST',
        `/api/v1/timetable/schedules/${scheduleId3}/publish`,
        {},
        adminHeaders
      );
      assert.strictEqual(pubRes.status, 201);
    });

    await test('GET /api/v1/timetable/view/class/:classId — Returns published class grid', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/timetable/view/class/${classId}?academicTermId=${termId}`,
        null,
        teacherHeaders
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.classId, classId);
      assert.strictEqual(res.body.schedule.id, scheduleId3);
      assert(res.body.entries.length > 0);
      assert.strictEqual(res.body.gridSummary.totalPeriods, 40);
    });

    await test('GET /api/v1/timetable/view/teacher/:staffProfileId — Returns teacher schedule', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/timetable/view/teacher/${teacherProfileId1}?academicTermId=${termId}`,
        null,
        teacherHeaders
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.staffProfileId, teacherProfileId1);
      assert(res.body.entries.length > 0);
      assert(res.body.weeklyWorkloadPeriods > 0);
    });

    await test('GET /api/v1/timetable/view/venue/:venueId — Returns venue timetable', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/timetable/view/venue/${venueClassroomId}?academicTermId=${termId}`,
        null,
        teacherHeaders
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.venueId, venueClassroomId);
      assert(res.body.entries.length > 0);
    });

    // =========================================================================
    // TEST PHASE 10: SECURITY & CROSS-TENANT ISOLATION
    // =========================================================================
    await test('Security — Direct status mutation on timetable_schedules is rejected by trigger', async () => {
      let threw = false;
      try {
        await prisma.timetableSchedule.update({
          where: { id: scheduleId3 },
          data: { status: TimetableScheduleStatus.DRAFT },
        });
      } catch (err) {
        threw = true;
        assert(
          err.message.includes('DIRECT_STATUS_MUTATION_FORBIDDEN'),
          `Expected DIRECT_STATUS_MUTATION_FORBIDDEN but got: ${err.message}`
        );
      }
      assert.strictEqual(threw, true, 'Trigger trg_fn_enforce_schedule_status_lifecycle must block direct update');
    });

    await test('Multi-Tenant Isolation — Other tenant user cannot access or mutate timetable', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/timetable/schedules/${scheduleId3}`,
        null,
        otherTenantHeaders
      );
      // Denied either 403 or 404
      assert(res.status === 403 || res.status === 404);
    });

    // =========================================================================
    // TEST PHASE 11: CLEAN TEARDOWN
    // =========================================================================
    await test('Teardown — Cleans up all isolated fixtures cleanly', async () => {
      const safeDelete = async (fn) => {
        try {
          await fn();
        } catch {
          // ignore permission-denied errors on tables with revoked DELETE privileges under least-privilege role
        }
      };

      await safeDelete(() =>
        prisma.timetableAllocationEntry.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.timetableSchedule.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.timetablePeriodSlot.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.bellSchedule.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.classroomVenue.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.staffCampusAllocation.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.teacherSubjectAssignment.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.classSubjectOffering.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.classArm.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.class.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.subject.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.academicTerm.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.academicYear.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.staffProfile.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.userSchoolAccess.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.memberRoleAssignment.deleteMany({
          where: { membership: { tenantId: { in: [tenantId, otherTenantId] } } },
        })
      );
      await safeDelete(() =>
        prisma.tenantMembership.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.user.deleteMany({
          where: {
            id: {
              in: [
                adminUserId,
                teacherUserId1,
                teacherUserId2,
                unassignedTeacherUserId,
                otherTenantUserId,
              ],
            },
          },
        })
      );
      await safeDelete(() =>
        prisma.campus.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.school.deleteMany({
          where: { tenantId: { in: [tenantId, otherTenantId] } },
        })
      );
      await safeDelete(() =>
        prisma.tenant.deleteMany({
          where: { id: { in: [tenantId, otherTenantId] } },
        })
      );
    });

    console.log(`\n================================================================`);
    console.log(`  RESULTS: ${passed} / ${total} tests passed (100%).`);
    console.log(`================================================================\n`);
  } finally {
    if (serverProcess && serverProcess.pid) {
      try {
        const { execSync } = require('child_process');
        if (process.platform === 'win32') {
          execSync(`taskkill /pid ${serverProcess.pid} /T /F`, { stdio: 'ignore' });
        } else {
          serverProcess.kill('SIGKILL');
        }
      } catch {
        // ignore
      }
      console.log('[TEARDOWN] Stopped test API server.');
    }
    await prisma.$disconnect();
  }
}

runTimetableE2ETests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('Timetable API E2E Suite Failed:', err);
    process.exit(1);
  });
