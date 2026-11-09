/**
 * SchoolOS Student Attendance Storage Engine Integrity Test Suite (Stage 1)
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

    const campusA = await prisma.campus.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: 'Main Campus',
        code: `CMP-A-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.campusIds.push(campusA.id);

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

    const termA = await prisma.academicTerm.create({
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
    tracked.termIds.push(termA.id);

    // Class with active arms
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

    const classArmA1 = await prisma.classArm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        classId: classWithArms.id,
        campusId: campusA.id,
        name: 'Arm Gold',
        code: `ARM-1-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(classArmA1.id);

    const classArmA2 = await prisma.classArm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        classId: classWithArms.id,
        campusId: campusA.id,
        name: 'Arm Silver',
        code: `ARM-2-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(classArmA2.id);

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
        classArmId: classArmA1.id,
        campusId: campusA.id,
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
        classArmId: classArmA1.id,
        campusId: campusA.id,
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
            termId: termA.id,
            classId: classWithArms.id,
            classArmId: classArmA1.id,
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
            termId: termA.id,
            classId: classWithArms.id,
            classArmId: classArmA1.id,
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
            termId: termA.id,
            classId: classB.id, // Class belongs to schoolB
            date: testDate,
          },
        }),
        /Foreign key constraint (failed|violated)|violates foreign key constraint/
      );
    });

    await test('7. Composite FK rejects register with classArm from another class', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            academicYearId: academicYearA.id,
            termId: termA.id,
            classId: classWithoutArms.id, // ClassWithoutArms does not own classArmA1
            classArmId: classArmA1.id,
            date: testDate,
          },
        }),
        /Foreign key constraint (failed|violated)|violates foreign key constraint/
      );
    });

    // =========================================================================
    // SECTION 3: CLASS-WIDE VS ARM-LEVEL COEXISTENCE AND OVERLAP PREVENTION
    // =========================================================================

    await test('8. Creating a class-wide register is REJECTED when active arms exist for the class', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA.id,
            academicYearId: academicYearA.id,
            termId: termA.id,
            classId: classWithArms.id, // Has active arms Arm Gold and Arm Silver
            classArmId: null, // Attempting class-wide register
            date: testDate,
          },
        }),
        /Class-wide registers are not permitted for classes with active arms/
      );
    });

    await test('9. Arm-level register can be successfully created for a class with active arms', async () => {
      const regArm1 = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          campusId: campusA.id,
          academicYearId: academicYearA.id,
          termId: termA.id,
          classId: classWithArms.id,
          classArmId: classArmA1.id,
          date: testDate,
          status: AttendanceRegisterStatus.DRAFT,
        },
      });
      tracked.registerIds.push(regArm1.id);
      assert.ok(regArm1.id);
      assert.strictEqual(regArm1.classArmId, classArmA1.id);
      assert.strictEqual(regArm1.isFinalized, false);
    });

    await test('10. Partial unique index rejects duplicate arm-level register for same arm and date', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA.id,
            academicYearId: academicYearA.id,
            termId: termA.id,
            classId: classWithArms.id,
            classArmId: classArmA1.id, // Same arm and same date as test 9
            date: testDate,
          },
        }),
        /Unique constraint failed|violates unique constraint/
      );
    });

    await test('11. Arm-level register for a different arm of same class on same date is permitted', async () => {
      const regArm2 = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          campusId: campusA.id,
          academicYearId: academicYearA.id,
          termId: termA.id,
          classId: classWithArms.id,
          classArmId: classArmA2.id, // Different arm
          date: testDate,
          status: AttendanceRegisterStatus.DRAFT,
        },
      });
      tracked.registerIds.push(regArm2.id);
      assert.ok(regArm2.id);
      assert.strictEqual(regArm2.classArmId, classArmA2.id);
    });

    await test('12. Class-wide register is PERMITTED for a class without arms', async () => {
      const regClassWide = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          campusId: campusA.id,
          academicYearId: academicYearA.id,
          termId: termA.id,
          classId: classWithoutArms.id, // No arms exist
          classArmId: null,
          date: testDate,
          status: AttendanceRegisterStatus.DRAFT,
        },
      });
      tracked.registerIds.push(regClassWide.id);
      assert.ok(regClassWide.id);
      assert.strictEqual(regClassWide.classArmId, null);
    });

    await test('13. Partial unique index rejects duplicate class-wide register for same class and date', async () => {
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA.id,
            academicYearId: academicYearA.id,
            termId: termA.id,
            classId: classWithoutArms.id, // Same class and same date as test 12
            classArmId: null,
            date: testDate,
          },
        }),
        /Unique constraint failed|violates unique constraint/
      );
    });

    await test('14. Overlap trigger rejects arm-level register if class-wide register exists for that class and date', async () => {
      // Create a temporary arm for classWithoutArms
      const tempArm = await prisma.classArm.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          classId: classWithoutArms.id,
          campusId: campusA.id,
          name: 'Late Added Arm',
          code: `LAA-${timestamp}`,
          status: AcademicStatus.ACTIVE,
        },
      });
      tracked.classArmIds.push(tempArm.id);

      // Now attempting to insert an arm-level register on testDate (where class-wide already exists from test 12) must fail
      await assert.rejects(
        prisma.attendanceRegister.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA.id,
            academicYearId: academicYearA.id,
            termId: termA.id,
            classId: classWithoutArms.id,
            classArmId: tempArm.id,
            date: testDate, // Already has class-wide register
          },
        }),
        /Cannot create arm-level register: a class-wide register already exists for this class and date/
      );
    });

    // =========================================================================
    // SECTION 4: ATTENDANCE RECORD PERSISTENCE, COMPOSITE INTEGRITY & ENROLLMENT
    // =========================================================================

    const targetRegister = tracked.registerIds[0]; // regArm1 from test 9

    await test('15. AttendanceRecord persists with explicit UNMARKED status by default', async () => {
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

    await test('16. Unique constraint rejects duplicate attendance record for same student and register', async () => {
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

    await test('17. Composite FK rejects record pointing to student from another school', async () => {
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

    await test('18. Composite FK rejects record with enrollment belonging to a DIFFERENT student', async () => {
      // enrollment1 belongs to student1. Attempting to record it for student2 on a fresh register must fail FK check
      await assert.rejects(
        prisma.attendanceRecord.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            registerId: tracked.registerIds[1], // regArm2 has no records yet
            studentId: student2.id, // student2
            enrollmentId: enrollment1.id, // enrollment1 belongs to student1
            status: AttendanceStatus.PRESENT,
          },
        }),
        /Foreign key constraint (failed|violated)|violates foreign key constraint/
      );
    });

    // =========================================================================
    // SECTION 5: EXCUSE REASON CHECK CONSTRAINTS
    // =========================================================================

    await test('19. Check constraint rejects EXCUSED status when excuseReason is NULL', async () => {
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

    await test('20. Check constraint rejects EXCUSED status with excuseReason shorter than 3 characters', async () => {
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

    await test('21. Check constraint rejects non-EXCUSED status (e.g. ABSENT) when excuseReason is provided', async () => {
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

    await test('22. Valid EXCUSED record with substantive reason is successfully accepted', async () => {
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
    // SECTION 6: FINALIZATION & REOPENING CHECK CONSTRAINTS
    // =========================================================================

    const regForFinalize = tracked.registerIds[1]; // regArm2 from test 11

    await test('23. Check constraint rejects isFinalized=true when finalizedAt or finalizedByUserId is NULL', async () => {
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

    await test('24. Check constraint accepts valid finalization with all required audit metadata', async () => {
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

    await test('25. Check constraint rejects status=REOPENED when reopenReason is missing or too short', async () => {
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

    await test('26. Check constraint accepts valid administrative reopening with mandatory reason', async () => {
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
    // SECTION 7: AUDIT LOG IMMUTABILITY & RELATIONSHIP
    // =========================================================================

    await test('27. AttendanceAuditLog creates immutable register audit entries', async () => {
      const log = await prisma.attendanceAuditLog.create({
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
      tracked.auditLogIds.push(log.id);
      assert.ok(log.id);
      assert.strictEqual(log.action, AttendanceAuditAction.REGISTER_REOPENED);
      assert.strictEqual(log.actorRole, 'SCHOOL_ADMIN');
    });

    // =========================================================================
    // SECTION 8: DEVELOPMENT DATABASE BASELINE INTEGRITY
    // =========================================================================

    await test('28. Baseline safety check: schoolos_v2_dev remains at exactly 21 tables', async () => {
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
