/**
 * Timetable Stage 1 Remediation Integrity & Concurrency Test Suite
 * Targets dedicated disposable test database: schoolos_v2_test
 */

const assert = require('assert');
const {
  TimetableScheduleStatus,
  PeriodSlotType,
  VenueStatus,
  VenueType,
  DayOfWeek,
  AssignmentRole,
  AssignmentStatus,
  StaffStatus,
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
  PlatformRole,
  MembershipStatus,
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

async function runRemediationTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting Timetable Stage 1 Remediation Tests on target: ${targetDb}...\n`);

  const tracked = {
    tenantIds: [],
    schoolIds: [],
    campusIds: [],
    academicYearIds: [],
    academicTermIds: [],
    classIds: [],
    classArmIds: [],
    staffProfileIds: [],
    subjectIds: [],
    venueIds: [],
    bellScheduleIds: [],
    periodSlotIds: [],
    scheduleIds: [],
    entryIds: [],
    userIds: [],
  };

  try {
    // -------------------------------------------------------------
    // Core Fixture Setup
    // -------------------------------------------------------------
    const ts = Date.now();
    const tenant = await prisma.tenant.create({
      data: {
        name: `Remediation Tenant ${ts}`,
        slug: `rem-tenant-${ts}`,
        status: TenantStatus.ACTIVE,
      },
    });
    tracked.tenantIds.push(tenant.id);

    const school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: 'Remediation School',
        code: `REM-SCH-${ts}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.schoolIds.push(school.id);

    const campus1 = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Main Campus',
        code: `CMP-1-${ts}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.campusIds.push(campus1.id);

    const campus2 = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Annex Campus',
        code: `CMP-2-${ts}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.campusIds.push(campus2.id);

    const year1 = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `2026/2027 Session ${ts}`,
        code: `AY1-${ts}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.academicYearIds.push(year1.id);

    const year2 = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `2027/2028 Session ${ts}`,
        code: `AY2-${ts}`,
        startDate: new Date('2027-09-01'),
        endDate: new Date('2028-07-31'),
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.academicYearIds.push(year2.id);

    const term1 = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year1.id,
        name: 'Term 1',
        code: `T1-${ts}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.academicTermIds.push(term1.id);

    const term2InYear2 = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year2.id,
        name: 'Term 1 Year 2',
        code: `T2Y2-${ts}`,
        startDate: new Date('2027-09-01'),
        endDate: new Date('2027-12-15'),
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.academicTermIds.push(term2InYear2.id);

    const classJss1 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'JSS 1',
        code: `JSS1-${ts}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(classJss1.id);

    const classJss2 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'JSS 2',
        code: `JSS2-${ts}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(classJss2.id);

    const armJss1A = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: classJss1.id,
        campusId: campus1.id,
        name: 'JSS 1A',
        code: `JSS1A-${ts}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(armJss1A.id);

    const armJss1B = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: classJss1.id,
        campusId: campus1.id,
        name: 'JSS 1B',
        code: `JSS1B-${ts}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(armJss1B.id);

    const subjectMath = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Mathematics',
        normalizedName: `mathematics-${ts}`,
        code: `MTH-${ts}`,
        normalizedCode: `mth-${ts}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(subjectMath.id);

    const subjectEng = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'English',
        normalizedName: `english-${ts}`,
        code: `ENG-${ts}`,
        normalizedCode: `eng-${ts}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(subjectEng.id);

    const teacherAde = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        primaryCampusId: campus1.id,
        staffNumber: `STF-REM-${ts}-01`,
        firstName: 'Ade',
        lastName: 'Ojo',
        gender: 'MALE',
        dateOfBirth: new Date('1990-01-01'),
        joiningDate: new Date('2026-01-01'),
        status: StaffStatus.ACTIVE,
      },
    });
    tracked.staffProfileIds.push(teacherAde.id);

    const teacherBola = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        primaryCampusId: campus1.id,
        staffNumber: `STF-REM-${ts}-02`,
        firstName: 'Bola',
        lastName: 'Tinubu',
        gender: 'FEMALE',
        dateOfBirth: new Date('1992-02-02'),
        joiningDate: new Date('2026-01-01'),
        status: StaffStatus.ACTIVE,
      },
    });
    tracked.staffProfileIds.push(teacherBola.id);

    await prisma.staffCampusAllocation.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        staffProfileId: teacherAde.id,
        campusId: campus1.id,
        isPrimary: true,
      },
    });

    await prisma.staffCampusAllocation.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        staffProfileId: teacherBola.id,
        campusId: campus1.id,
        isPrimary: true,
      },
    });

    await prisma.staffCampusAllocation.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        staffProfileId: teacherAde.id,
        campusId: campus2.id,
        isPrimary: false,
      },
    });

    await prisma.staffCampusAllocation.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        staffProfileId: teacherBola.id,
        campusId: campus2.id,
        isPrimary: false,
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year1.id,
        staffProfileId: teacherAde.id,
        subjectId: subjectMath.id,
        classId: classJss1.id,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year1.id,
        staffProfileId: teacherBola.id,
        subjectId: subjectEng.id,
        classId: classJss1.id,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });

    const room101 = await prisma.classroomVenue.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        campusId: campus1.id,
        name: 'Room 101',
        type: VenueType.CLASSROOM,
        capacity: 35,
        status: VenueStatus.AVAILABLE,
      },
    });
    tracked.venueIds.push(room101.id);

    const room102 = await prisma.classroomVenue.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        campusId: campus1.id,
        name: 'Room 102',
        type: VenueType.CLASSROOM,
        capacity: 35,
        status: VenueStatus.AVAILABLE,
      },
    });
    tracked.venueIds.push(room102.id);

    const annexVenue = await prisma.classroomVenue.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        campusId: campus2.id,
        name: 'Annex Lab',
        type: VenueType.LABORATORY,
        capacity: 25,
        status: VenueStatus.AVAILABLE,
      },
    });
    tracked.venueIds.push(annexVenue.id);

    const bellSchedule = await prisma.bellSchedule.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year1.id,
        campusId: campus1.id,
        name: 'Standard Daily Bell',
      },
    });
    tracked.bellScheduleIds.push(bellSchedule.id);

    // Standard Period 1: Mon 08:00 - 08:45 (480 - 525)
    const slotP1 = await prisma.timetablePeriodSlot.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        bellScheduleId: bellSchedule.id,
        name: 'Period 1',
        periodOrder: 1,
        slotType: PeriodSlotType.LESSON,
        dayOfWeek: DayOfWeek.MONDAY,
        startTime: '08:00',
        endTime: '08:45',
        startMinute: 480,
        endMinute: 525,
      },
    });
    tracked.periodSlotIds.push(slotP1.id);

    // Standard Period 2: Mon 08:45 - 09:30 (525 - 570)
    const slotP2 = await prisma.timetablePeriodSlot.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        bellScheduleId: bellSchedule.id,
        name: 'Period 2',
        periodOrder: 2,
        slotType: PeriodSlotType.LESSON,
        dayOfWeek: DayOfWeek.MONDAY,
        startTime: '08:45',
        endTime: '09:30',
        startMinute: 525,
        endMinute: 570,
      },
    });
    tracked.periodSlotIds.push(slotP2.id);

    // Standard Break: Mon 09:30 - 10:00 (570 - 600)
    const slotBreak = await prisma.timetablePeriodSlot.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        bellScheduleId: bellSchedule.id,
        name: 'Morning Break',
        periodOrder: 3,
        slotType: PeriodSlotType.BREAK,
        dayOfWeek: DayOfWeek.MONDAY,
        startTime: '09:30',
        endTime: '10:00',
        startMinute: 570,
        endMinute: 600,
      },
    });
    tracked.periodSlotIds.push(slotBreak.id);

    // Overlapping Slot (diff period slot ID, overlapping clock minutes 500-545)
    const slotOverlapP1 = await prisma.timetablePeriodSlot.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        bellScheduleId: bellSchedule.id,
        name: 'Overlapping Period',
        periodOrder: 10,
        slotType: PeriodSlotType.LESSON,
        dayOfWeek: DayOfWeek.MONDAY,
        startTime: '08:20',
        endTime: '09:05',
        startMinute: 500,
        endMinute: 545,
      },
    });
    tracked.periodSlotIds.push(slotOverlapP1.id);

    const adminUser = await prisma.user.create({
      data: {
        email: `rem-admin-${ts}@schoolos.test`,
        passwordHash: 'hashed_password',
        firstName: 'Remediation',
        lastName: 'Admin',
        platformRole: PlatformRole.SUPER_ADMIN,
        isActive: true,
        isSuspended: false,
      },
    });
    tracked.userIds.push(adminUser.id);

    await prisma.tenantMembership.create({
      data: {
        tenantId: tenant.id,
        userId: adminUser.id,
        status: MembershipStatus.ACTIVE,
      },
    });

    console.log('--- Group 1: Security Bypass Elimination & PG_CONTEXT Enforcement ---');

    let scheduleSec = await prisma.timetableSchedule.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year1.id,
        academicTermId: term1.id,
        campusId: campus1.id,
        bellScheduleId: bellSchedule.id,
        name: 'Security Test Schedule',
      },
    });
    tracked.scheduleIds.push(scheduleSec.id);

    await test('1. Direct SQL UPDATE status to PUBLISHED rejected by PG_CONTEXT trigger', async () => {
      let rejected = false;
      try {
        await prisma.$executeRawUnsafe(`
          UPDATE timetable_schedules
          SET status = 'PUBLISHED', "updatedAt" = NOW()
          WHERE id = '${scheduleSec.id}'
        `);
      } catch (err) {
        rejected = true;
        assert(
          err.message.includes('DIRECT_STATUS_MUTATION_FORBIDDEN'),
          `Expected DIRECT_STATUS_MUTATION_FORBIDDEN error, got: ${err.message}`
        );
      }
      assert.strictEqual(rejected, true, 'Direct SQL update must be rejected');
    });

    await test('2. SET LOCAL session variable bypass attempt rejected by PG_CONTEXT trigger', async () => {
      let rejected = false;
      try {
        await prisma.$executeRawUnsafe(`
          DO $$
          BEGIN
            PERFORM set_config('schoolos.in_timetable_procedure', 'true', true);
            UPDATE timetable_schedules
            SET status = 'PUBLISHED', "updatedAt" = NOW()
            WHERE id = '${scheduleSec.id}';
          END $$;
        `);
      } catch (err) {
        rejected = true;
        assert(
          err.message.includes('DIRECT_STATUS_MUTATION_FORBIDDEN'),
          `Expected DIRECT_STATUS_MUTATION_FORBIDDEN error, got: ${err.message}`
        );
      }
      assert.strictEqual(rejected, true, 'Session variable bypass must be rejected');
    });

    await test('3. Custom function call-stack spoofing attempt rejected by PG_CONTEXT trigger', async () => {
      const spoofFnName = `fn_spoof_bypass_${ts}`;
      await prisma.$executeRawUnsafe(`
        CREATE OR REPLACE FUNCTION public.${spoofFnName}(p_id text)
        RETURNS void LANGUAGE plpgsql AS $$
        BEGIN
          UPDATE public.timetable_schedules
          SET status = 'PUBLISHED', "updatedAt" = NOW()
          WHERE id = p_id;
        END $$;
      `);
      let rejected = false;
      try {
        await prisma.$executeRawUnsafe(`SELECT public.${spoofFnName}('${scheduleSec.id}');`);
      } catch (err) {
        rejected = true;
        assert(
          err.message.includes('DIRECT_STATUS_MUTATION_FORBIDDEN'),
          `Expected DIRECT_STATUS_MUTATION_FORBIDDEN error, got: ${err.message}`
        );
      } finally {
        await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public.${spoofFnName}(text);`);
      }
      assert.strictEqual(rejected, true, 'Custom function caller must be rejected');
    });

    await test('4. Direct update to publishedAt timestamp rejected by PG_CONTEXT trigger', async () => {
      let rejected = false;
      try {
        await prisma.$executeRawUnsafe(`
          UPDATE timetable_schedules
          SET "publishedAt" = NOW(), "updatedAt" = NOW()
          WHERE id = '${scheduleSec.id}'
        `);
      } catch (err) {
        rejected = true;
        assert(
          err.message.includes('DIRECT_STATUS_MUTATION_FORBIDDEN'),
          `Expected DIRECT_STATUS_MUTATION_FORBIDDEN error, got: ${err.message}`
        );
      }
      assert.strictEqual(rejected, true, 'Direct timestamp mutation must be rejected');
    });

    await test('5. Schedule status is verified unmodified in DRAFT after all bypass attempts', async () => {
      const verify = await prisma.timetableSchedule.findUnique({
        where: { id: scheduleSec.id },
      });
      assert.strictEqual(verify.status, TimetableScheduleStatus.DRAFT);
      assert.strictEqual(verify.publishedAt, null);
      assert.strictEqual(verify.archivedAt, null);
    });

    console.log('\n--- Group 2: Teacher Temporal Exclusion & Clock Interval Conflicts ---');

    let scheduleTeacher = await prisma.timetableSchedule.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year1.id,
        academicTermId: term1.id,
        campusId: campus1.id,
        bellScheduleId: bellSchedule.id,
        name: 'Teacher Conflict Schedule',
      },
    });
    tracked.scheduleIds.push(scheduleTeacher.id);

    const entryTeacherP1 = await prisma.timetableAllocationEntry.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        scheduleId: scheduleTeacher.id,
        academicYearId: year1.id,
        academicTermId: term1.id,
        classId: classJss1.id,
        classArmId: armJss1A.id,
        subjectId: subjectMath.id,
        staffProfileId: teacherAde.id,
        venueId: room101.id,
        periodSlotId: slotP1.id,
        dayOfWeek: DayOfWeek.MONDAY,
        startTime: '08:00',
        endTime: '08:45',
        startMinute: 480,
        endMinute: 525,
      },
    });
    tracked.entryIds.push(entryTeacherP1.id);

    await test('6. Same teacher + exact same slot in same schedule rejected by unique index', async () => {
      let rejected = false;
      try {
        await prisma.timetableAllocationEntry.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            scheduleId: scheduleTeacher.id,
            academicYearId: year1.id,
            academicTermId: term1.id,
            classId: classJss1.id,
            classArmId: armJss1B.id,
            subjectId: subjectMath.id,
            staffProfileId: teacherAde.id, // duplicate teacher
            venueId: room102.id,
            periodSlotId: slotP1.id,       // same slot
            dayOfWeek: DayOfWeek.MONDAY,
            startTime: '08:00',
            endTime: '08:45',
            startMinute: 480,
            endMinute: 525,
          },
        });
      } catch (err) {
        rejected = true;
        assert(
          err.message.includes('idx_timetable_teacher_slot_unique') ||
          err.message.includes('Unique constraint failed') ||
          err.message.includes('TEACHER_TIME_OVERLAP'),
          `Expected teacher slot unique conflict, got: ${err.message}`
        );
      }
      assert.strictEqual(rejected, true, 'Duplicate teacher exact slot must be rejected');
    });

    await test('7. Same teacher + different period slot with overlapping clock minutes rejected by trigger', async () => {
      let rejected = false;
      try {
        // slotOverlapP1 is 500-545; overlaps slotP1 (480-525)
        await prisma.timetableAllocationEntry.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            scheduleId: scheduleTeacher.id,
            academicYearId: year1.id,
            academicTermId: term1.id,
            classId: classJss1.id,
            classArmId: armJss1B.id,
            subjectId: subjectMath.id,
            staffProfileId: teacherAde.id, // same teacher
            venueId: room102.id,
            periodSlotId: slotOverlapP1.id, // different slot ID, overlapping minutes
            dayOfWeek: DayOfWeek.MONDAY,
            startTime: '08:20',
            endTime: '09:05',
            startMinute: 500,
            endMinute: 545,
          },
        });
      } catch (err) {
        rejected = true;
        assert(
          err.message.includes('TEACHER_TIME_OVERLAP') ||
          err.message.includes('trg_timetable_teacher_temporal_exclusion'),
          `Expected TEACHER_TIME_OVERLAP, got: ${err.message}`
        );
      }
      assert.strictEqual(rejected, true, 'Teacher interval overlap must be rejected');
    });

    await test('8. Same teacher + non-overlapping period slot (P2: 525-570) successfully permitted', async () => {
      const entryP2 = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: scheduleTeacher.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          classId: classJss1.id,
          classArmId: armJss1A.id,
          subjectId: subjectMath.id,
          staffProfileId: teacherAde.id,
          venueId: room101.id,
          periodSlotId: slotP2.id, // 525-570 does not overlap 480-525
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:45',
          endTime: '09:30',
          startMinute: 525,
          endMinute: 570,
        },
      });
      tracked.entryIds.push(entryP2.id);
      assert.ok(entryP2.id);
    });

    await test('9. Different teacher in same slot successfully permitted', async () => {
      const entryBola = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: scheduleTeacher.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          classId: classJss1.id,
          classArmId: armJss1B.id,
          subjectId: subjectEng.id,
          staffProfileId: teacherBola.id, // different teacher
          venueId: room102.id,
          periodSlotId: slotP1.id,       // same slot P1
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:00',
          endTime: '08:45',
          startMinute: 480,
          endMinute: 525,
        },
      });
      tracked.entryIds.push(entryBola.id);
      assert.ok(entryBola.id);
    });

    console.log('\n--- Group 3: Venue Temporal Exclusion & Clock Interval Conflicts ---');

    await test('10. Same venue + exact same slot in same schedule rejected by unique index', async () => {
      let rejected = false;
      try {
        await prisma.timetableAllocationEntry.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            scheduleId: scheduleTeacher.id,
            academicYearId: year1.id,
            academicTermId: term1.id,
            classId: classJss2.id,
            subjectId: subjectEng.id,
            staffProfileId: null,
            venueId: room101.id,     // duplicate venue room101 at slotP1
            periodSlotId: slotP1.id,
            dayOfWeek: DayOfWeek.MONDAY,
            startTime: '08:00',
            endTime: '08:45',
            startMinute: 480,
            endMinute: 525,
          },
        });
      } catch (err) {
        rejected = true;
        assert(
          err.message.includes('idx_timetable_venue_slot_unique') ||
          err.message.includes('Unique constraint failed') ||
          err.message.includes('VENUE_TIME_OVERLAP'),
          `Expected venue slot unique conflict, got: ${err.message}`
        );
      }
      assert.strictEqual(rejected, true, 'Duplicate venue exact slot must be rejected');
    });

    await test('11. Same venue + different slot with overlapping clock minutes rejected by trigger', async () => {
      let rejected = false;
      try {
        await prisma.timetableAllocationEntry.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            scheduleId: scheduleTeacher.id,
            academicYearId: year1.id,
            academicTermId: term1.id,
            classId: classJss2.id,
            subjectId: subjectEng.id,
            staffProfileId: null,
            venueId: room101.id,           // same venue room101
            periodSlotId: slotOverlapP1.id, // 500-545 overlaps room101's 480-525 slot
            dayOfWeek: DayOfWeek.MONDAY,
            startTime: '08:20',
            endTime: '09:05',
            startMinute: 500,
            endMinute: 545,
          },
        });
      } catch (err) {
        rejected = true;
        assert(
          err.message.includes('VENUE_TIME_OVERLAP') ||
          err.message.includes('trg_timetable_venue_temporal_exclusion'),
          `Expected VENUE_TIME_OVERLAP, got: ${err.message}`
        );
      }
      assert.strictEqual(rejected, true, 'Venue interval overlap must be rejected');
    });

    console.log('\n--- Group 4: Cohort Mutual Exclusion & Multi-Arm Allocations ---');

    let scheduleCohort = await prisma.timetableSchedule.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year1.id,
        academicTermId: term1.id,
        campusId: campus1.id,
        bellScheduleId: bellSchedule.id,
        name: 'Cohort Mutual Exclusion Schedule',
      },
    });
    tracked.scheduleIds.push(scheduleCohort.id);

    // Class-wide lesson for JSS 1 (classArmId is null)
    const classWideEntry = await prisma.timetableAllocationEntry.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        scheduleId: scheduleCohort.id,
        academicYearId: year1.id,
        academicTermId: term1.id,
        classId: classJss1.id,
        classArmId: null, // class-wide
        subjectId: subjectMath.id,
        staffProfileId: teacherAde.id,
        venueId: room101.id,
        periodSlotId: slotP1.id,
        dayOfWeek: DayOfWeek.MONDAY,
        startTime: '08:00',
        endTime: '08:45',
        startMinute: 480,
        endMinute: 525,
      },
    });
    tracked.entryIds.push(classWideEntry.id);

    await test('12. Class-wide lesson exists; arm-specific insert for same class overlapping time rejected', async () => {
      let rejected = false;
      try {
        await prisma.timetableAllocationEntry.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            scheduleId: scheduleCohort.id,
            academicYearId: year1.id,
            academicTermId: term1.id,
            classId: classJss1.id,
            classArmId: armJss1A.id, // arm of JSS 1
            subjectId: subjectEng.id,
            staffProfileId: teacherBola.id,
            venueId: room102.id,
            periodSlotId: slotP1.id, // same time
            dayOfWeek: DayOfWeek.MONDAY,
            startTime: '08:00',
            endTime: '08:45',
            startMinute: 480,
            endMinute: 525,
          },
        });
      } catch (err) {
        rejected = true;
        assert(
          err.message.includes('COHORT_TEMPORAL_COLLISION') ||
          err.message.includes('trg_timetable_cohort_mutual_exclusion'),
          `Expected COHORT_TEMPORAL_COLLISION, got: ${err.message}`
        );
      }
      assert.strictEqual(rejected, true, 'Arm-specific insert must conflict with existing class-wide lesson');
    });

    await test('13. Arm-specific lesson exists; class-wide insert for same class overlapping time rejected', async () => {
      let scheduleCohort2 = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          campusId: campus1.id,
          bellScheduleId: bellSchedule.id,
          name: 'Cohort Mutual Exclusion Schedule 2',
        },
      });
      tracked.scheduleIds.push(scheduleCohort2.id);

      const armEntry = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: scheduleCohort2.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          classId: classJss1.id,
          classArmId: armJss1A.id,
          subjectId: subjectEng.id,
          staffProfileId: teacherBola.id,
          venueId: room102.id,
          periodSlotId: slotP1.id,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:00',
          endTime: '08:45',
          startMinute: 480,
          endMinute: 525,
        },
      });
      tracked.entryIds.push(armEntry.id);

      let rejected = false;
      try {
        await prisma.timetableAllocationEntry.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            scheduleId: scheduleCohort2.id,
            academicYearId: year1.id,
            academicTermId: term1.id,
            classId: classJss1.id,
            classArmId: null, // class-wide
            subjectId: subjectMath.id,
            staffProfileId: teacherAde.id,
            venueId: room101.id,
            periodSlotId: slotP1.id,
            dayOfWeek: DayOfWeek.MONDAY,
            startTime: '08:00',
            endTime: '08:45',
            startMinute: 480,
            endMinute: 525,
          },
        });
      } catch (err) {
        rejected = true;
        assert(
          err.message.includes('COHORT_TEMPORAL_COLLISION') ||
          err.message.includes('trg_timetable_cohort_mutual_exclusion'),
          `Expected COHORT_TEMPORAL_COLLISION, got: ${err.message}`
        );
      }
      assert.strictEqual(rejected, true, 'Class-wide insert must conflict with existing arm lesson');
    });

    await test('14. Two distinct arms of same class at same slot permitted (arm-level parallelism)', async () => {
      let scheduleArms = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          campusId: campus1.id,
          bellScheduleId: bellSchedule.id,
          name: 'Multi-Arm Parallel Schedule',
        },
      });
      tracked.scheduleIds.push(scheduleArms.id);

      const entryArmA = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: scheduleArms.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          classId: classJss1.id,
          classArmId: armJss1A.id,
          subjectId: subjectMath.id,
          staffProfileId: teacherAde.id,
          venueId: room101.id,
          periodSlotId: slotP1.id,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:00',
          endTime: '08:45',
          startMinute: 480,
          endMinute: 525,
        },
      });
      tracked.entryIds.push(entryArmA.id);

      const entryArmB = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: scheduleArms.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          classId: classJss1.id,
          classArmId: armJss1B.id, // distinct arm
          subjectId: subjectEng.id,
          staffProfileId: teacherBola.id,
          venueId: room102.id,
          periodSlotId: slotP1.id,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:00',
          endTime: '08:45',
          startMinute: 480,
          endMinute: 525,
        },
      });
      tracked.entryIds.push(entryArmB.id);

      assert.ok(entryArmA.id);
      assert.ok(entryArmB.id);
    });

    console.log('\n--- Group 5: Cross-Scope Isolation & Consistency Triggers ---');

    await test('15. Entry venue from different campus than schedule campus rejected by consistency trigger', async () => {
      let rejected = false;
      try {
        await prisma.timetableAllocationEntry.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            scheduleId: scheduleCohort.id, // scoped to campus1
            academicYearId: year1.id,
            academicTermId: term1.id,
            classId: classJss2.id,
            subjectId: subjectMath.id,
            venueId: annexVenue.id,        // belongs to campus2!
            periodSlotId: slotP2.id,
            dayOfWeek: DayOfWeek.MONDAY,
            startTime: '08:45',
            endTime: '09:30',
            startMinute: 525,
            endMinute: 570,
          },
        });
      } catch (err) {
        rejected = true;
        assert(
          err.message.includes('VENUE_CAMPUS_MISMATCH') ||
          err.message.includes('check_timetable_entry_venue_campus_consistency'),
          `Expected VENUE_CAMPUS_MISMATCH, got: ${err.message}`
        );
      }
      assert.strictEqual(rejected, true, 'Venue campus mismatch must be rejected');
    });

    await test('16. Schedule referencing academicTerm from different academicYear rejected by composite FK', async () => {
      let rejected = false;
      try {
        // term2InYear2 belongs to year2, but we assign academicYearId: year1.id
        await prisma.timetableSchedule.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            academicYearId: year1.id,
            academicTermId: term2InYear2.id, // belongs to year2!
            campusId: campus1.id,
            bellScheduleId: bellSchedule.id,
            name: 'Scope Mismatch Schedule',
          },
        });
      } catch (err) {
        rejected = true;
        assert(
          err.message.includes('Foreign key') ||
          err.message.includes('foreign key') ||
          err.message.includes('violated') ||
          err.message.includes('timetable_schedules_tenantId_schoolId_academicYearId'),
          `Expected composite FK failure, got: ${err.message}`
        );
      }
      assert.strictEqual(rejected, true, 'Term/Year mismatch on schedule must be rejected by composite FK');
    });

    await test('17. Allocation entry referencing academicTerm from different academicYear rejected by composite FK', async () => {
      let rejected = false;
      try {
        await prisma.timetableAllocationEntry.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            scheduleId: scheduleCohort.id,
            academicYearId: year1.id,
            academicTermId: term2InYear2.id, // term from year2
            classId: classJss1.id,
            subjectId: subjectMath.id,
            periodSlotId: slotP2.id,
            dayOfWeek: DayOfWeek.MONDAY,
            startTime: '08:45',
            endTime: '09:30',
            startMinute: 525,
            endMinute: 570,
          },
        });
      } catch (err) {
        rejected = true;
        assert(
          err.message.includes('Foreign key') ||
          err.message.includes('foreign key') ||
          err.message.includes('violated') ||
          err.message.includes('timetable_entries_tenantId_schoolId_academicYearId'),
          `Expected composite FK failure, got: ${err.message}`
        );
      }
      assert.strictEqual(rejected, true, 'Term/Year mismatch on entry must be rejected by composite FK');
    });

    console.log('\n--- Group 6: Concurrency, Immutability & Rollback Invariants ---');

    await test('18. Concurrent competing allocation inserts: exactly 1 succeeds, 1 rejected', async () => {
      let scheduleConc = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          campusId: campus1.id,
          bellScheduleId: bellSchedule.id,
          name: 'Concurrent Allocation Schedule',
        },
      });
      tracked.scheduleIds.push(scheduleConc.id);

      const op1 = prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: scheduleConc.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          classId: classJss1.id,
          classArmId: armJss1A.id,
          subjectId: subjectMath.id,
          staffProfileId: teacherAde.id,
          venueId: room101.id,
          periodSlotId: slotP1.id,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:00',
          endTime: '08:45',
          startMinute: 480,
          endMinute: 525,
        },
      });

      const op2 = prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: scheduleConc.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          classId: classJss2.id,
          subjectId: subjectMath.id,
          staffProfileId: teacherAde.id, // same teacher!
          venueId: room102.id,
          periodSlotId: slotP1.id,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:00',
          endTime: '08:45',
          startMinute: 480,
          endMinute: 525,
        },
      });

      const results = await Promise.allSettled([op1, op2]);
      const fulfilled = results.filter(r => r.status === 'fulfilled');
      const rejected = results.filter(r => r.status === 'rejected');

      assert.strictEqual(fulfilled.length, 1, 'Exactly one concurrent insertion must succeed');
      assert.strictEqual(rejected.length, 1, 'Exactly one concurrent insertion must be rejected');
      tracked.entryIds.push(fulfilled[0].value.id);
    });

    await test('19. Stored procedure publication succeeds and enforces post-publication immutability', async () => {
      let pubSchedule = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          campusId: campus1.id,
          bellScheduleId: bellSchedule.id,
          name: 'Publish and Immutability Schedule',
        },
      });
      tracked.scheduleIds.push(pubSchedule.id);

      const pubEntry = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: pubSchedule.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          classId: classJss1.id,
          classArmId: armJss1A.id,
          subjectId: subjectMath.id,
          staffProfileId: teacherAde.id,
          venueId: room101.id,
          periodSlotId: slotP1.id,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:00',
          endTime: '08:45',
          startMinute: 480,
          endMinute: 525,
        },
      });
      tracked.entryIds.push(pubEntry.id);

      // Call sp_publish_timetable_schedule
      await prisma.$executeRawUnsafe(`
        CALL public.sp_publish_timetable_schedule(
          '${tenant.id}',
          '${school.id}',
          '${term1.id}',
          '${pubSchedule.id}',
          '${adminUser.id}',
          NULL
        );
      `);

      const publishedCheck = await prisma.timetableSchedule.findUnique({
        where: { id: pubSchedule.id },
      });
      assert.strictEqual(publishedCheck.status, TimetableScheduleStatus.PUBLISHED);
      assert.ok(publishedCheck.publishedAt !== null);

      // Verify Entry Insert Immutability
      let insertRejected = false;
      try {
        await prisma.timetableAllocationEntry.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            scheduleId: pubSchedule.id,
            academicYearId: year1.id,
            academicTermId: term1.id,
            classId: classJss1.id,
            classArmId: armJss1B.id,
            subjectId: subjectEng.id,
            staffProfileId: teacherBola.id,
            venueId: room102.id,
            periodSlotId: slotP2.id,
            dayOfWeek: DayOfWeek.MONDAY,
            startTime: '08:45',
            endTime: '09:30',
            startMinute: 525,
            endMinute: 570,
          },
        });
      } catch (err) {
        insertRejected = true;
        assert(err.message.includes('IMMUTABLE_ENTRY'), `Expected IMMUTABLE_ENTRY error, got: ${err.message}`);
      }
      assert.strictEqual(insertRejected, true, 'Insert on PUBLISHED schedule must be rejected');

      // Verify Entry Update Immutability
      let updateRejected = false;
      try {
        await prisma.timetableAllocationEntry.update({
          where: { id: pubEntry.id },
          data: { startTime: '08:05' },
        });
      } catch (err) {
        updateRejected = true;
        assert(err.message.includes('IMMUTABLE_ENTRY'), `Expected IMMUTABLE_ENTRY error, got: ${err.message}`);
      }
      assert.strictEqual(updateRejected, true, 'Update on PUBLISHED entry must be rejected');

      // Verify Entry Delete Immutability
      let deleteRejected = false;
      try {
        await prisma.timetableAllocationEntry.delete({
          where: { id: pubEntry.id },
        });
      } catch (err) {
        deleteRejected = true;
        assert(err.message.includes('IMMUTABLE_ENTRY'), `Expected IMMUTABLE_ENTRY error, got: ${err.message}`);
      }
      assert.strictEqual(deleteRejected, true, 'Delete on PUBLISHED entry must be rejected');
    });

    await test('20. Atomic predecessor revision replacement & archival', async () => {
      // Find the current PUBLISHED schedule for campus1
      const activePub = await prisma.timetableSchedule.findFirst({
        where: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicTermId: term1.id,
          campusId: campus1.id,
          status: TimetableScheduleStatus.PUBLISHED,
        },
      });
      assert.ok(activePub, 'Must have active published predecessor');

      // Create new candidate draft schedule
      let candidateSched = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          campusId: campus1.id,
          bellScheduleId: bellSchedule.id,
          name: 'Revision Replacement Schedule',
        },
      });
      tracked.scheduleIds.push(candidateSched.id);

      const candEntry = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: candidateSched.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          classId: classJss1.id,
          classArmId: armJss1A.id,
          subjectId: subjectMath.id,
          staffProfileId: teacherAde.id,
          venueId: room101.id,
          periodSlotId: slotP1.id,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:00',
          endTime: '08:45',
          startMinute: 480,
          endMinute: 525,
        },
      });
      tracked.entryIds.push(candEntry.id);

      // Publish candidate schedule; it must atomically archive predecessor
      await prisma.$executeRawUnsafe(`
        CALL public.sp_publish_timetable_schedule(
          '${tenant.id}',
          '${school.id}',
          '${term1.id}',
          '${candidateSched.id}',
          '${adminUser.id}',
          '${activePub.id}'
        );
      `);

      const predecessorAfter = await prisma.timetableSchedule.findUnique({
        where: { id: activePub.id },
      });
      assert.strictEqual(predecessorAfter.status, TimetableScheduleStatus.ARCHIVED);
      assert.ok(predecessorAfter.archivedAt !== null);

      const candidateAfter = await prisma.timetableSchedule.findUnique({
        where: { id: candidateSched.id },
      });
      assert.strictEqual(candidateAfter.status, TimetableScheduleStatus.PUBLISHED);
      assert.ok(candidateAfter.publishedAt !== null);
    });

    await test('21. Direct mutation or reactivation of ARCHIVED schedule rejected', async () => {
      const archivedSched = await prisma.timetableSchedule.findFirst({
        where: {
          tenantId: tenant.id,
          schoolId: school.id,
          status: TimetableScheduleStatus.ARCHIVED,
        },
      });
      assert.ok(archivedSched, 'Must have an archived schedule');

      let rejected = false;
      try {
        await prisma.$executeRawUnsafe(`
          UPDATE timetable_schedules
          SET status = 'DRAFT', "updatedAt" = NOW()
          WHERE id = '${archivedSched.id}'
        `);
      } catch (err) {
        rejected = true;
        assert(
          err.message.includes('DIRECT_STATUS_MUTATION_FORBIDDEN') ||
          err.message.includes('ILLEGAL_STATUS_TRANSITION'),
          `Expected transition error, got: ${err.message}`
        );
      }
      assert.strictEqual(rejected, true, 'Reactivating ARCHIVED schedule to DRAFT must be rejected');
    });

    await test('22. Pre-flight rollback guarantee: invalid break slot allocation rolls back publication', async () => {
      let rollbackSched = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          campusId: campus2.id, // campus2 has no published schedule yet
          bellScheduleId: bellSchedule.id,
          name: 'Rollback Break Slot Schedule',
        },
      });
      tracked.scheduleIds.push(rollbackSched.id);

      // Add lesson in a BREAK slot (slotBreak: 09:30-10:00 BREAK)
      const breakEntry = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: rollbackSched.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          classId: classJss1.id,
          classArmId: armJss1A.id,
          subjectId: subjectMath.id,
          staffProfileId: teacherAde.id,
          venueId: annexVenue.id,
          periodSlotId: slotBreak.id, // non-instructional break slot!
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '09:30',
          endTime: '10:00',
          startMinute: 570,
          endMinute: 600,
        },
      });
      tracked.entryIds.push(breakEntry.id);

      let pubRejected = false;
      try {
        await prisma.$executeRawUnsafe(`
          CALL public.sp_publish_timetable_schedule(
            '${tenant.id}',
            '${school.id}',
            '${term1.id}',
            '${rollbackSched.id}',
            '${adminUser.id}',
            NULL
          );
        `);
      } catch (err) {
        pubRejected = true;
        assert(
          err.message.includes('INSTRUCTIONAL_SLOT_VIOLATION'),
          `Expected INSTRUCTIONAL_SLOT_VIOLATION, got: ${err.message}`
        );
      }
      assert.strictEqual(pubRejected, true, 'Publication must be rejected for lesson in BREAK slot');

      // Verify that candidate schedule is still DRAFT (rollback occurred)
      const verifiedRollback = await prisma.timetableSchedule.findUnique({
        where: { id: rollbackSched.id },
      });
      assert.strictEqual(verifiedRollback.status, TimetableScheduleStatus.DRAFT);
      assert.strictEqual(verifiedRollback.publishedAt, null);
    });

    await test('23. Competing concurrent publications for same scope serialize; exactly 1 succeeds', async () => {
      // Create two candidate schedules for campus2
      let compSched1 = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          campusId: campus2.id,
          bellScheduleId: bellSchedule.id,
          name: 'Concurrent Competing 1',
        },
      });
      tracked.scheduleIds.push(compSched1.id);

      const compEntry1 = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: compSched1.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          classId: classJss1.id,
          classArmId: armJss1A.id,
          subjectId: subjectMath.id,
          staffProfileId: teacherAde.id,
          venueId: annexVenue.id,
          periodSlotId: slotP1.id,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:00',
          endTime: '08:45',
          startMinute: 480,
          endMinute: 525,
        },
      });
      tracked.entryIds.push(compEntry1.id);

      let compSched2 = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          campusId: campus2.id,
          bellScheduleId: bellSchedule.id,
          name: 'Concurrent Competing 2',
        },
      });
      tracked.scheduleIds.push(compSched2.id);

      const compEntry2 = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: compSched2.id,
          academicYearId: year1.id,
          academicTermId: term1.id,
          classId: classJss1.id,
          classArmId: armJss1B.id,
          subjectId: subjectEng.id,
          staffProfileId: teacherBola.id,
          venueId: annexVenue.id,
          periodSlotId: slotP2.id,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:45',
          endTime: '09:30',
          startMinute: 525,
          endMinute: 570,
        },
      });
      tracked.entryIds.push(compEntry2.id);

      const pub1 = prisma.$executeRawUnsafe(`
        CALL public.sp_publish_timetable_schedule(
          '${tenant.id}',
          '${school.id}',
          '${term1.id}',
          '${compSched1.id}',
          '${adminUser.id}',
          NULL
        );
      `);

      const pub2 = prisma.$executeRawUnsafe(`
        CALL public.sp_publish_timetable_schedule(
          '${tenant.id}',
          '${school.id}',
          '${term1.id}',
          '${compSched2.id}',
          '${adminUser.id}',
          NULL
        );
      `);

      const pubResults = await Promise.allSettled([pub1, pub2]);
      const fulfilled = pubResults.filter(r => r.status === 'fulfilled');
      const rejected = pubResults.filter(r => r.status === 'rejected');

      assert.strictEqual(fulfilled.length, 1, `Exactly 1 concurrent publication must succeed, but ${fulfilled.length} succeeded`);
      assert.strictEqual(rejected.length, 1, `Exactly 1 concurrent publication must be rejected, but ${rejected.length} failed`);

      // Verify that in DB for campus2, exactly one published schedule exists
      const campus2Pubs = await prisma.timetableSchedule.findMany({
        where: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicTermId: term1.id,
          campusId: campus2.id,
          status: TimetableScheduleStatus.PUBLISHED,
        },
      });
      assert.strictEqual(campus2Pubs.length, 1, 'Exactly one published schedule must exist for campus 2');
    });

    console.log('\n===============================================================');
    console.log(`ALL ${passed}/${total} TIMETABLE REMEDIATION INTEGRITY TESTS PASSED!`);
    console.log('===============================================================\n');

  } finally {
    console.log('Cleaning up timetable remediation test fixtures...');
    // Allow cleanup of any immutable published/archived schedules
    try {
      await prisma.$executeRawUnsafe(`
        UPDATE timetable_schedules
        SET status = 'DRAFT'
        WHERE "tenantId" IN (${tracked.tenantIds.map(id => `'${id}'`).join(',') || "''"});
      `);
    } catch (_) {}

    if (tracked.entryIds.length) {
      await prisma.timetableAllocationEntry.deleteMany({
        where: { id: { in: tracked.entryIds } },
      }).catch(() => {});
    }
    if (tracked.scheduleIds.length) {
      await prisma.timetableSchedule.deleteMany({
        where: { id: { in: tracked.scheduleIds } },
      }).catch(() => {});
    }
    if (tracked.periodSlotIds.length) {
      await prisma.timetablePeriodSlot.deleteMany({
        where: { id: { in: tracked.periodSlotIds } },
      }).catch(() => {});
    }
    if (tracked.bellScheduleIds.length) {
      await prisma.bellSchedule.deleteMany({
        where: { id: { in: tracked.bellScheduleIds } },
      }).catch(() => {});
    }
    if (tracked.venueIds.length) {
      await prisma.classroomVenue.deleteMany({
        where: { id: { in: tracked.venueIds } },
      }).catch(() => {});
    }
    if (tracked.staffProfileIds.length) {
      await prisma.teacherSubjectAssignment.deleteMany({
        where: { staffProfileId: { in: tracked.staffProfileIds } },
      }).catch(() => {});
      await prisma.staffCampusAllocation.deleteMany({
        where: { staffProfileId: { in: tracked.staffProfileIds } },
      }).catch(() => {});
      await prisma.staffProfile.deleteMany({
        where: { id: { in: tracked.staffProfileIds } },
      }).catch(() => {});
    }
    if (tracked.subjectIds.length) {
      await prisma.subject.deleteMany({
        where: { id: { in: tracked.subjectIds } },
      }).catch(() => {});
    }
    if (tracked.classArmIds.length) {
      await prisma.classArm.deleteMany({
        where: { id: { in: tracked.classArmIds } },
      }).catch(() => {});
    }
    if (tracked.classIds.length) {
      await prisma.class.deleteMany({
        where: { id: { in: tracked.classIds } },
      }).catch(() => {});
    }
    if (tracked.academicTermIds.length) {
      await prisma.academicTerm.deleteMany({
        where: { id: { in: tracked.academicTermIds } },
      }).catch(() => {});
    }
    if (tracked.academicYearIds.length) {
      await prisma.academicYear.deleteMany({
        where: { id: { in: tracked.academicYearIds } },
      }).catch(() => {});
    }
    if (tracked.campusIds.length) {
      await prisma.campus.deleteMany({
        where: { id: { in: tracked.campusIds } },
      }).catch(() => {});
    }
    if (tracked.userIds.length) {
      await prisma.tenantMembership.deleteMany({
        where: { userId: { in: tracked.userIds } },
      }).catch(() => {});
      await prisma.user.deleteMany({
        where: { id: { in: tracked.userIds } },
      }).catch(() => {});
    }
    if (tracked.schoolIds.length) {
      await prisma.school.deleteMany({
        where: { id: { in: tracked.schoolIds } },
      }).catch(() => {});
    }
    if (tracked.tenantIds.length) {
      await prisma.tenant.deleteMany({
        where: { id: { in: tracked.tenantIds } },
      }).catch(() => {});
    }
    console.log('Teardown complete.');
  }
}

runRemediationTests()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error('Test execution failed:', e);
    await prisma.$disconnect();
    process.exit(1);
  });
