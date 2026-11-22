/**
 * SchoolOS Timetable Scheduling & Allocation Grid Storage Engine Integrity Test Suite (Step 5D.4 / Stage 1)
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

async function runTimetableIntegrityTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting SchoolOS Timetable Integrity Tests on verified target: ${targetDb}...\n`);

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
    // Setup Core Fixtures
    // -------------------------------------------------------------
    const ts = Date.now();
    const tenant = await prisma.tenant.create({
      data: {
        name: `Timetable Tenant ${ts}`,
        slug: `tt-tenant-${ts}`,
        status: TenantStatus.ACTIVE,
      },
    });
    tracked.tenantIds.push(tenant.id);

    const school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: 'Timetable Main School',
        code: `TT-SCH-${ts}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.schoolIds.push(school.id);

    const campus1 = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Campus Alpha',
        code: `CMP-A-${ts}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.campusIds.push(campus1.id);

    const campus2 = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Campus Beta',
        code: `CMP-B-${ts}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.campusIds.push(campus2.id);

    const year = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `2026/2027 TT Session ${ts}`,
        code: `AY-TT-${ts}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.academicYearIds.push(year.id);

    const term1 = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year.id,
        name: 'Term 1',
        code: `T1-${ts}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.academicTermIds.push(term1.id);

    const class10 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Grade 10',
        code: `G10-${ts}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(class10.id);

    const arm10A = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: class10.id,
        campusId: campus1.id,
        name: '10-Alpha',
        code: `10A-${ts}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(arm10A.id);

    const arm10B = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: class10.id,
        campusId: campus1.id,
        name: '10-Beta',
        code: `10B-${ts}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(arm10B.id);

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

    const teacherAde = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        primaryCampusId: campus1.id,
        staffNumber: `STF-TT-${ts}-001`,
        firstName: 'Ade',
        lastName: 'Ojo',
        gender: 'MALE',
        dateOfBirth: new Date('1990-01-01'),
        joiningDate: new Date('2026-01-01'),
        status: StaffStatus.ACTIVE,
      },
    });
    tracked.staffProfileIds.push(teacherAde.id);

    // Station teacher at Campus 1
    await prisma.staffCampusAllocation.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        staffProfileId: teacherAde.id,
        campusId: campus1.id,
        isPrimary: true,
      },
    });

    // Assign teacher to Math for Grade 10
    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year.id,
        staffProfileId: teacherAde.id,
        subjectId: subjectMath.id,
        classId: class10.id,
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
        capacity: 30,
        status: VenueStatus.AVAILABLE,
      },
    });
    tracked.venueIds.push(room101.id);

    const bellTemplate = await prisma.bellSchedule.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year.id,
        campusId: campus1.id,
        name: 'Standard Daily Bell',
      },
    });
    tracked.bellScheduleIds.push(bellTemplate.id);

    const slotP1 = await prisma.timetablePeriodSlot.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        bellScheduleId: bellTemplate.id,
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

    const slotP2 = await prisma.timetablePeriodSlot.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        bellScheduleId: bellTemplate.id,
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

    const slotBreak = await prisma.timetablePeriodSlot.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        bellScheduleId: bellTemplate.id,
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

    // Setup an admin user for procedure testing
    const adminUser = await prisma.user.create({
      data: {
        email: `tt-admin-${ts}@schoolos.test`,
        passwordHash: 'hashed_password',
        firstName: 'Timetable',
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

    console.log('--- Test Group 1: Storage Engine Trigger Invariants ---');

    await test('trg_enforce_schedule_initial_draft: Forces status to DRAFT and timestamps to null on insert', async () => {
      const sched = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          campusId: campus1.id,
          bellScheduleId: bellTemplate.id,
          name: 'Draft Schedule 1',
        },
      });
      tracked.scheduleIds.push(sched.id);

      assert.strictEqual(sched.status, 'DRAFT', 'Status must default to DRAFT');
      assert.strictEqual(sched.publishedAt, null, 'publishedAt must be null on creation');
      assert.strictEqual(sched.publishedBy, null, 'publishedBy must be null on creation');
      assert.strictEqual(sched.archivedAt, null, 'archivedAt must be null on creation');
    });

    await test('trg_enforce_schedule_initial_draft: Rejects inserting schedule directly as PUBLISHED', async () => {
      let rejected = false;
      try {
        await prisma.$executeRawUnsafe(`
          INSERT INTO timetable_schedules ("id", "tenantId", "schoolId", "academicYearId", "academicTermId", "campusId", "bellScheduleId", "name", "status", "updatedAt")
          VALUES ('${ts}-bad-sched', '${tenant.id}', '${school.id}', '${year.id}', '${term1.id}', '${campus1.id}', '${bellTemplate.id}', 'Bad Schedule', 'PUBLISHED', NOW());
        `);
      } catch (err) {
        rejected = true;
        assert.ok(err.message.includes('INVALID_INITIAL_STATUS'), 'Must throw INVALID_INITIAL_STATUS');
      }
      assert.ok(rejected, 'Must reject initial PUBLISHED insert at database level');
    });

    await test('trg_enforce_schedule_status_lifecycle: Rejects direct status mutation outside procedure', async () => {
      const draftSched = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          campusId: campus1.id,
          bellScheduleId: bellTemplate.id,
          name: 'Direct Mutation Target',
        },
      });
      tracked.scheduleIds.push(draftSched.id);

      let rejected = false;
      try {
        await prisma.$executeRawUnsafe(`
          UPDATE timetable_schedules SET status = 'PUBLISHED' WHERE id = '${draftSched.id}';
        `);
      } catch (err) {
        rejected = true;
        assert.ok(err.message.includes('DIRECT_STATUS_MUTATION_FORBIDDEN'), `Expected DIRECT_STATUS_MUTATION_FORBIDDEN but got: ${err.message}`);
      }
      assert.ok(rejected, 'Must reject direct status mutation without sp_publish context');
    });

    console.log('\n--- Test Group 2: Exact-Slot Unique Indexes & Draft Isolation ---');

    let draftA, draftB;
    await test('Exact-slot unique index: allows identical slots in separate drafts (Draft Isolation)', async () => {
      draftA = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          campusId: campus1.id,
          bellScheduleId: bellTemplate.id,
          name: 'Draft Plan A',
        },
      });
      tracked.scheduleIds.push(draftA.id);

      draftB = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          campusId: campus1.id,
          bellScheduleId: bellTemplate.id,
          name: 'Draft Plan B',
        },
      });
      tracked.scheduleIds.push(draftB.id);

      // Create identical lesson in Draft A
      const entryA = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: draftA.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          classId: class10.id,
          classArmId: arm10A.id,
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
      tracked.entryIds.push(entryA.id);

      // Create identical lesson in Draft B (same arm, slot, day) - must succeed due to scheduleId isolation!
      const entryB = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: draftB.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          classId: class10.id,
          classArmId: arm10A.id,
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
      tracked.entryIds.push(entryB.id);

      assert.ok(entryA.id && entryB.id, 'Both draft entries created with zero conflict');
    });

    await test('idx_timetable_arm_slot_unique: Rejects duplicate exact-slot within same draft', async () => {
      let rejected = false;
      try {
        await prisma.timetableAllocationEntry.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            scheduleId: draftA.id, // Same schedule as entryA
            academicYearId: year.id,
            academicTermId: term1.id,
            classId: class10.id,
            classArmId: arm10A.id, // Same arm
            subjectId: subjectMath.id,
            periodSlotId: slotP1.id, // Same slot
            dayOfWeek: DayOfWeek.MONDAY,
            startTime: '08:00',
            endTime: '08:45',
            startMinute: 480,
            endMinute: 525,
          },
        });
      } catch (err) {
        rejected = true;
        assert.ok(err.message.includes('Unique constraint failed') || err.message.includes('idx_timetable_arm_slot_unique') || err.code === 'P2002');
      }
      assert.ok(rejected, 'Must reject duplicate exact-slot allocation within same draft');
    });

    console.log('\n--- Test Group 3: Cohort Mutual Exclusion Trigger ---');

    await test('trg_timetable_cohort_mutual_exclusion: Rejects overlapping class-wide and arm lessons', async () => {
      let rejected = false;
      try {
        // Class-wide lesson for Grade 10 (classArmId = null) overlapping with arm10A lesson in Draft A
        await prisma.timetableAllocationEntry.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            scheduleId: draftA.id,
            academicYearId: year.id,
            academicTermId: term1.id,
            classId: class10.id,
            classArmId: null, // Class-wide!
            subjectId: subjectMath.id,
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
        assert.ok(err.message.includes('COHORT_TEMPORAL_COLLISION'), 'Must throw COHORT_TEMPORAL_COLLISION');
      }
      assert.ok(rejected, 'Cohort mutual exclusion trigger must prevent concurrent class-wide and arm lesson');
    });

    console.log('\n--- Test Group 4: Stored Procedure Publication & Atomic Revision Replacement ---');

    let publishedSchedId;
    await test('sp_publish_timetable_schedule: Initial publication under STATE 0 succeeds', async () => {
      // Publish Draft A as initial schedule (STATE 0)
      await prisma.$executeRawUnsafe(`
        CALL public.sp_publish_timetable_schedule(
          '${tenant.id}',
          '${school.id}',
          '${term1.id}',
          '${draftA.id}',
          '${adminUser.id}',
          NULL
        );
      `);

      const pubA = await prisma.timetableSchedule.findUnique({
        where: { id: draftA.id },
      });
      assert.strictEqual(pubA.status, 'PUBLISHED', 'Schedule A must transition to PUBLISHED');
      assert.ok(pubA.publishedAt !== null, 'publishedAt must be set');
      assert.strictEqual(pubA.publishedBy, adminUser.id, 'publishedBy must match caller');
      publishedSchedId = pubA.id;
    });

    await test('Dual Partial Unique Index: Rejects second concurrent published schedule for same campus', async () => {
      let rejected = false;
      try {
        // Attempting to publish Draft B as another initial publication without superseding Draft A
        await prisma.$executeRawUnsafe(`
          CALL public.sp_publish_timetable_schedule(
            '${tenant.id}',
            '${school.id}',
            '${term1.id}',
            '${draftB.id}',
            '${adminUser.id}',
            NULL
          );
        `);
      } catch (err) {
        rejected = true;
        assert.ok(err.message.includes('PREDECESSOR_STATE_CHANGED') || err.message.includes('idx_single_published_campus_specific_schedule'));
      }
      assert.ok(rejected, 'Must reject second published schedule without expected predecessor specification');
    });

    await test('sp_publish_timetable_schedule: Atomic revision replacement archives predecessor', async () => {
      // Revision replacement: Publish Draft B specifying Draft A as predecessor
      await prisma.$executeRawUnsafe(`
        CALL public.sp_publish_timetable_schedule(
          '${tenant.id}',
          '${school.id}',
          '${term1.id}',
          '${draftB.id}',
          '${adminUser.id}',
          '${draftA.id}'
        );
      `);

      const prevA = await prisma.timetableSchedule.findUnique({
        where: { id: draftA.id },
      });
      assert.strictEqual(prevA.status, 'ARCHIVED', 'Predecessor Draft A must be ARCHIVED');
      assert.ok(prevA.archivedAt !== null, 'archivedAt must be set on predecessor');

      const pubB = await prisma.timetableSchedule.findUnique({
        where: { id: draftB.id },
      });
      assert.strictEqual(pubB.status, 'PUBLISHED', 'Candidate Draft B must transition to PUBLISHED');
    });

    console.log('\n--- Test Group 5: Immutability Enforcements ---');

    await test('trg_prevent_published_schedule_delete: Rejects deleting PUBLISHED schedule', async () => {
      const deleteClient = maintPrisma || prisma;
      let rejected = false;
      try {
        await deleteClient.timetableSchedule.delete({
          where: { id: draftB.id },
        });
      } catch (err) {
        rejected = true;
        assert.ok(err.message.includes('IMMUTABLE_SCHEDULE') || err.message.includes('permission denied'));
      }
      assert.ok(rejected, 'Published schedule deletion must be rejected');
    });

    await test('trg_prevent_published_schedule_delete: Rejects deleting ARCHIVED schedule', async () => {
      const deleteClient = maintPrisma || prisma;
      let rejected = false;
      try {
        await deleteClient.timetableSchedule.delete({
          where: { id: draftA.id },
        });
      } catch (err) {
        rejected = true;
        assert.ok(err.message.includes('IMMUTABLE_SCHEDULE') || err.message.includes('permission denied'));
      }
      assert.ok(rejected, 'Archived schedule deletion must be rejected');
    });

    await test('trg_prevent_published_entry_mutation: Rejects mutating entries on PUBLISHED schedule', async () => {
      let rejected = false;
      try {
        // Attempt to insert a new entry into draftB (which is PUBLISHED)
        await prisma.timetableAllocationEntry.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            scheduleId: draftB.id,
            academicYearId: year.id,
            academicTermId: term1.id,
            classId: class10.id,
            classArmId: arm10B.id,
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
        assert.ok(err.message.includes('IMMUTABLE_ENTRY'));
      }
      assert.ok(rejected, 'Must reject mutating entries on published schedule');
    });

    console.log('\n--- Test Group 6: Stored Procedure In-Flight Pre-Flight Audits ---');

    await test('Audit 2 (Break slot): Publication rejects schedule containing lessons in non-teaching slots', async () => {
      const draftWithBreak = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          campusId: campus2.id, // Campus 2 has no published schedules
          bellScheduleId: bellTemplate.id,
          name: 'Draft with Break Slot Lesson',
        },
      });
      tracked.scheduleIds.push(draftWithBreak.id);

      const breakEntry = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: draftWithBreak.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          classId: class10.id,
          classArmId: null,
          subjectId: subjectMath.id,
          periodSlotId: slotBreak.id, // slotBreak is 'BREAK'
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '09:30',
          endTime: '10:00',
          startMinute: 570,
          endMinute: 600,
        },
      });
      tracked.entryIds.push(breakEntry.id);

      let rejected = false;
      try {
        await prisma.$executeRawUnsafe(`
          CALL public.sp_publish_timetable_schedule(
            '${tenant.id}',
            '${school.id}',
            '${term1.id}',
            '${draftWithBreak.id}',
            '${adminUser.id}',
            NULL
          );
        `);
      } catch (err) {
        rejected = true;
        assert.ok(err.message.includes('INSTRUCTIONAL_SLOT_VIOLATION'), 'Must throw INSTRUCTIONAL_SLOT_VIOLATION');
      }
      assert.ok(rejected, 'Must reject publishing lesson during break slot');

      // Verify rollback: draft remains DRAFT
      const stillDraft = await prisma.timetableSchedule.findUnique({
        where: { id: draftWithBreak.id },
      });
      assert.strictEqual(stillDraft.status, 'DRAFT', 'Draft must remain DRAFT after rollback');
    });

    console.log('\n--- Test Group 7: Standalone Archival Procedure ---');

    await test('sp_archive_timetable_schedule: Archives active published schedule', async () => {
      // draftB is currently PUBLISHED
      await prisma.$executeRawUnsafe(`
        CALL public.sp_archive_timetable_schedule(
          '${tenant.id}',
          '${school.id}',
          '${draftB.id}',
          '${adminUser.id}'
        );
      `);

      const archived = await prisma.timetableSchedule.findUnique({
        where: { id: draftB.id },
      });
      assert.strictEqual(archived.status, 'ARCHIVED', 'Schedule must transition to ARCHIVED');
      assert.ok(archived.archivedAt !== null, 'archivedAt timestamp must be set');
    });

    console.log('\n--- Test Group 8: Composite Foreign Key Isolation ---');

    await test('Composite Foreign Key: Rejects cross-tenant schedule reference', async () => {
      const foreignTenant = await prisma.tenant.create({
        data: {
          name: `Foreign Tenant ${ts}`,
          slug: `foreign-tt-${ts}`,
          status: TenantStatus.ACTIVE,
        },
      });
      tracked.tenantIds.push(foreignTenant.id);

      let rejected = false;
      try {
        // Attempt to insert schedule with Foreign Tenant ID referencing original School ID
        await prisma.timetableSchedule.create({
          data: {
            tenantId: foreignTenant.id,
            schoolId: school.id, // Mismatched!
            academicYearId: year.id,
            academicTermId: term1.id,
            bellScheduleId: bellTemplate.id,
            name: 'Cross-Tenant Schedule',
          },
        });
      } catch (err) {
        rejected = true;
        assert.ok(err.message.includes('Foreign key constraint') || err.message.includes('23503') || err.code === 'P2003');
      }
      assert.ok(rejected, 'Composite FK must reject cross-tenant schedule insertion');
    });

    console.log('\n--- Test Group 9: Concurrency, Race Condition & Transactional Rollback Safeguards ---');

    await test('Concurrency 1: Competing concurrent publications for same scope serialize; exactly 1 published schedule survives', async () => {
      // Campus 2 has no active published schedule.
      // Create two competing candidate drafts for Campus 2 with valid entries
      const compDraft1 = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          campusId: campus2.id,
          bellScheduleId: bellTemplate.id,
          name: 'Concurrent Candidate 1',
        },
      });
      tracked.scheduleIds.push(compDraft1.id);

      const compDraft2 = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          campusId: campus2.id,
          bellScheduleId: bellTemplate.id,
          name: 'Concurrent Candidate 2',
        },
      });
      tracked.scheduleIds.push(compDraft2.id);

      // Station teacher Ade at Campus 2 as well so both schedules pass audit
      await prisma.staffCampusAllocation.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          staffProfileId: teacherAde.id,
          campusId: campus2.id,
          isPrimary: false,
        },
      });

      const room201 = await prisma.classroomVenue.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          campusId: campus2.id,
          name: 'Room 201',
          type: VenueType.CLASSROOM,
          capacity: 35,
          status: VenueStatus.AVAILABLE,
        },
      });
      tracked.venueIds.push(room201.id);

      const e1 = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: compDraft1.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          classId: class10.id,
          classArmId: null,
          subjectId: subjectMath.id,
          staffProfileId: teacherAde.id,
          venueId: room201.id,
          periodSlotId: slotP1.id,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:00',
          endTime: '08:45',
          startMinute: 480,
          endMinute: 525,
        },
      });
      tracked.entryIds.push(e1.id);

      const e2 = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: compDraft2.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          classId: class10.id,
          classArmId: null,
          subjectId: subjectMath.id,
          staffProfileId: teacherAde.id,
          venueId: room201.id,
          periodSlotId: slotP2.id, // Period 2 to avoid teacher clash across entries if serialized
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:45',
          endTime: '09:30',
          startMinute: 525,
          endMinute: 570,
        },
      });
      tracked.entryIds.push(e2.id);

      // Launch both publications genuinely concurrently
      const pubPromise1 = prisma.$executeRawUnsafe(`
        CALL public.sp_publish_timetable_schedule(
          '${tenant.id}',
          '${school.id}',
          '${term1.id}',
          '${compDraft1.id}',
          '${adminUser.id}',
          NULL
        );
      `);

      const pubPromise2 = prisma.$executeRawUnsafe(`
        CALL public.sp_publish_timetable_schedule(
          '${tenant.id}',
          '${school.id}',
          '${term1.id}',
          '${compDraft2.id}',
          '${adminUser.id}',
          NULL
        );
      `);

      const results = await Promise.allSettled([pubPromise1, pubPromise2]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      assert.strictEqual(fulfilled.length, 1, `Exactly one concurrent publication must succeed, but ${fulfilled.length} succeeded`);
      assert.strictEqual(rejected.length, 1, `Exactly one concurrent publication must be rejected, but ${rejected.length} failed`);

      // Verify that database catalog contains exactly 1 published schedule for Campus 2
      const publishedCount = await prisma.timetableSchedule.count({
        where: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicTermId: term1.id,
          campusId: campus2.id,
          status: 'PUBLISHED',
        },
      });
      assert.strictEqual(publishedCount, 1, 'Exactly 1 published schedule must exist for Campus 2 in database catalog');
    });

    await test('Concurrency 2: Competing concurrent conflicting allocations; exactly 1 succeeds and 1 rejected', async () => {
      const concSched = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          campusId: campus1.id,
          bellScheduleId: bellTemplate.id,
          name: 'Concurrent Allocation Target',
        },
      });
      tracked.scheduleIds.push(concSched.id);

      // Two simultaneous inserts for the exact same slot and venue in the same draft
      const insertA = prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: concSched.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          classId: class10.id,
          classArmId: arm10A.id,
          subjectId: subjectMath.id,
          venueId: room101.id,
          periodSlotId: slotP2.id,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:45',
          endTime: '09:30',
          startMinute: 525,
          endMinute: 570,
        },
      });

      const insertB = prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: concSched.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          classId: class10.id,
          classArmId: arm10B.id, // Different arm, but SAME venue and SAME slot!
          subjectId: subjectMath.id,
          venueId: room101.id,
          periodSlotId: slotP2.id,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '08:45',
          endTime: '09:30',
          startMinute: 525,
          endMinute: 570,
        },
      });

      const allocResults = await Promise.allSettled([insertA, insertB]);
      const allocFulfilled = allocResults.filter((r) => r.status === 'fulfilled');
      const allocRejected = allocResults.filter((r) => r.status === 'rejected');

      assert.strictEqual(allocFulfilled.length, 1, `Exactly 1 conflicting allocation must succeed, got ${allocFulfilled.length}`);
      assert.strictEqual(allocRejected.length, 1, `Exactly 1 conflicting allocation must be rejected, got ${allocRejected.length}`);
      tracked.entryIds.push(allocFulfilled[0].value.id);
    });

    await test('Rollback Guarantee: Failed publication leaves candidate schedule unmodified in DRAFT status', async () => {
      const rollbackSched = await prisma.timetableSchedule.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          campusId: campus1.id,
          bellScheduleId: bellTemplate.id,
          name: 'Rollback Verification Schedule',
        },
      });
      tracked.scheduleIds.push(rollbackSched.id);

      // Create an entry that intentionally violates break slot
      const badEntry = await prisma.timetableAllocationEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          scheduleId: rollbackSched.id,
          academicYearId: year.id,
          academicTermId: term1.id,
          classId: class10.id,
          classArmId: arm10A.id,
          subjectId: subjectMath.id,
          periodSlotId: slotBreak.id,
          dayOfWeek: DayOfWeek.MONDAY,
          startTime: '09:30',
          endTime: '10:00',
          startMinute: 570,
          endMinute: 600,
        },
      });
      tracked.entryIds.push(badEntry.id);

      let threw = false;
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
        threw = true;
      }
      assert.ok(threw, 'Publication must abort with exception');

      const rechecked = await prisma.timetableSchedule.findUnique({
        where: { id: rollbackSched.id },
      });
      assert.strictEqual(rechecked.status, 'DRAFT', 'Schedule status must remain DRAFT');
      assert.strictEqual(rechecked.publishedAt, null, 'publishedAt must remain null');
      assert.strictEqual(rechecked.publishedBy, null, 'publishedBy must remain null');
      assert.strictEqual(rechecked.archivedAt, null, 'archivedAt must remain null');
    });

    console.log(`\n===============================================================`);
    console.log(`ALL ${passed}/${total} TIMETABLE STORAGE INTEGRITY TESTS PASSED!`);
    console.log(`===============================================================\n`);
  } finally {
    // -------------------------------------------------------------
    // Teardown Fixtures in Dependency Order
    // -------------------------------------------------------------
    console.log('Cleaning up timetable test fixtures...');
    try {
      if (tracked.tenantIds.length > 0) {
        const tenantList = tracked.tenantIds.map((id) => `'${id}'`).join(',');
        const userList = tracked.userIds.length > 0 ? tracked.userIds.map((id) => `'${id}'`).join(',') : null;

        const cleanupClient = maintPrisma || prisma;
        // Temporarily disable delete triggers to clean up published/archived test fixtures
        await cleanupClient.$executeRawUnsafe(`ALTER TABLE public.timetable_entries DISABLE TRIGGER trg_prevent_published_entry_mutation;`);
        await cleanupClient.$executeRawUnsafe(`ALTER TABLE public.timetable_schedules DISABLE TRIGGER trg_prevent_published_schedule_delete;`);

        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.timetable_entries WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.timetable_schedules WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.timetable_period_slots WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.bell_schedules WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.classroom_venues WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.teacher_subject_assignments WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.staff_campus_allocations WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.staff_profiles WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.subjects WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.class_arms WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.classes WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.academic_terms WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.academic_years WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.campuses WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.user_school_access WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.tenant_memberships WHERE "tenantId" IN (${tenantList});`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.schools WHERE "tenantId" IN (${tenantList});`);
        if (userList) {
          await cleanupClient.$executeRawUnsafe(`DELETE FROM public.users WHERE id IN (${userList});`);
        }
        await cleanupClient.$executeRawUnsafe(`DELETE FROM public.tenants WHERE id IN (${tenantList});`);

        // Re-enable triggers
        await cleanupClient.$executeRawUnsafe(`ALTER TABLE public.timetable_entries ENABLE TRIGGER trg_prevent_published_entry_mutation;`);
        await cleanupClient.$executeRawUnsafe(`ALTER TABLE public.timetable_schedules ENABLE TRIGGER trg_prevent_published_schedule_delete;`);
      }
      console.log('Teardown complete.');
    } catch (cleanupErr) {
      console.warn('Warning during test teardown:', cleanupErr.message);
    }
    if (maintPrisma) await maintPrisma.$disconnect();
    await prisma.$disconnect();
  }
}

runTimetableIntegrityTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Fatal test error:', err);
    process.exit(1);
  });
