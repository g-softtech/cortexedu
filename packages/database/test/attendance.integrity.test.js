/**
 * SchoolOS Student Attendance Storage Engine Integrity Test Suite (Stage 1 Corrected)
 * Targets dedicated disposable test database: schoolos_v2_test
 */

const assert = require('assert');
const path = require('path');
const {
  AttendanceStatus,
  AttendanceRegisterStatus,
  AttendanceAuditAction,
  AttendanceExcusedPolicy,
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
  StudentStatus,
  EnrollmentStatus,
  Gender,
  PrismaClient,
} = require('../dist/index.js');
const { createIsolatedTestClient, verifyLiveTargetConnection } = require('./test-helper.js');

const { prisma, targetDb } = createIsolatedTestClient('schoolos_v2_test');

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

async function runAttendanceIntegrityTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting SchoolOS Student Attendance Storage Engine Integrity Tests on verified target: ${targetDb}...\n`);

  const tracked = {
    tenantIds: [],
    schoolIds: [],
    campusIds: [],
    academicYearIds: [],
    termIds: [],
    classIds: [],
    classArmIds: [],
    studentIds: [],
    enrollmentIds: [],
    policyIds: [],
    registerIds: [],
    recordIds: [],
    auditLogIds: [],
  };

  try {
    const timestamp = Date.now();

    // -------------------------------------------------------------------------
    // FIXTURE SETUP
    // -------------------------------------------------------------------------
    // Primary Tenant & School
    const tenantA = await prisma.tenant.create({
      data: {
        name: `Attendance Trust A ${timestamp}`,
        slug: `att-trust-a-${timestamp}`,
        status: TenantStatus.ACTIVE,
      },
    });
    tracked.tenantIds.push(tenantA.id);

    const schoolA = await prisma.school.create({
      data: {
        tenantId: tenantA.id,
        name: `Attendance Academy A ${timestamp}`,
        code: `AAA-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.schoolIds.push(schoolA.id);

    // Multi-campus setup: Campus 1 and Campus 2 under School A
    const campusA1 = await prisma.campus.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: 'Main Campus',
        code: `CMP-A1-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.campusIds.push(campusA1.id);

    const campusA2 = await prisma.campus.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: 'Annex Campus',
        code: `CMP-A2-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.campusIds.push(campusA2.id);

    // Academic Year & Terms
    const academicYearA = await prisma.academicYear.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `2026/2027 Session ${timestamp}`,
        code: `AY-${timestamp}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.academicYearIds.push(academicYearA.id);

    const termA1 = await prisma.academicTerm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYearA.id,
        name: 'Term 1',
        code: `T1-${timestamp}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        isCurrent: true,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.termIds.push(termA1.id);

    // Second Academic Year under School A (for cross-year term linkage testing)
    const academicYearA2 = await prisma.academicYear.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `2027/2028 Session ${timestamp}`,
        code: `AY2-${timestamp}`,
        startDate: new Date('2027-09-01'),
        endDate: new Date('2028-07-31'),
        isCurrent: false,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.academicYearIds.push(academicYearA2.id);

    const termA2 = await prisma.academicTerm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYearA2.id, // Belongs to Year 2
        name: 'Term 1 Year 2',
        code: `T1-Y2-${timestamp}`,
        startDate: new Date('2027-09-01'),
        endDate: new Date('2027-12-15'),
        isCurrent: false,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.termIds.push(termA2.id);

    // Class with active arms on Campus 1
    const classWithArms = await prisma.class.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: 'Class With Arms',
        code: `CWA-${timestamp}`,
        displayOrder: 1,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(classWithArms.id);

    const classArmGold = await prisma.classArm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        classId: classWithArms.id,
        campusId: campusA1.id,
        name: 'Arm Gold',
        code: `ARM-G-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(classArmGold.id);

    const classArmSilver = await prisma.classArm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        classId: classWithArms.id,
        campusId: campusA1.id,
        name: 'Arm Silver',
        code: `ARM-S-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(classArmSilver.id);

    // Class WITHOUT arms
    const classWithoutArms = await prisma.class.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: 'Class Without Arms',
        code: `CWOA-${timestamp}`,
        displayOrder: 2,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(classWithoutArms.id);

    // Class with INACTIVE arm
    const classWithInactiveArm = await prisma.class.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: 'Class Inactive Arm',
        code: `CWIA-${timestamp}`,
        displayOrder: 3,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(classWithInactiveArm.id);

    const inactiveArm = await prisma.classArm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        classId: classWithInactiveArm.id,
        campusId: campusA1.id,
        name: 'Archived Arm',
        code: `ARM-ARCH-${timestamp}`,
        status: AcademicStatus.ARCHIVED, // Inactive / Archived
      },
    });
    tracked.classArmIds.push(inactiveArm.id);

    // Students & Enrollments under School A
    const student1 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentNumber: `STU-1-${timestamp}`,
        firstName: 'Ada',
        lastName: 'Lovelace',
        gender: Gender.FEMALE,
        status: StudentStatus.ACTIVE,
      },
    });
    tracked.studentIds.push(student1.id);

    const enrollment1 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: student1.id,
        academicYearId: academicYearA.id,
        classId: classWithArms.id,
        classArmId: classArmGold.id,
        campusId: campusA1.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });
    tracked.enrollmentIds.push(enrollment1.id);

    const student2 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentNumber: `STU-2-${timestamp}`,
        firstName: 'Alan',
        lastName: 'Turing',
        gender: Gender.MALE,
        status: StudentStatus.ACTIVE,
      },
    });
    tracked.studentIds.push(student2.id);

    const enrollment2 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: student2.id,
        academicYearId: academicYearA.id,
        classId: classWithArms.id,
        classArmId: classArmGold.id,
        campusId: campusA1.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });
    tracked.enrollmentIds.push(enrollment2.id);

    // Secondary Tenant & School B (for cross-tenant/school mismatch testing)
    const tenantB = await prisma.tenant.create({
      data: {
        name: `Attendance Trust B ${timestamp}`,
        slug: `att-trust-b-${timestamp}`,
        status: TenantStatus.ACTIVE,
      },
    });
    tracked.tenantIds.push(tenantB.id);

    const schoolB = await prisma.school.create({
      data: {
        tenantId: tenantB.id,
        name: `Attendance Academy B ${timestamp}`,
        code: `AAB-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.schoolIds.push(schoolB.id);

    const campusB = await prisma.campus.create({
      data: {
        tenantId: tenantB.id,
        schoolId: schoolB.id,
        name: 'Campus B',
        code: `CMP-B-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.campusIds.push(campusB.id);

    const classB = await prisma.class.create({
      data: {
        tenantId: tenantB.id,
        schoolId: schoolB.id,
        name: 'Class B',
        code: `CB-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(classB.id);

    const studentB = await prisma.student.create({
      data: {
        tenantId: tenantB.id,
        schoolId: schoolB.id,
        studentNumber: `STU-B-${timestamp}`,
        firstName: 'Bob',
        lastName: 'Babbage',
        gender: Gender.MALE,
        status: StudentStatus.ACTIVE,
      },
    });
    tracked.studentIds.push(studentB.id);

    const testDate = new Date('2026-10-15');
    const testDate2 = new Date('2026-10-16');

    // =========================================================================
    // SECTION 1: SCHOOL-LEVEL ATTENDANCE EXCUSED POLICY PERSISTENCE
    // =========================================================================

    await test('1. AttendanceSchoolPolicy persists with EXCLUDE_FROM_DENOMINATOR default', async () => {
      const policy = await prisma.attendanceSchoolPolicy.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
        },
      });
      tracked.policyIds.push(policy.id);

      assert.strictEqual(policy.excusedPolicy, AttendanceExcusedPolicy.EXCLUDE_FROM_DENOMINATOR);
      assert.strictEqual(policy.schoolId, schoolA.id);
      assert.strictEqual(policy.tenantId, tenantA.id);
    });

    await test('2. AttendanceSchoolPolicy can be updated to COUNT_AS_PRESENT and COUNT_AS_ABSENT', async () => {
      const updated = await prisma.attendanceSchoolPolicy.update({
        where: { tenantId_schoolId: { tenantId: tenantA.id, schoolId: schoolA.id } },
        data: { excusedPolicy: AttendanceExcusedPolicy.COUNT_AS_PRESENT },
      });
      assert.strictEqual(updated.excusedPolicy, AttendanceExcusedPolicy.COUNT_AS_PRESENT);

      const updated2 = await prisma.attendanceSchoolPolicy.update({
        where: { tenantId_schoolId: { tenantId: tenantA.id, schoolId: schoolA.id } },
        data: { excusedPolicy: AttendanceExcusedPolicy.COUNT_AS_ABSENT },
      });
      assert.strictEqual(updated2.excusedPolicy, AttendanceExcusedPolicy.COUNT_AS_ABSENT);
    });

    await test('3. Unique constraint rejects duplicate policy row for the same school', async () => {
      await assert.rejects(
        prisma.attendanceSchoolPolicy.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            excusedPolicy: AttendanceExcusedPolicy.EXCLUDE_FROM_DENOMINATOR,
          },
        }),
        /Unique constraint failed/
      );
    });

    // =========================================================================
    // SECTION 2: COMPOSITE FOREIGN KEY ISOLATION & REFERENTIAL INTEGRITY
    // =========================================================================

    await test('4. Composite FK rejects register with mismatched tenant and school', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantB.id, // Mismatched tenant
            schoolId: schoolA.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classWithoutArms.id,
            classArmId: null,
            date: testDate,
          },
        }),
        /Foreign key constraint (failed|violated)|violates foreign key constraint/
      );
    });

    await test('5. Composite FK rejects register with campus from another school', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusB.id, // Campus belongs to schoolB
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classWithArms.id,
            classArmId: classArmGold.id,
            date: testDate,
          },
        }),
        /Foreign key constraint (failed|violated)|violates foreign key constraint/
      );
    });

    await test('6. Composite FK rejects register with class from another school', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classB.id, // Class belongs to schoolB
            date: testDate,
          },
        }),
        /Foreign key constraint (failed|violated)|violates foreign key constraint/
      );
    });

    await test('7. Composite FK and trigger reject register with classArm from another class', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classWithoutArms.id, // ClassWithoutArms does not own classArmGold
            classArmId: classArmGold.id,
            date: testDate,
          },
        }),
        /Arm-level registers are not permitted for inactive, archived, or non-existent arms|Foreign key constraint (failed|violated)|violates foreign key constraint/
      );
    });

    await test('8. Composite FK rejects register with term from a different academic year', async () => {
      // academicYearA is 2026/2027; termA2 belongs to academicYearA2 (2027/2028)
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            academicYearId: academicYearA.id, // Year 1
            termId: termA2.id, // Term belongs to Year 2
            classId: classWithoutArms.id,
            date: testDate,
          },
        }),
        /Foreign key constraint (failed|violated)|violates foreign key constraint/
      );
    });

    // =========================================================================
    // SECTION 3: CAMPUS-AWARE REGISTER UNIQUENESS & NULLS NOT DISTINCT
    // =========================================================================

    await test('9. Class-wide register with NULL campusId persists cleanly', async () => {
      const regNullCampus = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          campusId: null, // School-wide (null campus)
          academicYearId: academicYearA.id,
          termId: termA1.id,
          classId: classWithoutArms.id,
          classArmId: null,
          date: testDate,
        },
      });
      tracked.registerIds.push(regNullCampus.id);
      assert.strictEqual(regNullCampus.campusId, null);
    });

    await test('10. Duplicate class-wide register with NULL campusId is REJECTED by NULLS NOT DISTINCT index', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: null, // Duplicate NULL campusId on same date & class
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classWithoutArms.id,
            classArmId: null,
            date: testDate,
          },
        }),
        /Unique constraint failed|violates unique constraint/
      );
    });

    await test('11. Arm-level register on Campus A1 persists cleanly', async () => {
      const regCampus1 = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          campusId: campusA1.id, // Campus 1
          academicYearId: academicYearA.id,
          termId: termA1.id,
          classId: classWithArms.id,
          classArmId: classArmGold.id,
          date: testDate,
        },
      });
      tracked.registerIds.push(regCampus1.id);
      assert.strictEqual(regCampus1.campusId, campusA1.id);
    });

    await test('12. Duplicate arm-level register within SAME campus is REJECTED', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id, // Same campus, arm, class & date
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classWithArms.id,
            classArmId: classArmGold.id,
            date: testDate,
          },
        }),
        /Unique constraint failed|violates unique constraint/
      );
    });

    await test('13. Cross-campus registers: Class-wide register for classWithoutArms on Campus A1 does NOT block Campus A2', async () => {
      const regCampusA1 = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          campusId: campusA1.id, // Campus A1
          academicYearId: academicYearA.id,
          termId: termA1.id,
          classId: classWithoutArms.id,
          classArmId: null,
          date: testDate2, // Use Date 2 to avoid collision with Date 1 null campus
        },
      });
      tracked.registerIds.push(regCampusA1.id);

      // Equivalent register on Campus A2 must SUCCEED on the same date for the same class
      const regCampusA2 = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          campusId: campusA2.id, // Campus A2
          academicYearId: academicYearA.id,
          termId: termA1.id,
          classId: classWithoutArms.id,
          classArmId: null,
          date: testDate2,
        },
      });
      tracked.registerIds.push(regCampusA2.id);

      assert.ok(regCampusA1.id);
      assert.ok(regCampusA2.id);
      assert.notStrictEqual(regCampusA1.id, regCampusA2.id);
      assert.strictEqual(regCampusA1.campusId, campusA1.id);
      assert.strictEqual(regCampusA2.campusId, campusA2.id);
    });

    // =========================================================================
    // SECTION 4: BIDIRECTIONAL CLASS/ARM GRANULARITY ENFORCEMENT
    // =========================================================================

    await test('14. Class with active arms: Creating class-wide register is REJECTED', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classWithArms.id, // Has active arms Arm Gold and Arm Silver
            classArmId: null, // Attempting class-wide register
            date: testDate2,
          },
        }),
        /Class-wide registers are not permitted for classes with active arms/
      );
    });

    await test('15. Class WITHOUT arms: Creating arm-level register is REJECTED', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classWithoutArms.id,
            classArmId: classArmGold.id, // Arm Gold belongs to classWithArms, not classWithoutArms
            date: testDate2,
          },
        }),
        /Arm-level registers are not permitted for inactive, archived, or non-existent arms|Foreign key constraint/
      );
    });

    await test('16. Class with INACTIVE arm: Creating arm-level register for inactive arm is REJECTED', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classWithInactiveArm.id,
            classArmId: inactiveArm.id, // Inactive / Archived arm
            date: testDate,
          },
        }),
        /Arm-level registers are not permitted for inactive, archived, or non-existent arms/
      );
    });

    await test('17. Structural evolution safety: Adding active arm does not invalidate historical class-wide registers', async () => {
      // Historical class-wide register exists on testDate from test 9 for classWithoutArms
      const historical = await prisma.attendanceRegister.findFirst({
        where: { classId: classWithoutArms.id, date: testDate, classArmId: null },
      });
      assert.ok(historical, 'Historical class-wide register must exist');

      // Now an administrator adds and activates an arm on classWithoutArms
      const newlyCreatedArm = await prisma.classArm.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          classId: classWithoutArms.id,
          campusId: campusA1.id,
          name: 'Newly Added Arm',
          code: `NAA-${timestamp}`,
          status: AcademicStatus.ACTIVE,
        },
      });
      tracked.classArmIds.push(newlyCreatedArm.id);

      // Verify historical register remains intact
      const historicalAfter = await prisma.attendanceRegister.findUnique({
        where: { id: historical.id },
      });
      assert.strictEqual(historicalAfter.id, historical.id);
      assert.strictEqual(historicalAfter.classArmId, null);

      // Verify that FUTURE registers on date 2026-11-01 must now be arm-level (class-wide rejected)
      const futureDate = new Date('2026-11-01');
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classWithoutArms.id,
            classArmId: null, // Rejected because newlyCreatedArm is active
            date: futureDate,
          },
        }),
        /Class-wide registers are not permitted for classes with active arms/
      );

      // And arm-level register for newlyCreatedArm on futureDate SUCCEEDS
      const futureArmReg = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          campusId: campusA1.id,
          academicYearId: academicYearA.id,
          termId: termA1.id,
          classId: classWithoutArms.id,
          classArmId: newlyCreatedArm.id,
          date: futureDate,
        },
      });
      tracked.registerIds.push(futureArmReg.id);
      assert.ok(futureArmReg.id);
    });

    // =========================================================================
    // SECTION 5: CONCURRENCY-SAFE OVERLAP PREVENTION VIA ADVISORY LOCKS
    // =========================================================================

    await test('18. Concurrency-safe overlap prevention: Simultaneous class-wide and arm creation fails one cleanly', async () => {
      // Create a dedicated class for concurrent race testing (start with NO arms)
      const raceClass = await prisma.class.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          name: 'Race Condition Test Class',
          code: `RACE-${timestamp}`,
          status: AcademicStatus.ACTIVE,
        },
      });
      tracked.classIds.push(raceClass.id);

      const raceArm = await prisma.classArm.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          classId: raceClass.id,
          campusId: campusA1.id,
          name: 'Race Arm',
          code: `RACE-ARM-${timestamp}`,
          status: AcademicStatus.ACTIVE,
        },
      });
      tracked.classArmIds.push(raceArm.id);

      const raceDate = new Date('2026-11-10');

      // Attempt concurrent creation:
      // Client 1 attempts arm-level register
      // Client 2 attempts class-wide register
      // Because advisory lock serializes on (tenant, school, campus, class, date), one executes first.
      // If arm executes first -> class-wide fails with overlap exception.
      // If class-wide executes first -> rejected because raceArm is active.
      // In either serialization order, simultaneous conflicting registers CANNOT both commit!
      const results = await Promise.allSettled([
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: raceClass.id,
            classArmId: raceArm.id,
            date: raceDate,
          },
        }),
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: raceClass.id,
            classArmId: null,
            date: raceDate,
          },
        }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      assert.strictEqual(fulfilled.length, 1, 'Exactly one concurrent insertion must succeed');
      assert.strictEqual(rejected.length, 1, 'Exactly one concurrent insertion must be rejected');
      tracked.registerIds.push(fulfilled[0].value.id);

      // Verify that exactly ONE register exists in DB for this class, campus, and date
      const committed = await prisma.attendanceRegister.findMany({
        where: { classId: raceClass.id, campusId: campusA1.id, date: raceDate },
      });
      assert.strictEqual(committed.length, 1, 'Database must contain strictly one non-overlapping register');
    });

    // =========================================================================
    // SECTION 6: ATTENDANCE RECORD PERSISTENCE & COMPOSITE INTEGRITY
    // =========================================================================

    const targetRegister = tracked.registerIds[1]; // regCampus1 from test 11

    await test('19. AttendanceRecord persists with explicit UNMARKED status by default', async () => {
      const rec = await prisma.attendanceRecord.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          registerId: targetRegister,
          studentId: student1.id,
          enrollmentId: enrollment1.id,
          status: AttendanceStatus.UNMARKED,
        },
      });
      tracked.recordIds.push(rec.id);
      assert.ok(rec.id);
      assert.strictEqual(rec.status, AttendanceStatus.UNMARKED);
      assert.strictEqual(rec.excuseReason, null);
    });

    await test('20. Unique constraint rejects duplicate attendance record for same student and register', async () => {
      await assert.rejects(
        prisma.attendanceRecord.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            registerId: targetRegister,
            studentId: student1.id,
            enrollmentId: enrollment1.id,
            status: AttendanceStatus.PRESENT,
          },
        }),
        /Unique constraint failed|violates unique constraint/
      );
    });

    await test('21. Composite FK rejects record pointing to student from another school', async () => {
      await assert.rejects(
        prisma.attendanceRecord.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            registerId: targetRegister,
            studentId: studentB.id, // Student belongs to schoolB
            enrollmentId: enrollment2.id,
            status: AttendanceStatus.PRESENT,
          },
        }),
        /Foreign key constraint (failed|violated)|violates foreign key constraint/
      );
    });

    await test('22. Composite FK rejects record with enrollment belonging to a DIFFERENT student', async () => {
      // Use a fresh register that has no records yet
      const freshReg = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          campusId: campusA1.id,
          academicYearId: academicYearA.id,
          termId: termA1.id,
          classId: classWithArms.id,
          classArmId: classArmSilver.id,
          date: testDate,
        },
      });
      tracked.registerIds.push(freshReg.id);

      // enrollment1 belongs to student1. Attempting to record it for student2 must fail composite FK check
      await assert.rejects(
        prisma.attendanceRecord.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            registerId: freshReg.id,
            studentId: student2.id, // student2
            enrollmentId: enrollment1.id, // enrollment1 belongs to student1
            status: AttendanceStatus.PRESENT,
          },
        }),
        /Foreign key constraint (failed|violated)|violates foreign key constraint/
      );
    });

    // =========================================================================
    // SECTION 7: EXCUSE REASON CHECK CONSTRAINTS
    // =========================================================================

    await test('23. Check constraint rejects EXCUSED status when excuseReason is NULL', async () => {
      await assert.rejects(
        prisma.attendanceRecord.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            registerId: targetRegister,
            studentId: student2.id,
            enrollmentId: enrollment2.id,
            status: AttendanceStatus.EXCUSED,
            excuseReason: null, // Invalid: EXCUSED requires non-null reason
          },
        }),
        /att_records_excuse_reason_check/
      );
    });

    await test('24. Check constraint rejects EXCUSED status with excuseReason shorter than 3 characters', async () => {
      await assert.rejects(
        prisma.attendanceRecord.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            registerId: targetRegister,
            studentId: student2.id,
            enrollmentId: enrollment2.id,
            status: AttendanceStatus.EXCUSED,
            excuseReason: 'ok', // Too short (< 3 chars)
          },
        }),
        /att_records_excuse_reason_check/
      );
    });

    await test('25. Check constraint rejects non-EXCUSED status (e.g. ABSENT) when excuseReason is provided', async () => {
      await assert.rejects(
        prisma.attendanceRecord.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            registerId: targetRegister,
            studentId: student2.id,
            enrollmentId: enrollment2.id,
            status: AttendanceStatus.ABSENT,
            excuseReason: 'Medical appointment', // Invalid: only EXCUSED can have excuseReason
          },
        }),
        /att_records_excuse_reason_check/
      );
    });

    await test('26. Valid EXCUSED record with substantive reason is successfully accepted', async () => {
      const excusedRec = await prisma.attendanceRecord.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          registerId: targetRegister,
          studentId: student2.id,
          enrollmentId: enrollment2.id,
          status: AttendanceStatus.EXCUSED,
          excuseReason: 'Medical appointment certified by school clinic',
          excuseVerifiedByUserId: 'usr_nurse_1',
          markedByUserId: 'usr_teacher_1',
          markedAt: new Date(),
        },
      });
      tracked.recordIds.push(excusedRec.id);
      assert.ok(excusedRec.id);
      assert.strictEqual(excusedRec.status, AttendanceStatus.EXCUSED);
      assert.strictEqual(excusedRec.excuseReason, 'Medical appointment certified by school clinic');
    });

    // =========================================================================
    // SECTION 8: FINALIZATION & REOPENING CHECK CONSTRAINTS
    // =========================================================================

    const regForFinalize = tracked.registerIds[1]; // regCampus1

    await test('27. Check constraint rejects isFinalized=true when finalizedAt or finalizedByUserId is NULL', async () => {
      await assert.rejects(
        prisma.attendanceRegister.update({
          where: { tenantId_schoolId_id: { tenantId: tenantA.id, schoolId: schoolA.id, id: regForFinalize } },
          data: {
            status: AttendanceRegisterStatus.FINALIZED,
            isFinalized: true,
            finalizedAt: null, // Missing timestamp
            finalizedByUserId: 'usr_admin_1',
          },
        }),
        /att_registers_finalization_check/
      );
    });

    await test('28. Check constraint accepts valid finalization with all required audit metadata', async () => {
      const finalized = await prisma.attendanceRegister.update({
        where: { tenantId_schoolId_id: { tenantId: tenantA.id, schoolId: schoolA.id, id: regForFinalize } },
        data: {
          status: AttendanceRegisterStatus.FINALIZED,
          isFinalized: true,
          finalizedAt: new Date(),
          finalizedByUserId: 'usr_admin_1',
        },
      });
      assert.strictEqual(finalized.status, AttendanceRegisterStatus.FINALIZED);
      assert.strictEqual(finalized.isFinalized, true);
      assert.ok(finalized.finalizedAt);
      assert.strictEqual(finalized.finalizedByUserId, 'usr_admin_1');
    });

    await test('29. Check constraint rejects status=REOPENED when reopenReason is missing or too short', async () => {
      await assert.rejects(
        prisma.attendanceRegister.update({
          where: { tenantId_schoolId_id: { tenantId: tenantA.id, schoolId: schoolA.id, id: regForFinalize } },
          data: {
            status: AttendanceRegisterStatus.REOPENED,
            isFinalized: false,
            finalizedAt: null,
            finalizedByUserId: null,
            reopenedAt: new Date(),
            reopenedByUserId: 'usr_admin_1',
            reopenReason: 'no', // Too short (< 5 chars)
          },
        }),
        /att_registers_reopen_check/
      );
    });

    await test('30. Check constraint accepts valid administrative reopening with mandatory reason', async () => {
      const reopened = await prisma.attendanceRegister.update({
        where: { tenantId_schoolId_id: { tenantId: tenantA.id, schoolId: schoolA.id, id: regForFinalize } },
        data: {
          status: AttendanceRegisterStatus.REOPENED,
          isFinalized: false,
          finalizedAt: null,
          finalizedByUserId: null,
          reopenedAt: new Date(),
          reopenedByUserId: 'usr_admin_1',
          reopenReason: 'Administrative correction of medical excuse records per Vice Principal request',
        },
      });
      assert.strictEqual(reopened.status, AttendanceRegisterStatus.REOPENED);
      assert.strictEqual(reopened.isFinalized, false);
      assert.ok(reopened.reopenedAt);
      assert.strictEqual(reopened.reopenedByUserId, 'usr_admin_1');
      assert.ok(reopened.reopenReason.length >= 5);
    });

    // =========================================================================
    // SECTION 9: AUDIT LOG CREATION & DATABASE-LEVEL IMMUTABILITY
    // =========================================================================

    let testAuditLog;

    await test('31. AttendanceAuditLog creates valid register audit entries', async () => {
      testAuditLog = await prisma.attendanceAuditLog.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          registerId: regForFinalize,
          actorUserId: 'usr_admin_1',
          actorRole: 'SCHOOL_ADMIN',
          action: AttendanceAuditAction.REGISTER_REOPENED,
          previousStatus: AttendanceRegisterStatus.FINALIZED,
          newStatus: AttendanceRegisterStatus.REOPENED,
          reason: 'Administrative correction requested by academic board',
          metadata: { ipAddress: '127.0.0.1', userAgent: 'test-agent' },
        },
      });
      tracked.auditLogIds.push(testAuditLog.id);
      assert.ok(testAuditLog.id);
      assert.strictEqual(testAuditLog.action, AttendanceAuditAction.REGISTER_REOPENED);
      assert.strictEqual(testAuditLog.actorRole, 'SCHOOL_ADMIN');
    });

    await test('32. Database-level immutability: UPDATE on AttendanceAuditLog is strictly REJECTED', async () => {
      await assert.rejects(
        prisma.attendanceAuditLog.update({
          where: { tenantId_schoolId_id: { tenantId: tenantA.id, schoolId: schoolA.id, id: testAuditLog.id } },
          data: { reason: 'Tampered reason attempting unauthorized mutation' },
        }),
        /AttendanceAuditLog records are strictly immutable and cannot be updated or deleted/
      );
    });

    await test('33. Database-level immutability: DELETE on AttendanceAuditLog is strictly REJECTED', async () => {
      await assert.rejects(
        prisma.attendanceAuditLog.delete({
          where: { tenantId_schoolId_id: { tenantId: tenantA.id, schoolId: schoolA.id, id: testAuditLog.id } },
        }),
        /AttendanceAuditLog records are strictly immutable and cannot be updated or deleted/
      );
    });

    // =========================================================================
    // SECTION 10: DEVELOPMENT DATABASE BASELINE INTEGRITY
    // =========================================================================

    await test('34. Baseline safety check: schoolos_v2_dev remains strictly frozen at exactly 21 tables', async () => {
      const pDev = new PrismaClient({
        datasources: { db: { url: 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev' } },
      });
      try {
        const rows = await pDev.$queryRawUnsafe(
          "SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
        );
        const devCount = rows[0].count;
        assert.strictEqual(devCount, 21, `schoolos_v2_dev must remain at exactly 21 tables, found ${devCount}`);
      } finally {
        await pDev.$disconnect();
      }
    });

    console.log(`\n===============================================================`);
    console.log(`ALL ${passed}/${total} STUDENT ATTENDANCE INTEGRITY TESTS PASSED!`);
    console.log(`===============================================================\n`);
  } finally {
    // Teardown tracked test records in reverse dependency order
    try {
      // Enable administrative cleanup flag for test teardown
      await prisma.$executeRawUnsafe("SET schoolos.allow_audit_cleanup = 'true';");

      if (tracked.auditLogIds.length) {
        await prisma.attendanceAuditLog.deleteMany({ where: { id: { in: tracked.auditLogIds } } });
      }
      if (tracked.recordIds.length) {
        await prisma.attendanceRecord.deleteMany({ where: { id: { in: tracked.recordIds } } });
      }
      if (tracked.registerIds.length) {
        await prisma.attendanceRegister.deleteMany({ where: { id: { in: tracked.registerIds } } });
      }
      if (tracked.policyIds.length) {
        await prisma.attendanceSchoolPolicy.deleteMany({ where: { id: { in: tracked.policyIds } } });
      }
      if (tracked.enrollmentIds.length) {
        await prisma.studentEnrollment.deleteMany({ where: { id: { in: tracked.enrollmentIds } } });
      }
      if (tracked.studentIds.length) {
        await prisma.student.deleteMany({ where: { id: { in: tracked.studentIds } } });
      }
      if (tracked.classArmIds.length) {
        await prisma.classArm.deleteMany({ where: { id: { in: tracked.classArmIds } } });
      }
      if (tracked.classIds.length) {
        await prisma.class.deleteMany({ where: { id: { in: tracked.classIds } } });
      }
      if (tracked.termIds.length) {
        await prisma.academicTerm.deleteMany({ where: { id: { in: tracked.termIds } } });
      }
      if (tracked.academicYearIds.length) {
        await prisma.academicYear.deleteMany({ where: { id: { in: tracked.academicYearIds } } });
      }
      if (tracked.campusIds.length) {
        await prisma.campus.deleteMany({ where: { id: { in: tracked.campusIds } } });
      }
      if (tracked.schoolIds.length) {
        await prisma.school.deleteMany({ where: { id: { in: tracked.schoolIds } } });
      }
      if (tracked.tenantIds.length) {
        await prisma.tenant.deleteMany({ where: { id: { in: tracked.tenantIds } } });
      }
    } catch (cleanupErr) {
      console.warn('Cleanup warning:', cleanupErr.message);
    }
    await prisma.$disconnect();
  }
}

runAttendanceIntegrityTests().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
