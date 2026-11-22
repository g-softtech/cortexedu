/**
 * SchoolOS Student Attendance Storage Engine Integrity Test Suite (Stage 1 Hardened & Campus-Aware)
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
const { createIsolatedTestClient, createTestMaintenanceClient, verifyLiveTargetConnection } = require('./test-helper.js');

const { prisma, targetDb } = createIsolatedTestClient('schoolos_v2_test');
const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');

// Secondary independent client to test multi-client transaction concurrency
const prisma2 = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL,
    },
  },
});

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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
        academicYearId: academicYearA2.id,
        name: 'Term 1 (Year 2)',
        code: `T2-Y2-${timestamp}`,
        startDate: new Date('2027-09-01'),
        endDate: new Date('2027-12-15'),
        isCurrent: false,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.termIds.push(termA2.id);

    // Class 1: Has arms on Campus A1 (Gold, Silver), an arm on Campus A2 (Bronze), and a school-wide arm (Universal)
    const classWithArms = await prisma.class.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: 'SS1 With Arms',
        code: `SS1-ARMS-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(classWithArms.id);

    const classArmGold = await prisma.classArm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        classId: classWithArms.id,
        campusId: campusA1.id, // Campus A1
        name: 'Gold',
        code: `GLD-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(classArmGold.id);

    const classArmSilver = await prisma.classArm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        classId: classWithArms.id,
        campusId: campusA1.id, // Campus A1
        name: 'Silver',
        code: `SLV-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(classArmSilver.id);

    const classArmBronze = await prisma.classArm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        classId: classWithArms.id,
        campusId: campusA2.id, // Campus A2
        name: 'Bronze',
        code: `BRZ-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(classArmBronze.id);

    const classArmUniversal = await prisma.classArm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        classId: classWithArms.id,
        campusId: null, // School-wide arm
        name: 'Universal Arm',
        code: `UNI-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(classArmUniversal.id);

    // Class 2: Has NO arms (class-wide registers permitted)
    const classWithoutArms = await prisma.class.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: 'SS2 Without Arms',
        code: `SS2-NOARM-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(classWithoutArms.id);

    // Class 3: Has only an INACTIVE arm
    const classWithInactiveArm = await prisma.class.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: 'SS3 Inactive Arm Class',
        code: `SS3-INACT-${timestamp}`,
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
        code: `ARC-${timestamp}`,
        status: AcademicStatus.ARCHIVED,
      },
    });
    tracked.classArmIds.push(inactiveArm.id);

    // Class 4 (Hybrid): Campus A1 has active arm; Campus A2 has NO arms
    const classHybrid = await prisma.class.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: 'SS4 Hybrid Class',
        code: `SS4-HYB-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(classHybrid.id);

    const hybridArmA1 = await prisma.classArm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        classId: classHybrid.id,
        campusId: campusA1.id, // Only on Campus A1!
        name: 'Hybrid Arm A1',
        code: `HYB-A1-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(hybridArmA1.id);

    // Students & Active Enrollments
    const student1 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentNumber: `STU-001-${timestamp}`,
        firstName: 'John',
        lastName: 'Doe',
        gender: Gender.MALE,
        dateOfBirth: new Date('2010-05-15'),
        currentCampusId: campusA1.id,
        status: StudentStatus.ACTIVE,
      },
    });
    tracked.studentIds.push(student1.id);

    const student2 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentNumber: `STU-002-${timestamp}`,
        firstName: 'Jane',
        lastName: 'Smith',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('2010-08-20'),
        currentCampusId: campusA1.id,
        status: StudentStatus.ACTIVE,
      },
    });
    tracked.studentIds.push(student2.id);

    const enrollment1 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: student1.id,
        academicYearId: academicYearA.id,
        classId: classWithArms.id,
        classArmId: classArmGold.id,
        campusId: campusA1.id,
        enrollmentDate: new Date('2026-09-01'),
        status: EnrollmentStatus.ACTIVE,
      },
    });
    tracked.enrollmentIds.push(enrollment1.id);

    const enrollment2 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: student2.id,
        academicYearId: academicYearA.id,
        classId: classWithArms.id,
        classArmId: classArmGold.id,
        campusId: campusA1.id,
        enrollmentDate: new Date('2026-09-01'),
        status: EnrollmentStatus.ACTIVE,
      },
    });
    tracked.enrollmentIds.push(enrollment2.id);

    // Cross-tenant fixtures (School B under Tenant B)
    const tenantB = await prisma.tenant.create({
      data: {
        name: `Foreign Tenant B ${timestamp}`,
        slug: `foreign-trust-b-${timestamp}`,
        status: TenantStatus.ACTIVE,
      },
    });
    tracked.tenantIds.push(tenantB.id);

    const schoolB = await prisma.school.create({
      data: {
        tenantId: tenantB.id,
        name: `Foreign Academy B ${timestamp}`,
        code: `FAB-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.schoolIds.push(schoolB.id);

    const campusB = await prisma.campus.create({
      data: {
        tenantId: tenantB.id,
        schoolId: schoolB.id,
        name: 'Foreign Campus B',
        code: `CMP-B-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.campusIds.push(campusB.id);

    const classB = await prisma.class.create({
      data: {
        tenantId: tenantB.id,
        schoolId: schoolB.id,
        name: 'Foreign Class B',
        code: `FCB-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(classB.id);

    const studentB = await prisma.student.create({
      data: {
        tenantId: tenantB.id,
        schoolId: schoolB.id,
        studentNumber: `STU-B-001-${timestamp}`,
        firstName: 'Foreign',
        lastName: 'Student',
        gender: Gender.MALE,
        dateOfBirth: new Date('2011-01-01'),
        status: StudentStatus.ACTIVE,
      },
    });
    tracked.studentIds.push(studentB.id);

    const testDate = new Date('2026-10-15');
    const testDate2 = new Date('2026-10-16');
    const testDate3 = new Date('2026-10-17');

    // =========================================================================
    // SECTION 1: ATTENDANCE SCHOOL POLICY PERSISTENCE & DEFAULTS
    // =========================================================================

    await test('1. AttendanceSchoolPolicy persists with EXCLUDE_FROM_DENOMINATOR default', async () => {
      const policy = await prisma.attendanceSchoolPolicy.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
        },
      });
      tracked.policyIds.push(policy.id);

      assert.ok(policy.id);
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
            classId: classWithoutArms.id,
            classArmId: null,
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
        /NO_ACTIVE_ARMS_USE_CLASS_REGISTER|Arm-level registers are not permitted for inactive, archived, or non-existent arms|ARM_NOT_FOUND|ARM_INACTIVE|Foreign key constraint (failed|violated)|violates foreign key constraint/
      );
    });

    await test('8. Composite FK rejects register with term from a different academic year', async () => {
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
    // SECTION 3: CAMPUS-AWARE REGISTER UNIQUENESS & REGISTER-TO-ARM CONSISTENCY
    // =========================================================================

    await test('9. Class-wide register with NULL campusId persists cleanly', async () => {
      const regNullCampus = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          campusId: null, // School-wide (no campus)
          academicYearId: academicYearA.id,
          termId: termA1.id,
          classId: classWithoutArms.id,
          classArmId: null,
          date: testDate,
        },
      });
      tracked.registerIds.push(regNullCampus.id);
      assert.ok(regNullCampus.id);
      assert.strictEqual(regNullCampus.campusId, null);
    });

    await test('10. Duplicate class-wide register with NULL campusId is REJECTED by NULLS NOT DISTINCT index', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: null, // Same null campus, class & date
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
          campusId: campusA1.id,
          academicYearId: academicYearA.id,
          termId: termA1.id,
          classId: classWithArms.id,
          classArmId: classArmGold.id,
          date: testDate,
        },
      });
      tracked.registerIds.push(regCampus1.id);
      assert.ok(regCampus1.id);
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
          date: testDate2,
        },
      });
      tracked.registerIds.push(regCampusA1.id);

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

    await test('14. Register-to-arm campus consistency: Campus A1 register referencing Campus A2 arm is REJECTED', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id, // Campus A1
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classWithArms.id,
            classArmId: classArmBronze.id, // Assigned to Campus A2!
            date: testDate3,
          },
        }),
        /ARM_CAMPUS_MISMATCH/
      );
    });

    await test('15. Register-to-arm campus consistency: School-wide register referencing campus-specific arm is REJECTED', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: null, // School-wide register
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classWithArms.id,
            classArmId: classArmGold.id, // Campus A1 arm!
            date: testDate3,
          },
        }),
        /CAMPUS_ARM_IN_SCHOOLWIDE_REGISTER_PROHIBITED/
      );
    });

    await test('16. Register-to-arm campus consistency: Campus-specific register referencing school-wide arm SUCCEEDS', async () => {
      const regUnivOnCampus = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          campusId: campusA1.id, // Campus A1
          academicYearId: academicYearA.id,
          termId: termA1.id,
          classId: classWithArms.id,
          classArmId: classArmUniversal.id, // School-wide arm (campusId = null)
          date: testDate3,
        },
      });
      tracked.registerIds.push(regUnivOnCampus.id);
      assert.ok(regUnivOnCampus.id);
      assert.strictEqual(regUnivOnCampus.campusId, campusA1.id);
      assert.strictEqual(regUnivOnCampus.classArmId, classArmUniversal.id);
    });

    await test('17. Register-to-arm campus consistency: Campus A2 register referencing Campus A2 arm SUCCEEDS', async () => {
      const regCampusA2Arm = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          campusId: campusA2.id, // Campus A2
          academicYearId: academicYearA.id,
          termId: termA1.id,
          classId: classWithArms.id,
          classArmId: classArmBronze.id, // Campus A2 arm
          date: testDate3,
        },
      });
      tracked.registerIds.push(regCampusA2Arm.id);
      assert.ok(regCampusA2Arm.id);
      assert.strictEqual(regCampusA2Arm.campusId, campusA2.id);
      assert.strictEqual(regCampusA2Arm.classArmId, classArmBronze.id);
    });

    // =========================================================================
    // SECTION 4: BIDIRECTIONAL CLASS/ARM GRANULARITY & CAMPUS-SCOPED ACTIVE ARM CHECKS
    // =========================================================================

    await test('18. Class with active arms: Creating class-wide register is REJECTED', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classWithArms.id, // Has active arms Arm Gold and Arm Silver
            classArmId: null,
            date: testDate2,
          },
        }),
        /Class-wide registers are not permitted for classes with active arms|ACTIVE_ARMS_EXIST_USE_ARM_REGISTER/
      );
    });

    await test('19. Class WITHOUT arms: Creating arm-level register is REJECTED', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classWithoutArms.id,
            classArmId: classArmGold.id, // Arm Gold belongs to classWithArms
            date: testDate2,
          },
        }),
        /Arm-level registers are not permitted for inactive, archived, or non-existent arms|NO_ACTIVE_ARMS_USE_CLASS_REGISTER|ARM_NOT_FOUND|ARM_INACTIVE|Foreign key constraint/
      );
    });

    await test('20. Class with INACTIVE arm: Creating arm-level register for inactive arm is REJECTED', async () => {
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
        /NO_ACTIVE_ARMS_USE_CLASS_REGISTER|Arm-level registers are not permitted for inactive, archived, or non-existent arms|ARM_INACTIVE/
      );
    });

    await test('21. Campus-aware active arm scoping: Campus A1 with active arms CANNOT create class-wide register', async () => {
      // classHybrid has active arm hybridArmA1 assigned specifically to Campus A1
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classHybrid.id,
            classArmId: null, // Class-wide on Campus A1
            date: testDate,
          },
        }),
        /ACTIVE_ARMS_EXIST_USE_ARM_REGISTER/
      );
    });

    await test('22. Campus-aware active arm scoping: Campus A2 (no active arms) CAN create class-wide register cleanly', async () => {
      // classHybrid has NO arms on Campus A2. Campus A1's arm must NOT block Campus A2!
      const regHybridA2 = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          campusId: campusA2.id, // Campus A2
          academicYearId: academicYearA.id,
          termId: termA1.id,
          classId: classHybrid.id,
          classArmId: null, // Class-wide on Campus A2
          date: testDate,
        },
      });
      tracked.registerIds.push(regHybridA2.id);
      assert.ok(regHybridA2.id);
      assert.strictEqual(regHybridA2.campusId, campusA2.id);
      assert.strictEqual(regHybridA2.classArmId, null);
    });

    await test('23. Campus-aware active arm scoping: School-wide register is REJECTED when any active arms exist in the class', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: null, // School-wide register
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: classHybrid.id,
            classArmId: null,
            date: testDate,
          },
        }),
        /ACTIVE_ARMS_EXIST_USE_ARM_REGISTER/
      );
    });

    await test('24. Structural evolution safety: Adding active arm does not invalidate historical class-wide registers', async () => {
      const historical = await prisma.attendanceRegister.findFirst({
        where: { classId: classWithoutArms.id, date: testDate, classArmId: null },
      });
      assert.ok(historical, 'Historical class-wide register must exist');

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

      const historicalAfter = await prisma.attendanceRegister.findUnique({
        where: { id: historical.id },
      });
      assert.strictEqual(historicalAfter.id, historical.id);
      assert.strictEqual(historicalAfter.classArmId, null);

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
        /Class-wide registers are not permitted for classes with active arms|ACTIVE_ARMS_EXIST_USE_ARM_REGISTER/
      );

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

    await test('25. Structural coordination & deletion protection: Deactivating an arm preserves historical registers, physical delete is rejected', async () => {
      const historicalArmReg = await prisma.attendanceRegister.findUnique({
        where: { id: tracked.registerIds[1] },
      });
      assert.ok(historicalArmReg);

      // Deactivate classArmGold (soft deactivation)
      await prisma.classArm.update({
        where: { id: classArmGold.id },
        data: { status: AcademicStatus.ARCHIVED },
      });

      // Verify historical register remains completely unchanged and valid
      const regAfterDeactivate = await prisma.attendanceRegister.findUnique({
        where: { id: historicalArmReg.id },
      });
      assert.strictEqual(regAfterDeactivate.id, historicalArmReg.id);
      assert.strictEqual(regAfterDeactivate.classArmId, classArmGold.id);

      // Verify that physical DELETE on classArmGold is strictly rejected by foreign key constraint (onDelete: Restrict)
      const deleteClient = maintPrisma || prisma;
      await assert.rejects(
        deleteClient.classArm.delete({ where: { id: classArmGold.id } }),
        /Foreign key constraint (failed|violated)|violates foreign key constraint/
      );

      // Re-activate classArmGold for downstream tests
      await prisma.classArm.update({
        where: { id: classArmGold.id },
        data: { status: AcademicStatus.ACTIVE },
      });
    });

    // =========================================================================
    // SECTION 5: PROVEN CONCURRENCY SAFETY VIA SYNCHRONIZED MULTI-CLIENT TRANSACTIONS
    // =========================================================================

    await test('26. Concurrency race: Forward order (T1 Arm, T2 Class-wide) serializes and rejects T2 cleanly', async () => {
      const raceClassA = await prisma.class.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          name: 'Race Class A',
          code: `RCA-${timestamp}`,
          status: AcademicStatus.ACTIVE,
        },
      });
      tracked.classIds.push(raceClassA.id);

      const raceArmA = await prisma.classArm.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          classId: raceClassA.id,
          campusId: campusA1.id,
          name: 'Race Arm A',
          code: `RAA-${timestamp}`,
          status: AcademicStatus.ACTIVE,
        },
      });
      tracked.classArmIds.push(raceArmA.id);

      const raceDateA = new Date('2026-11-10');
      let t1Inserted = false;

      // Client 1 inserts arm register, holds transaction open for 400ms before committing
      const p1 = prisma.$transaction(async (tx1) => {
        const reg1 = await tx1.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: raceClassA.id,
            classArmId: raceArmA.id,
            date: raceDateA,
          },
        });
        t1Inserted = true;
        await sleep(400);
        return reg1;
      });

      // Client 2 on separate connection waits until T1 has inserted, then attempts class-wide register
      const p2 = (async () => {
        while (!t1Inserted) await sleep(20);
        return prisma2.$transaction(async (tx2) => {
          return tx2.attendanceRegister.create({
            data: {
              tenantId: tenantA.id,
              schoolId: schoolA.id,
              campusId: campusA1.id,
              academicYearId: academicYearA.id,
              termId: termA1.id,
              classId: raceClassA.id,
              classArmId: null,
              date: raceDateA,
            },
          });
        });
      })();

      const results = await Promise.allSettled([p1, p2]);
      assert.strictEqual(results[0].status, 'fulfilled', 'T1 must succeed');
      assert.strictEqual(results[1].status, 'rejected', 'T2 must be rejected with overlap conflict');
      assert.match(results[1].reason.message, /CROSS_GRANULARITY_REGISTER_EXISTS|ACTIVE_ARMS_EXIST_USE_ARM_REGISTER|Class-wide registers are not permitted/);
      tracked.registerIds.push(results[0].value.id);

      const count = await prisma.attendanceRegister.count({
        where: { classId: raceClassA.id, campusId: campusA1.id, date: raceDateA },
      });
      assert.strictEqual(count, 1, 'Database must contain strictly one register');
    });

    await test('27. Concurrency race: Reverse order (T1 Class-wide, T2 Arm) serializes and rejects T2 cleanly', async () => {
      const raceClassB = await prisma.class.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          name: 'Race Class B',
          code: `RCB-${timestamp}`,
          status: AcademicStatus.ACTIVE,
        },
      });
      tracked.classIds.push(raceClassB.id);

      const raceArmB = await prisma.classArm.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          classId: raceClassB.id,
          campusId: campusA1.id,
          name: 'Race Arm B',
          code: `RAB-${timestamp}`,
          status: AcademicStatus.INACTIVE, // Initially inactive
        },
      });
      tracked.classArmIds.push(raceArmB.id);

      const raceDateB = new Date('2026-11-11');
      let t1Inserted = false;

      // Client 1 inserts class-wide register (allowed because arm is inactive), holds lock
      const p1 = prisma.$transaction(async (tx1) => {
        const reg1 = await tx1.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: raceClassB.id,
            classArmId: null,
            date: raceDateB,
          },
        });
        t1Inserted = true;
        await sleep(400);
        return reg1;
      });

      // Client 2 activates arm and attempts arm register
      const p2 = (async () => {
        while (!t1Inserted) await sleep(20);
        return prisma2.$transaction(async (tx2) => {
          await tx2.classArm.update({
            where: { id: raceArmB.id },
            data: { status: AcademicStatus.ACTIVE },
          });
          return tx2.attendanceRegister.create({
            data: {
              tenantId: tenantA.id,
              schoolId: schoolA.id,
              campusId: campusA1.id,
              academicYearId: academicYearA.id,
              termId: termA1.id,
              classId: raceClassB.id,
              classArmId: raceArmB.id,
              date: raceDateB,
            },
          });
        });
      })();

      const results = await Promise.allSettled([p1, p2]);
      assert.strictEqual(results[0].status, 'fulfilled', 'T1 must succeed');
      assert.strictEqual(results[1].status, 'rejected', 'T2 must be rejected with overlap conflict');
      assert.match(results[1].reason.message, /CROSS_GRANULARITY_REGISTER_EXISTS/);
      tracked.registerIds.push(results[0].value.id);

      const count = await prisma.attendanceRegister.count({
        where: { classId: raceClassB.id, campusId: campusA1.id, date: raceDateB },
      });
      assert.strictEqual(count, 1, 'Database must contain strictly one register');
    });

    await test('28. Concurrency race: Structural arm modification races against register creation and coordinates via class lock', async () => {
      const raceClassC = await prisma.class.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          name: 'Race Class C Struct',
          code: `RCC-${timestamp}`,
          status: AcademicStatus.ACTIVE,
        },
      });
      tracked.classIds.push(raceClassC.id);

      const raceArmC = await prisma.classArm.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          classId: raceClassC.id,
          campusId: campusA1.id,
          name: 'Race Arm C',
          code: `RAC-${timestamp}`,
          status: AcademicStatus.INACTIVE, // Initially inactive
        },
      });
      tracked.classArmIds.push(raceArmC.id);

      const raceDateC = new Date('2026-11-20');
      let t1Inserted = false;
      let t2BlockedDuration = 0;

      // Client 1: Inserts class-wide register, holding class advisory lock for 450ms
      const p1 = prisma.$transaction(async (tx1) => {
        const reg1 = await tx1.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: raceClassC.id,
            classArmId: null,
            date: raceDateC,
          },
        });
        t1Inserted = true;
        await sleep(450);
        return reg1;
      });

      // Client 2: Attempts structural change (activating raceArmC) on Class C concurrently
      const p2 = (async () => {
        while (!t1Inserted) await sleep(20);
        const start = Date.now();
        return prisma2.$transaction(async (tx2) => {
          // This update triggers trg_coordinate_class_arm_structural_change which blocks on the class-level advisory lock!
          await tx2.classArm.update({
            where: { id: raceArmC.id },
            data: { status: AcademicStatus.ACTIVE },
          });
          t2BlockedDuration = Date.now() - start;
          // Attempt conflicting arm register creation
          return tx2.attendanceRegister.create({
            data: {
              tenantId: tenantA.id,
              schoolId: schoolA.id,
              campusId: campusA1.id,
              academicYearId: academicYearA.id,
              termId: termA1.id,
              classId: raceClassC.id,
              classArmId: raceArmC.id,
              date: raceDateC,
            },
          });
        });
      })();

      const results = await Promise.allSettled([p1, p2]);
      assert.strictEqual(results[0].status, 'fulfilled', 'T1 register creation must succeed');
      assert.strictEqual(results[1].status, 'rejected', 'T2 must be rejected after unblocking');
      assert.match(results[1].reason.message, /CROSS_GRANULARITY_REGISTER_EXISTS/);
      assert.ok(t2BlockedDuration >= 400, `T2 must have been blocked by class advisory lock, waited ${t2BlockedDuration}ms`);
      tracked.registerIds.push(results[0].value.id);

      const count = await prisma.attendanceRegister.count({
        where: { classId: raceClassC.id, campusId: campusA1.id, date: raceDateC },
      });
      assert.strictEqual(count, 1, 'Database must contain strictly one register');
    });

    await test('29. Concurrency non-interference: Unrelated classes and dates do NOT block each other', async () => {
      const clsIndep1 = await prisma.class.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          name: 'Indep Class 1',
          code: `IND1-${timestamp}`,
          status: AcademicStatus.ACTIVE,
        },
      });
      tracked.classIds.push(clsIndep1.id);

      const clsIndep2 = await prisma.class.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          name: 'Indep Class 2',
          code: `IND2-${timestamp}`,
          status: AcademicStatus.ACTIVE,
        },
      });
      tracked.classIds.push(clsIndep2.id);

      const indepDate = new Date('2026-11-12');
      let t1Inserted = false;
      let t1StillHolding = false;
      let t2CompletedWhileT1Held = false;

      const p1 = prisma.$transaction(async (tx1) => {
        const reg1 = await tx1.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: clsIndep1.id,
            classArmId: null,
            date: indepDate,
          },
        });
        t1Inserted = true;
        t1StillHolding = true;
        await sleep(500);
        t1StillHolding = false;
        return reg1;
      });

      const p2 = (async () => {
        while (!t1Inserted) await sleep(20);
        const reg2 = await prisma2.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            academicYearId: academicYearA.id,
            termId: termA1.id,
            classId: clsIndep2.id, // Different class!
            classArmId: null,
            date: indepDate,
          },
        });
        t2CompletedWhileT1Held = t1StillHolding;
        return reg2;
      })();

      const [r1, r2] = await Promise.all([p1, p2]);
      tracked.registerIds.push(r1.id, r2.id);
      assert.strictEqual(t2CompletedWhileT1Held, true, 'Unrelated class register must complete without being blocked');
    });

    await test('30. Concurrency stress loop: 5 repeated simultaneous races all resolve with 100% mutual exclusion', async () => {
      const stressClass = await prisma.class.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          name: 'Stress Race Class',
          code: `STRESS-${timestamp}`,
          status: AcademicStatus.ACTIVE,
        },
      });
      tracked.classIds.push(stressClass.id);

      for (let i = 1; i <= 5; i++) {
        const stressDate = new Date(`2026-12-0${i}`);
        const [res1, res2] = await Promise.allSettled([
          prisma.attendanceRegister.create({
            data: {
              tenantId: tenantA.id,
              schoolId: schoolA.id,
              campusId: campusA1.id,
              academicYearId: academicYearA.id,
              termId: termA1.id,
              classId: stressClass.id,
              classArmId: null,
              date: stressDate,
            },
          }),
          prisma2.attendanceRegister.create({
            data: {
              tenantId: tenantA.id,
              schoolId: schoolA.id,
              campusId: campusA1.id,
              academicYearId: academicYearA.id,
              termId: termA1.id,
              classId: stressClass.id,
              classArmId: null,
              date: stressDate,
            },
          }),
        ]);

        const fulfilled = [res1, res2].filter((r) => r.status === 'fulfilled');
        const rejected = [res1, res2].filter((r) => r.status === 'rejected');
        assert.strictEqual(fulfilled.length, 1, `Iteration ${i}: Exactly one insertion must succeed`);
        assert.strictEqual(rejected.length, 1, `Iteration ${i}: Exactly one insertion must fail`);
        tracked.registerIds.push(fulfilled[0].value.id);
      }
    });

    // =========================================================================
    // SECTION 6: ATTENDANCE RECORD PERSISTENCE & ENROLLMENT CONTEXT INTEGRITY
    // =========================================================================

    const targetRegister = tracked.registerIds[1]; // regCampus1 from test 11 (classWithArms, classArmGold, campusA1, 2026-10-15)

    await test('31. AttendanceRecord persists with explicit UNMARKED status by default', async () => {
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

    await test('32. Unique constraint rejects duplicate attendance record for same student and register', async () => {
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

    await test('33. Composite FK rejects record pointing to student from another school', async () => {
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

    await test('34. Composite FK rejects record with enrollment belonging to a DIFFERENT student', async () => {
      const freshReg = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          campusId: campusA1.id,
          academicYearId: academicYearA.id,
          termId: termA1.id,
          classId: classWithArms.id,
          classArmId: classArmGold.id,
          date: new Date('2026-10-28'),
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

    // Trigger check_attendance_record_context assertions
    await test('35. Enrollment context trigger rejects record when enrollment class does NOT match register class', async () => {
      const stuDifferentClass = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          studentNumber: `STU-DIFF-CLASS-${timestamp}`,
          firstName: 'Bob',
          lastName: 'Brown',
          gender: Gender.MALE,
          dateOfBirth: new Date('2010-03-12'),
          status: StudentStatus.ACTIVE,
        },
      });
      tracked.studentIds.push(stuDifferentClass.id);

      const enrDifferentClass = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          studentId: stuDifferentClass.id,
          academicYearId: academicYearA.id,
          classId: classWithoutArms.id, // Enrolled in classWithoutArms
          campusId: campusA1.id,
          enrollmentDate: new Date('2026-09-01'),
        },
      });
      tracked.enrollmentIds.push(enrDifferentClass.id);

      // Attempt to link this enrollment to targetRegister (which is classWithArms)
      await assert.rejects(
        prisma.attendanceRecord.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            registerId: targetRegister, // classWithArms
            studentId: stuDifferentClass.id,
            enrollmentId: enrDifferentClass.id,
            status: AttendanceStatus.PRESENT,
          },
        }),
        /ENROLLMENT_CLASS_MISMATCH/
      );
    });

    await test('36. Enrollment context trigger rejects record when enrollment arm does NOT match arm-level register', async () => {
      const stuSilver = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          studentNumber: `STU-SILVER-${timestamp}`,
          firstName: 'Charlie',
          lastName: 'Silver',
          gender: Gender.MALE,
          dateOfBirth: new Date('2010-07-04'),
          status: StudentStatus.ACTIVE,
        },
      });
      tracked.studentIds.push(stuSilver.id);

      const enrSilver = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          studentId: stuSilver.id,
          academicYearId: academicYearA.id,
          classId: classWithArms.id,
          classArmId: classArmSilver.id, // Enrolled in Silver arm
          campusId: campusA1.id,
          enrollmentDate: new Date('2026-09-01'),
        },
      });
      tracked.enrollmentIds.push(enrSilver.id);

      // Attempt to link to targetRegister (which is Gold arm)
      await assert.rejects(
        prisma.attendanceRecord.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            registerId: targetRegister, // Gold arm register
            studentId: stuSilver.id,
            enrollmentId: enrSilver.id,
            status: AttendanceStatus.PRESENT,
          },
        }),
        /ENROLLMENT_ARM_MISMATCH/
      );
    });

    await test('37. Enrollment context trigger rejects record when enrollment campus does NOT match campus register', async () => {
      const stuCampus2 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          studentNumber: `STU-CMP2-${timestamp}`,
          firstName: 'David',
          lastName: 'Campus2',
          gender: Gender.MALE,
          dateOfBirth: new Date('2010-09-09'),
          status: StudentStatus.ACTIVE,
        },
      });
      tracked.studentIds.push(stuCampus2.id);

      const enrCampus2 = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          studentId: stuCampus2.id,
          academicYearId: academicYearA.id,
          classId: classWithArms.id,
          classArmId: classArmGold.id,
          campusId: campusA2.id, // Campus A2
          enrollmentDate: new Date('2026-09-01'),
        },
      });
      tracked.enrollmentIds.push(enrCampus2.id);

      // Attempt to link to targetRegister (which is Campus A1)
      await assert.rejects(
        prisma.attendanceRecord.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            registerId: targetRegister, // Campus A1 register
            studentId: stuCampus2.id,
            enrollmentId: enrCampus2.id,
            status: AttendanceStatus.PRESENT,
          },
        }),
        /ENROLLMENT_CAMPUS_MISMATCH/
      );
    });

    await test('38. Enrollment context trigger rejects record for attendance date prior to student enrollment date', async () => {
      const stuLate = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          studentNumber: `STU-LATE-${timestamp}`,
          firstName: 'Late',
          lastName: 'Enrollee',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('2010-11-11'),
          status: StudentStatus.ACTIVE,
        },
      });
      tracked.studentIds.push(stuLate.id);

      const enrLate = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          studentId: stuLate.id,
          academicYearId: academicYearA.id,
          classId: classWithArms.id,
          classArmId: classArmGold.id,
          campusId: campusA1.id,
          enrollmentDate: new Date('2026-11-01'), // Future enrollment date
        },
      });
      tracked.enrollmentIds.push(enrLate.id);

      // Attempt to mark on targetRegister (date is 2026-10-15, prior to enrollment date)
      await assert.rejects(
        prisma.attendanceRecord.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            registerId: targetRegister,
            studentId: stuLate.id,
            enrollmentId: enrLate.id,
            status: AttendanceStatus.PRESENT,
          },
        }),
        /ENROLLMENT_DATE_FUTURE/
      );
    });

    await test('39. Enrollment context trigger rejects record when student exited before register attendance date', async () => {
      const stuExited = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          studentNumber: `STU-EXIT-${timestamp}`,
          firstName: 'Exited',
          lastName: 'Student',
          gender: Gender.MALE,
          dateOfBirth: new Date('2010-04-04'),
          status: StudentStatus.TRANSFERRED,
        },
      });
      tracked.studentIds.push(stuExited.id);

      const enrExited = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          studentId: stuExited.id,
          academicYearId: academicYearA.id,
          classId: classWithArms.id,
          classArmId: classArmGold.id,
          campusId: campusA1.id,
          enrollmentDate: new Date('2026-09-01'),
          exitDate: new Date('2026-10-01'), // Exited before targetRegister date 2026-10-15
          status: EnrollmentStatus.TRANSFERRED,
        },
      });
      tracked.enrollmentIds.push(enrExited.id);

      await assert.rejects(
        prisma.attendanceRecord.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            registerId: targetRegister,
            studentId: stuExited.id,
            enrollmentId: enrExited.id,
            status: AttendanceStatus.PRESENT,
          },
        }),
        /ENROLLMENT_EXITED_BEFORE_DATE/
      );
    });

    // =========================================================================
    // SECTION 7: EXCUSE REASON CHECK CONSTRAINTS
    // =========================================================================

    await test('40. Check constraint rejects EXCUSED status when excuseReason is NULL', async () => {
      await assert.rejects(
        prisma.attendanceRecord.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            registerId: targetRegister,
            studentId: student2.id,
            enrollmentId: enrollment2.id,
            status: AttendanceStatus.EXCUSED,
            excuseReason: null,
          },
        }),
        /att_records_excuse_reason_check/
      );
    });

    await test('41. Check constraint rejects EXCUSED status with excuseReason shorter than 3 characters', async () => {
      await assert.rejects(
        prisma.attendanceRecord.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            registerId: targetRegister,
            studentId: student2.id,
            enrollmentId: enrollment2.id,
            status: AttendanceStatus.EXCUSED,
            excuseReason: 'ok',
          },
        }),
        /att_records_excuse_reason_check/
      );
    });

    await test('42. Check constraint rejects non-EXCUSED status (e.g. ABSENT) when excuseReason is provided', async () => {
      await assert.rejects(
        prisma.attendanceRecord.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            registerId: targetRegister,
            studentId: student2.id,
            enrollmentId: enrollment2.id,
            status: AttendanceStatus.ABSENT,
            excuseReason: 'Medical appointment',
          },
        }),
        /att_records_excuse_reason_check/
      );
    });

    await test('43. Valid EXCUSED record with substantive reason is successfully accepted', async () => {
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

    await test('44. Check constraint rejects isFinalized=true when finalizedAt or finalizedByUserId is NULL', async () => {
      await assert.rejects(
        prisma.attendanceRegister.update({
          where: { tenantId_schoolId_id: { tenantId: tenantA.id, schoolId: schoolA.id, id: regForFinalize } },
          data: {
            status: AttendanceRegisterStatus.FINALIZED,
            isFinalized: true,
            finalizedAt: null,
            finalizedByUserId: 'usr_admin_1',
          },
        }),
        /att_registers_finalization_check/
      );
    });

    await test('45. Check constraint accepts valid finalization with all required audit metadata', async () => {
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

    await test('46. Check constraint rejects status=REOPENED when reopenReason is missing or too short', async () => {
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
            reopenReason: 'no',
          },
        }),
        /att_registers_reopen_check/
      );
    });

    await test('47. Check constraint accepts valid administrative reopening with mandatory reason', async () => {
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
    // SECTION 9: AUDIT LOG CREATION & UNCONDITIONAL IMMUTABILITY
    // =========================================================================

    let testAuditLog;

    await test('48. AttendanceAuditLog creates valid register audit entries', async () => {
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
      assert.ok(testAuditLog.id);
      assert.strictEqual(testAuditLog.action, AttendanceAuditAction.REGISTER_REOPENED);
      assert.strictEqual(testAuditLog.actorRole, 'SCHOOL_ADMIN');
    });

    await test('49. Database-level immutability: UPDATE on AttendanceAuditLog is strictly REJECTED', async () => {
      await assert.rejects(
        prisma.attendanceAuditLog.update({
          where: { tenantId_schoolId_id: { tenantId: tenantA.id, schoolId: schoolA.id, id: testAuditLog.id } },
          data: { reason: 'Tampered reason attempting unauthorized mutation' },
        }),
        /AUDIT_LOG_IMMUTABLE|AttendanceAuditLog records are strictly immutable|permission denied/
      );
    });

    await test('50. Database-level immutability: DELETE on AttendanceAuditLog is strictly REJECTED', async () => {
      await assert.rejects(
        prisma.attendanceAuditLog.delete({
          where: { tenantId_schoolId_id: { tenantId: tenantA.id, schoolId: schoolA.id, id: testAuditLog.id } },
        }),
        /AUDIT_LOG_IMMUTABLE|AttendanceAuditLog records are strictly immutable|permission denied/
      );
    });

    await test('51. Database-level immutability: Setting bypass session variable does NOT permit DELETE', async () => {
      await prisma.$executeRawUnsafe("SET schoolos.allow_audit_cleanup = 'true';");
      await assert.rejects(
        prisma.attendanceAuditLog.delete({
          where: { tenantId_schoolId_id: { tenantId: tenantA.id, schoolId: schoolA.id, id: testAuditLog.id } },
        }),
        /(AUDIT_LOG_IMMUTABLE|permission denied)/
      );
    });

    // =========================================================================
    // SECTION 10: DEVELOPMENT DATABASE BASELINE INTEGRITY
    // =========================================================================

    await test('52. Baseline safety check: schoolos_v2_dev remains strictly frozen at exactly 21 tables', async () => {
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
    // Teardown tracked test records in reverse dependency order via test maintenance client
    const cleanupClient = maintPrisma || prisma;
    try {
      // Clean up audit logs using TRUNCATE (which does not fire row triggers)
      await cleanupClient.$executeRawUnsafe('TRUNCATE TABLE "att_audit_logs" CASCADE;');

      if (tracked.tenantIds.length) {
        await cleanupClient.attendanceRecord.deleteMany({ where: { tenantId: { in: tracked.tenantIds } } });
        await cleanupClient.attendanceRegister.deleteMany({ where: { tenantId: { in: tracked.tenantIds } } });
        await cleanupClient.attendanceSchoolPolicy.deleteMany({ where: { tenantId: { in: tracked.tenantIds } } });
        await cleanupClient.studentEnrollment.deleteMany({ where: { tenantId: { in: tracked.tenantIds } } });
        await cleanupClient.student.deleteMany({ where: { tenantId: { in: tracked.tenantIds } } });
        await cleanupClient.classArm.deleteMany({ where: { tenantId: { in: tracked.tenantIds } } });
        await cleanupClient.class.deleteMany({ where: { tenantId: { in: tracked.tenantIds } } });
        await cleanupClient.academicTerm.deleteMany({ where: { tenantId: { in: tracked.tenantIds } } });
        await cleanupClient.academicYear.deleteMany({ where: { tenantId: { in: tracked.tenantIds } } });
        await cleanupClient.campus.deleteMany({ where: { tenantId: { in: tracked.tenantIds } } });
        await cleanupClient.school.deleteMany({ where: { tenantId: { in: tracked.tenantIds } } });
        await cleanupClient.tenant.deleteMany({ where: { id: { in: tracked.tenantIds } } });
      }
    } catch (cleanupErr) {
      console.warn('Cleanup warning:', cleanupErr.message);
    }
    if (maintPrisma) await maintPrisma.$disconnect();
    await prisma.$disconnect();
    await prisma2.$disconnect();
  }
}

runAttendanceIntegrityTests().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
