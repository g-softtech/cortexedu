/**
 * Integration tests for public.fn_delete_draft_timetable_schedule(TEXT, TEXT, TEXT)
 * Targets strictly disposable test database: schoolos_v2_test
 *
 * Covers:
 *  1. Verifies runtime client connects as 'schoolos' and maintenance client uses an authorized privileged role on 'schoolos_v2_test'.
 *  2. Installs fn_delete_draft_timetable_schedule strictly on disposable schoolos_v2_test.
 *  3. Verifies PUBLIC (grantee OID 0) has zero ACL entries via pg_proc.proacl + aclexplode, and schoolos has EXECUTE.
 *  4. Wrong tenantId or schoolId cannot delete anything (P0002).
 *  5. PUBLISHED and ARCHIVED schedules cannot be deleted (55000), tested inside a rolled-back transaction without disabling triggers.
 *  6. Rollback behavior: rolling back a transaction that invokes the function preserves both schedule and entries.
 *  7. A non-empty DRAFT schedule and its child timetable_entries are deleted atomically on commit.
 *  8. Direct DELETE on timetable_entries as schoolos still fails with 42501.
 *  9. Existing published-entry and published-schedule protection triggers remain effective.
 * 10. Dependency-ordered cleanup removes only fixtures created by this test and verifies zero leftovers.
 */

const assert = require('assert');
const {
  TimetableScheduleStatus,
  PeriodSlotType,
  DayOfWeek,
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
} = require('../dist/index.js');
const {
  createIsolatedTestClient,
  createTestMaintenanceClient,
  verifyLiveTargetConnection,
} = require('./test-helper.js');

const { prisma } = createIsolatedTestClient('schoolos_v2_test');
const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');

async function installProcOnTestDb(client) {
  await client.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION public.fn_delete_draft_timetable_schedule(
      p_tenant_id TEXT,
      p_school_id TEXT,
      p_schedule_id TEXT
    )
    RETURNS VOID
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    DECLARE
      v_status public."TimetableScheduleStatus";
    BEGIN
      SELECT status INTO v_status
      FROM public.timetable_schedules
      WHERE id = p_schedule_id
        AND "tenantId" = p_tenant_id
        AND "schoolId" = p_school_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Timetable schedule % not found.', p_schedule_id
          USING ERRCODE = 'P0002';
      END IF;

      IF v_status != 'DRAFT' THEN
        RAISE EXCEPTION 'IMMUTABLE_SCHEDULE: Only DRAFT schedules can be deleted (status is %).', v_status
          USING ERRCODE = '55000';
      END IF;

      DELETE FROM public.timetable_entries
      WHERE "scheduleId" = p_schedule_id
        AND "tenantId" = p_tenant_id
        AND "schoolId" = p_school_id;

      DELETE FROM public.timetable_schedules
      WHERE id = p_schedule_id
        AND "tenantId" = p_tenant_id
        AND "schoolId" = p_school_id;
    END;
    $$;
  `);
  await client.$executeRawUnsafe(
    `ALTER FUNCTION public.fn_delete_draft_timetable_schedule(TEXT, TEXT, TEXT) OWNER TO schoolos_schema_owner;`
  );
  await client.$executeRawUnsafe(
    `REVOKE ALL ON FUNCTION public.fn_delete_draft_timetable_schedule(TEXT, TEXT, TEXT) FROM PUBLIC;`
  );
  await client.$executeRawUnsafe(
    `GRANT EXECUTE ON FUNCTION public.fn_delete_draft_timetable_schedule(TEXT, TEXT, TEXT) TO schoolos;`
  );
}

async function runTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  if (!maintPrisma) {
    throw new Error(
      'Maintenance client (TEST_MAINTENANCE_URL) targeting schoolos_v2_test is required to install proc and verify privileged roles/triggers.'
    );
  }
  await verifyLiveTargetConnection(maintPrisma, 'schoolos_v2_test');

  // 1. Explicitly verify runtime and maintenance roles on schoolos_v2_test
  const runtimeIdent = await prisma.$queryRawUnsafe(
    `SELECT current_database() AS db, current_user AS role_name`
  );
  assert.strictEqual(runtimeIdent[0].db, 'schoolos_v2_test');
  assert.strictEqual(
    runtimeIdent[0].role_name,
    'schoolos',
    `Runtime Prisma client must connect as 'schoolos', got '${runtimeIdent[0].role_name}'`
  );

  const maintIdent = await maintPrisma.$queryRawUnsafe(
    `SELECT current_database() AS db, session_user AS session_role, current_user AS active_role`
  );
  assert.strictEqual(maintIdent[0].db, 'schoolos_v2_test');
  assert.ok(
    ['schoolos_migrator', 'schoolos_schema_owner', 'postgres'].includes(maintIdent[0].session_role),
    `Maintenance client must use an authorized privileged role, got '${maintIdent[0].session_role}'`
  );
  assert.notStrictEqual(maintIdent[0].active_role, 'schoolos');

  // 2. Install function strictly in disposable schoolos_v2_test
  await installProcOnTestDb(maintPrisma);

  const suffix = Date.now().toString();
  const tenantId = `tt-proc-tenant-${suffix}`;
  const otherTenantId = `tt-proc-other-tenant-${suffix}`;
  const schoolId = `tt-proc-school-${suffix}`;
  const otherSchoolId = `tt-proc-other-school-${suffix}`;
  const yearId = `tt-proc-year-${suffix}`;
  const termId = `tt-proc-term-${suffix}`;
  const classId = `tt-proc-class-${suffix}`;
  const subjectId = `tt-proc-subj-${suffix}`;
  const bellId = `tt-proc-bell-${suffix}`;
  const slotId = `tt-proc-slot-${suffix}`;
  const draftSchedId = `tt-proc-draft-${suffix}`;
  const draftEntryId = `tt-proc-entry-draft-${suffix}`;
  const pubSchedId = `tt-proc-pub-${suffix}`;
  const archSchedId = `tt-proc-arch-${suffix}`;
  const pubEntryId = `tt-proc-entry-pub-${suffix}`;

  let testError = null;
  let cleanupError = null;

  try {
    // Seed isolated DRAFT fixtures on schoolos_v2_test (owned/created only for this run)
    await maintPrisma.tenant.create({
      data: { id: tenantId, name: `Proc Test Tenant ${suffix}`, slug: `proc-t-${suffix}`, status: TenantStatus.ACTIVE },
    });
    await maintPrisma.tenant.create({
      data: { id: otherTenantId, name: `Other Tenant ${suffix}`, slug: `proc-o-${suffix}`, status: TenantStatus.ACTIVE },
    });
    await maintPrisma.school.create({
      data: { id: schoolId, tenantId, name: `Proc School ${suffix}`, code: `PS-${suffix}`, status: SchoolStatus.ACTIVE },
    });
    await maintPrisma.school.create({
      data: { id: otherSchoolId, tenantId, name: `Other School ${suffix}`, code: `OS-${suffix}`, status: SchoolStatus.ACTIVE },
    });
    await maintPrisma.academicYear.create({
      data: {
        id: yearId,
        tenantId,
        schoolId,
        name: `2026/2027-${suffix}`,
        code: `AY-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        status: AcademicStatus.ACTIVE,
        isCurrent: true,
      },
    });
    await maintPrisma.academicTerm.create({
      data: {
        id: termId,
        tenantId,
        schoolId,
        academicYearId: yearId,
        name: 'First Term',
        code: `T1-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-20'),
        status: AcademicStatus.ACTIVE,
        isCurrent: true,
      },
    });
    await maintPrisma.class.create({
      data: { id: classId, tenantId, schoolId, name: `SS1-${suffix}`, code: `SS1-${suffix}`, displayOrder: 1 },
    });
    await maintPrisma.subject.create({
      data: {
        id: subjectId,
        tenantId,
        schoolId,
        name: `English-${suffix}`,
        normalizedName: `english-${suffix}`,
        code: `ENG-${suffix}`,
        normalizedCode: `eng-${suffix}`,
      },
    });
    await maintPrisma.bellSchedule.create({
      data: { id: bellId, tenantId, schoolId, academicYearId: yearId, name: `Bell-${suffix}`, isDefault: true },
    });
    await maintPrisma.$executeRawUnsafe(
      `INSERT INTO public.timetable_period_slots ("id", "tenantId", "schoolId", "bellScheduleId", "name", "periodOrder", "slotType", "startTime", "endTime", "startMinute", "endMinute", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7::public."PeriodSlotType", $8, $9, $10, $11, NOW())`,
      slotId,
      tenantId,
      schoolId,
      bellId,
      'Period 1',
      1,
      PeriodSlotType.LESSON,
      '08:00',
      '08:45',
      480,
      525
    );
    await maintPrisma.timetableSchedule.create({
      data: {
        id: draftSchedId,
        tenantId,
        schoolId,
        academicYearId: yearId,
        academicTermId: termId,
        bellScheduleId: bellId,
        name: `Draft-${suffix}`,
        status: TimetableScheduleStatus.DRAFT,
      },
    });
    await maintPrisma.timetableAllocationEntry.create({
      data: {
        id: draftEntryId,
        tenantId,
        schoolId,
        scheduleId: draftSchedId,
        academicYearId: yearId,
        academicTermId: termId,
        classId,
        subjectId,
        periodSlotId: slotId,
        dayOfWeek: DayOfWeek.MONDAY,
        startTime: '08:00',
        endTime: '08:45',
        startMinute: 480,
        endMinute: 525,
      },
    });

    // 3. Verify PUBLIC (grantee OID 0) has zero ACL entries via pg_proc.proacl + aclexplode, and schoolos has EXECUTE
    const aclEntries = await prisma.$queryRawUnsafe(`
      SELECT
        acl.grantee::int AS grantee_oid,
        COALESCE(r.rolname, 'PUBLIC') AS role_name,
        acl.privilege_type
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS acl
      LEFT JOIN pg_roles r ON r.oid = acl.grantee
      WHERE n.nspname = 'public'
        AND p.proname = 'fn_delete_draft_timetable_schedule'
    `);
    const publicAcl = aclEntries.filter((e) => Number(e.grantee_oid) === 0);
    const schoolosAcl = aclEntries.filter(
      (e) => e.role_name === 'schoolos' && e.privilege_type === 'EXECUTE'
    );
    assert.strictEqual(
      publicAcl.length,
      0,
      'PUBLIC (grantee OID 0) must have ZERO ACL entries on fn_delete_draft_timetable_schedule'
    );
    assert.strictEqual(
      schoolosAcl.length,
      1,
      'schoolos MUST have EXECUTE ACL entry on fn_delete_draft_timetable_schedule'
    );

    const procMeta = await prisma.$queryRawUnsafe(`
      SELECT
        pg_get_userbyid(p.proowner) AS owner,
        p.prosecdef AS security_definer,
        p.proconfig AS config
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = 'fn_delete_draft_timetable_schedule'
    `);
    assert.strictEqual(procMeta[0].owner, 'schoolos_schema_owner');
    assert.strictEqual(procMeta[0].security_definer, true);
    assert.ok(
      Array.isArray(procMeta[0].config) && procMeta[0].config.includes('search_path=pg_catalog, public, pg_temp'),
      `Expected search_path=pg_catalog, public, pg_temp, got ${JSON.stringify(procMeta[0].config)}`
    );

    // 4. Wrong tenant / wrong school cannot delete anything
    await assert.rejects(
      () =>
        prisma.$queryRawUnsafe(
          `SELECT public.fn_delete_draft_timetable_schedule($1, $2, $3)::text AS res`,
          otherTenantId,
          schoolId,
          draftSchedId
        ),
      (err) => err.message.includes('P0002') || err.message.includes('not found')
    );
    await assert.rejects(
      () =>
        prisma.$queryRawUnsafe(
          `SELECT public.fn_delete_draft_timetable_schedule($1, $2, $3)::text AS res`,
          tenantId,
          otherSchoolId,
          draftSchedId
        ),
      (err) => err.message.includes('P0002') || err.message.includes('not found')
    );
    assert.ok(await prisma.timetableSchedule.findUnique({ where: { id: draftSchedId } }));

    // 5. Direct DELETE on timetable_entries as schoolos still fails with 42501
    await assert.rejects(
      () => prisma.timetableAllocationEntry.delete({ where: { id: draftEntryId } }),
      (err) => err.message.includes('42501') || err.message.includes('permission denied')
    );

    // 6. PUBLISHED & ARCHIVED protection + trigger immutability tested inside a rolled-back transaction (no DISABLE TRIGGER)
    await assert.rejects(
      () =>
        maintPrisma.$transaction(async (tx) => {
          const adminUserId = `tt-proc-admin-${suffix}`;
          await tx.user.create({
            data: {
              id: adminUserId,
              email: `tt-proc-admin-${suffix}@test.local`,
              passwordHash: 'not-used-in-test',
              firstName: 'Test',
              lastName: 'Admin',
              platformRole: 'SUPER_ADMIN',
              isActive: true,
              isSuspended: false,
            },
          });
          await tx.tenantMembership.create({
            data: {
              tenantId,
              userId: adminUserId,
              status: 'ACTIVE',
            },
          });

          await tx.timetableSchedule.create({
            data: {
              id: pubSchedId,
              tenantId,
              schoolId,
              academicYearId: yearId,
              academicTermId: termId,
              bellScheduleId: bellId,
              name: `Published-${suffix}`,
              status: TimetableScheduleStatus.DRAFT,
            },
          });
          await tx.timetableAllocationEntry.create({
            data: {
              id: pubEntryId,
              tenantId,
              schoolId,
              scheduleId: pubSchedId,
              academicYearId: yearId,
              academicTermId: termId,
              classId,
              subjectId,
              periodSlotId: slotId,
              dayOfWeek: DayOfWeek.TUESDAY,
              startTime: '08:00',
              endTime: '08:45',
              startMinute: 480,
              endMinute: 525,
            },
          });
          await tx.$executeRawUnsafe(
            `CALL public.sp_publish_timetable_schedule($1::text, $2::text, $3::text, $4::text, $5::text, $6::text)`,
            tenantId,
            schoolId,
            termId,
            pubSchedId,
            adminUserId,
            null
          );

          await tx.timetableSchedule.create({
            data: {
              id: archSchedId,
              tenantId,
              schoolId,
              academicYearId: yearId,
              academicTermId: termId,
              bellScheduleId: bellId,
              name: `Archived-${suffix}`,
              status: TimetableScheduleStatus.DRAFT,
            },
          });
          await tx.timetableAllocationEntry.create({
            data: {
              id: `tt-proc-entry-arch-${suffix}`,
              tenantId,
              schoolId,
              scheduleId: archSchedId,
              academicYearId: yearId,
              academicTermId: termId,
              classId,
              subjectId,
              periodSlotId: slotId,
              dayOfWeek: DayOfWeek.WEDNESDAY,
              startTime: '08:00',
              endTime: '08:45',
              startMinute: 480,
              endMinute: 525,
            },
          });
          await tx.$executeRawUnsafe(
            `CALL public.sp_publish_timetable_schedule($1::text, $2::text, $3::text, $4::text, $5::text, $6::text)`,
            tenantId,
            schoolId,
            termId,
            archSchedId,
            adminUserId,
            pubSchedId
          );
          await tx.$executeRawUnsafe(
            `CALL public.sp_archive_timetable_schedule($1::text, $2::text, $3::text, $4::text)`,
            tenantId,
            schoolId,
            archSchedId,
            adminUserId
          );

          // Test fn_delete_draft_timetable_schedule on PUBLISHED & ARCHIVED schedules via SAVEPOINT
          // Also create a pg_temp."TimetableScheduleStatus" type to prove placing pg_temp last prevents temp-schema shadowing
          await tx.$executeRawUnsafe(
            `CREATE TYPE pg_temp."TimetableScheduleStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');`
          );
          for (const protectedId of [pubSchedId, archSchedId]) {
            await tx.$executeRawUnsafe(`SAVEPOINT sp_protected_check;`);
            let rejected = false;
            try {
              await tx.$queryRawUnsafe(
                `SELECT public.fn_delete_draft_timetable_schedule($1, $2, $3)::text AS res`,
                tenantId,
                schoolId,
                protectedId
              );
            } catch (err) {
              rejected =
                err.message.includes('IMMUTABLE_SCHEDULE') || err.message.includes('55000');
            }
            await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT sp_protected_check;`);
            assert.strictEqual(
              rejected,
              true,
              `fn_delete_draft_timetable_schedule must reject non-DRAFT schedule ${protectedId}`
            );
          }

          // Existing published-entry and published-schedule triggers remain effective for privileged owner
          await tx.$executeRawUnsafe(`SAVEPOINT sp_pub_entry_trigger;`);
          let entryTriggerBlocked = false;
          try {
            await tx.timetableAllocationEntry.delete({ where: { id: pubEntryId } });
          } catch (err) {
            entryTriggerBlocked = err.message.includes('IMMUTABLE_ENTRY');
          }
          await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT sp_pub_entry_trigger;`);
          assert.strictEqual(entryTriggerBlocked, true, 'Published entry trigger must remain effective');

          await tx.$executeRawUnsafe(`SAVEPOINT sp_pub_sched_trigger;`);
          let schedTriggerBlocked = false;
          try {
            await tx.timetableSchedule.delete({ where: { id: pubSchedId } });
          } catch (err) {
            schedTriggerBlocked = err.message.includes('IMMUTABLE_SCHEDULE');
          }
          await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT sp_pub_sched_trigger;`);
          assert.strictEqual(schedTriggerBlocked, true, 'Published schedule trigger must remain effective');

          throw new Error('ROLLBACK_IMMUTABLE_FIXTURES');
        }),
      (err) => err.message.includes('ROLLBACK_IMMUTABLE_FIXTURES')
    );

    // 7. Rollback behavior: rolling back a transaction that invokes fn_delete_draft_timetable_schedule preserves both schedule and entries
    await assert.rejects(
      () =>
        prisma.$transaction(async (tx) => {
          await tx.$queryRawUnsafe(
            `SELECT public.fn_delete_draft_timetable_schedule($1, $2, $3)::text AS res`,
            tenantId,
            schoolId,
            draftSchedId
          );
          throw new Error('SIMULATED_ROLLBACK');
        }),
      (err) => err.message.includes('SIMULATED_ROLLBACK')
    );
    assert.ok(
      await prisma.timetableSchedule.findUnique({ where: { id: draftSchedId } }),
      'Schedule must survive transaction rollback'
    );
    assert.ok(
      await prisma.timetableAllocationEntry.findUnique({ where: { id: draftEntryId } }),
      'Entry must survive transaction rollback'
    );

    // 8. Non-empty DRAFT schedule and its child entries are deleted atomically by schoolos on commit
    await prisma.$queryRawUnsafe(
      `SELECT public.fn_delete_draft_timetable_schedule($1, $2, $3)::text AS res`,
      tenantId,
      schoolId,
      draftSchedId
    );
    assert.strictEqual(await prisma.timetableSchedule.findUnique({ where: { id: draftSchedId } }), null);
    assert.strictEqual(await prisma.timetableAllocationEntry.findUnique({ where: { id: draftEntryId } }), null);

    console.log('✓ All fn_delete_draft_timetable_schedule assertions passed.');
  } catch (err) {
    testError = err;
  } finally {
    // Dependency-ordered cleanup of ONLY fixtures created by this test (no DISABLE TRIGGER, no swallowed errors)
    try {
      const remainingDraft = await maintPrisma.timetableSchedule.findUnique({
        where: { id: draftSchedId },
      });
      if (remainingDraft && remainingDraft.status === TimetableScheduleStatus.DRAFT) {
        await maintPrisma.$queryRawUnsafe(
          `SELECT public.fn_delete_draft_timetable_schedule($1, $2, $3)::text AS res`,
          tenantId,
          schoolId,
          draftSchedId
        );
      }

      await maintPrisma.timetablePeriodSlot.deleteMany({ where: { id: slotId } });
      await maintPrisma.bellSchedule.deleteMany({ where: { id: bellId } });
      await maintPrisma.subject.deleteMany({ where: { id: subjectId } });
      await maintPrisma.class.deleteMany({ where: { id: classId } });
      await maintPrisma.academicTerm.deleteMany({ where: { id: termId } });
      await maintPrisma.academicYear.deleteMany({ where: { id: yearId } });
      await maintPrisma.school.deleteMany({ where: { id: { in: [schoolId, otherSchoolId] } } });
      await maintPrisma.tenant.deleteMany({ where: { id: { in: [tenantId, otherTenantId] } } });

      // Verify zero test fixtures remain
      const leftoverTenants = await maintPrisma.tenant.count({
        where: { id: { in: [tenantId, otherTenantId] } },
      });
      const leftoverSchools = await maintPrisma.school.count({
        where: { id: { in: [schoolId, otherSchoolId] } },
      });
      const leftoverSchedules = await maintPrisma.timetableSchedule.count({
        where: { tenantId: { in: [tenantId, otherTenantId] } },
      });
      const leftoverEntries = await maintPrisma.timetableAllocationEntry.count({
        where: { tenantId: { in: [tenantId, otherTenantId] } },
      });

      assert.strictEqual(leftoverTenants, 0, `Leftover test tenants: ${leftoverTenants}`);
      assert.strictEqual(leftoverSchools, 0, `Leftover test schools: ${leftoverSchools}`);
      assert.strictEqual(leftoverSchedules, 0, `Leftover test schedules: ${leftoverSchedules}`);
      assert.strictEqual(leftoverEntries, 0, `Leftover test entries: ${leftoverEntries}`);

      console.log('✓ Cleanup verified: 0 test fixtures remaining in schoolos_v2_test.');
    } catch (err) {
      cleanupError = err;
      console.error('✗ Cleanup failed:', err.message);
    } finally {
      await prisma.$disconnect();
      await maintPrisma.$disconnect();
    }
  }

  if (testError) throw testError;
  if (cleanupError) throw cleanupError;
}

runTests().catch((err) => {
  console.error('Integration test failed:', err);
  process.exit(1);
});
