import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import 'reflect-metadata';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';

const { TimetableService } = await import(
  '../dist/modules/timetable/services/timetable.service.js'
);
const { TimetableGeneratorService } = await import(
  '../dist/modules/timetable/services/timetable-generator.service.js'
);

function createServiceWithMockRepo(overrides = {}) {
  const calls = [];
  const repo = {
    findSchoolAccess: async () => ({
      tenantId: 'tenant-1',
      schoolId: 'school-1',
      isAdmin: true,
      roles: ['SCHOOL_ADMIN'],
    }),
    findBellScheduleById: async () => ({
      id: 'bell-1',
      _count: { schedules: 0 },
    }),
    deleteBellSchedule: async (...args) => {
      calls.push(['deleteBellSchedule', args]);
      return { count: 1 };
    },
    findScheduleById: async () => ({
      id: 'sched-draft',
      status: 'DRAFT',
    }),
    deleteSchedule: async (...args) => {
      calls.push(['deleteSchedule', args]);
      return { count: 1 };
    },
    findEntryById: async () => ({
      id: 'entry-1',
      scheduleId: 'sched-draft',
    }),
    deleteEntry: async (...args) => {
      calls.push(['deleteEntry', args]);
      return { count: 1 };
    },
    deleteEntriesBySchedule: async (...args) => {
      calls.push(['deleteEntriesBySchedule', args]);
      return { count: 0 };
    },
    ...overrides,
  };

  const generator = new TimetableGeneratorService(repo);
  const service = new TimetableService(repo, generator, {}, {});
  service.authorizeUser = async () => ({
    tenantId: 'tenant-1',
    schoolId: 'school-1',
    isAdmin: true,
    roles: ['SCHOOL_ADMIN'],
  });
  return { service, generator, repo, calls };
}

test('deleteBellSchedule rejects when bell schedule is not found', async () => {
  const { service, calls } = createServiceWithMockRepo({
    findBellScheduleById: async () => null,
  });

  await assert.rejects(
    () => service.deleteBellSchedule('user-1', 'school-1', 'missing-bell'),
    (err) => err instanceof NotFoundException
  );
  assert.equal(calls.length, 0);
});

test('deleteBellSchedule returns 400 when referenced by timetable schedules', async () => {
  const { service, calls } = createServiceWithMockRepo({
    findBellScheduleById: async () => ({
      id: 'bell-1',
      _count: { schedules: 2 },
    }),
  });

  await assert.rejects(
    () => service.deleteBellSchedule('user-1', 'school-1', 'bell-1'),
    (err) =>
      err instanceof BadRequestException &&
      err.message.includes('referenced by existing timetable schedules')
  );
  assert.equal(calls.length, 0);
});

test('deleteBellSchedule deletes unreferenced bell schedule for admin', async () => {
  const { service, calls } = createServiceWithMockRepo();

  const res = await service.deleteBellSchedule('user-1', 'school-1', 'bell-1');
  assert.deepEqual(res, { success: true });
  assert.deepEqual(calls, [['deleteBellSchedule', ['tenant-1', 'school-1', 'bell-1']]]);
});

test('deleteBellSchedule rejects non-admin users', async () => {
  const { service, calls } = createServiceWithMockRepo();
  service.authorizeUser = async () => ({
    tenantId: 'tenant-1',
    schoolId: 'school-1',
    isAdmin: false,
    roles: ['TEACHER'],
  });

  await assert.rejects(
    () => service.deleteBellSchedule('user-1', 'school-1', 'bell-1'),
    (err) => err instanceof ForbiddenException
  );
  assert.equal(calls.length, 0);
});

test('deleteSchedule blocks deleting PUBLISHED or ARCHIVED schedules', async () => {
  for (const status of ['PUBLISHED', 'ARCHIVED']) {
    const { service, calls } = createServiceWithMockRepo({
      findScheduleById: async () => ({ id: 'sched-1', status }),
    });

    await assert.rejects(
      () => service.deleteSchedule('user-1', 'school-1', 'sched-1'),
      (err) =>
        err instanceof BadRequestException &&
        err.message.includes('Only DRAFT schedules can be deleted')
    );
    assert.equal(calls.length, 0);
  }
});

test('deleteEntry blocks deleting from non-DRAFT schedules and cross-schedule entryIds', async () => {
  const published = createServiceWithMockRepo({
    findScheduleById: async () => ({ id: 'sched-pub', status: 'PUBLISHED' }),
  });

  await assert.rejects(
    () => published.service.deleteEntry('user-1', 'school-1', 'sched-pub', 'entry-1'),
    (err) =>
      err instanceof BadRequestException &&
      err.message.includes('Only') === false &&
      err.message.includes('DRAFT schedules')
  );
  assert.equal(published.calls.length, 0);

  const crossSchedule = createServiceWithMockRepo({
    findScheduleById: async () => ({ id: 'sched-draft', status: 'DRAFT' }),
    findEntryById: async () => ({ id: 'entry-pub', scheduleId: 'sched-pub' }),
  });

  await assert.rejects(
    () => crossSchedule.service.deleteEntry('user-1', 'school-1', 'sched-draft', 'entry-pub'),
    (err) => err instanceof NotFoundException
  );
  assert.equal(crossSchedule.calls.length, 0);
});

test('generateSchedule rejects non-DRAFT schedules before any entry deletion', async () => {
  for (const status of ['PUBLISHED', 'ARCHIVED']) {
    const { generator, calls } = createServiceWithMockRepo({
      findScheduleById: async () => ({ id: 'sched-1', status }),
    });

    await assert.rejects(
      () =>
        generator.generateSchedule('tenant-1', 'school-1', 'sched-1', {
          preserveExistingEntries: false,
        }),
      (err) =>
        err instanceof BadRequestException &&
        err.message.includes('only permitted on DRAFT schedules')
    );
    assert.equal(calls.length, 0);
  }
});

test('table-permission-tiers.json keeps timetable_activity_types and timetable_entries Tier 2 and upgrades only confirmed hard-DELETE tables to Tier 3', () => {
  const tiersPath = path.resolve(
    process.cwd(),
    'packages/database/table-permission-tiers.json'
  );
  const tiers = JSON.parse(fs.readFileSync(tiersPath, 'utf8')).tables;

  for (const table of [
    'bell_schedules',
    'timetable_period_slots',
    'timetable_schedules',
    'classroom_venues',
  ]) {
    assert.equal(tiers[table].tier, 3, `${table} should be Tier 3`);
    assert.deepEqual(tiers[table].runtimePrivileges, [
      'SELECT',
      'INSERT',
      'UPDATE',
      'DELETE',
    ]);
  }

  for (const table of ['timetable_activity_types', 'timetable_entries']) {
    assert.equal(tiers[table].tier, 2, `${table} should remain Tier 2`);
    assert.deepEqual(tiers[table].runtimePrivileges, [
      'SELECT',
      'INSERT',
      'UPDATE',
    ]);
  }
});

test('deleteEntry returns 400 when timetable_entries DELETE is blocked by DB permission', async () => {
  const { service } = createServiceWithMockRepo({
    findScheduleById: async () => ({ id: 'sched-draft', status: 'DRAFT' }),
    findEntryById: async () => ({ id: 'entry-1', scheduleId: 'sched-draft' }),
    deleteEntry: async () => ({ count: 0, blockedByPermission: true }),
  });

  await assert.rejects(
    () => service.deleteEntry('user-1', 'school-1', 'sched-draft', 'entry-1'),
    (err) =>
      err instanceof BadRequestException &&
      err.message.includes('database table permissions')
  );
});

test('generateSchedule aborts with 400 when preserveExistingEntries is false, existing entries exist, and delete is blocked', async () => {
  let batchCreated = false;
  const { generator } = createServiceWithMockRepo({
    findScheduleById: async () => ({
      id: 'sched-draft',
      status: 'DRAFT',
      academicYearId: 'ay-1',
      bellScheduleId: 'bell-1',
      campusId: null,
    }),
    findBellScheduleById: async () => ({
      id: 'bell-1',
      periodSlots: [
        {
          id: 'slot-1',
          slotType: 'LESSON',
          periodOrder: 1,
          startTime: '08:00',
          endTime: '08:45',
          startMinute: 480,
          endMinute: 525,
        },
      ],
    }),
    findClassesWithCurriculum: async () => [{ id: 'cls-1', name: 'JSS1' }],
    findTeacherAssignments: async () => [],
    findVenues: async () => [],
    findEntries: async () => [{ id: 'entry-existing', scheduleId: 'sched-draft' }],
    deleteEntriesBySchedule: async () => ({ count: 0, blockedByPermission: true }),
    batchCreateEntries: async () => {
      batchCreated = true;
      return { count: 0 };
    },
  });

  await assert.rejects(
    () =>
      generator.generateSchedule('tenant-1', 'school-1', 'sched-draft', {
        preserveExistingEntries: false,
      }),
    (err) =>
      err instanceof BadRequestException &&
      err.message.includes('Cannot clear existing draft entries')
  );
  assert.equal(batchCreated, false);
});

test('updateBellSchedule blocks replacing slots when allocations reference the bell schedule, but allows metadata updates', async () => {
  let updated = false;
  const { service } = createServiceWithMockRepo({
    findBellScheduleById: async () => ({ id: 'bell-1', _count: { schedules: 1 } }),
    countEntriesByBellSchedule: async () => 5,
    findActivityTypesByIds: async () => [],
    updateBellSchedule: async () => {
      updated = true;
      return { id: 'bell-1', periodSlots: [] };
    },
  });

  await assert.rejects(
    () =>
      service.updateBellSchedule('user-1', 'school-1', 'bell-1', {
        slots: [
          {
            name: 'Period 1',
            periodOrder: 1,
            slotType: 'LESSON',
            startTime: '08:00',
            endTime: '08:45',
          },
        ],
      }),
    (err) =>
      err instanceof BadRequestException &&
      err.message.includes('existing timetable allocations reference its slots')
  );
  assert.equal(updated, false);

  await service.updateBellSchedule('user-1', 'school-1', 'bell-1', {
    name: 'Renamed Bell Schedule',
  });
  assert.equal(updated, true);
});

test('deleteSchedule returns 400 instead of 500 when cascade deletion is blocked by missing stored procedure', async () => {
  const { service } = createServiceWithMockRepo({
    findScheduleById: async () => ({ id: 'sched-draft', status: 'DRAFT' }),
    deleteSchedule: async () => ({ count: 0, blockedByCascade: true }),
  });

  await assert.rejects(
    () => service.deleteSchedule('user-1', 'school-1', 'sched-draft'),
    (err) =>
      err instanceof BadRequestException &&
      err.message.includes('fn_delete_draft_timetable_schedule')
  );
});

test('TimetableRepository.deleteSchedule invokes fn_delete_draft_timetable_schedule via $queryRawUnsafe and handles fallback/errors', async () => {
  const { TimetableRepository } = await import(
    '../dist/modules/timetable/repositories/timetable.repository.js'
  );
  const repo = new TimetableRepository();

  // 1. Successful $queryRawUnsafe invocation
  const queryCalls = [];
  const okDb = {
    $queryRawUnsafe: async (...args) => {
      queryCalls.push(args);
      return [{ res: '' }];
    },
  };
  const okRes = await repo.deleteSchedule('t-1', 's-1', 'sched-1', okDb);
  assert.deepEqual(okRes, { count: 1, blockedByCascade: false });
  assert.equal(queryCalls.length, 1);
  assert.ok(queryCalls[0][0].includes('$queryRawUnsafe') === false);
  assert.ok(
    queryCalls[0][0].includes('SELECT public.fn_delete_draft_timetable_schedule($1, $2, $3)::text AS res')
  );
  assert.deepEqual(queryCalls[0].slice(1), ['t-1', 's-1', 'sched-1']);

  // 2. Fallback when function does not exist (42883) and P0002 cascade block
  const fallbackBlockedDb = {
    $queryRawUnsafe: async () => {
      throw new Error('42883: function public.fn_delete_draft_timetable_schedule does not exist');
    },
    timetableSchedule: {
      deleteMany: async () => {
        throw new Error('P0002: Parent timetable schedule sched-1 not found.');
      },
    },
  };
  const blockedRes = await repo.deleteSchedule('t-1', 's-1', 'sched-1', fallbackBlockedDb);
  assert.deepEqual(blockedRes, { count: 0, blockedByCascade: true });

  // 3. Propagates non-42883 errors (e.g., 55000 IMMUTABLE_SCHEDULE)
  const immutableDb = {
    $queryRawUnsafe: async () => {
      throw new Error('55000: IMMUTABLE_SCHEDULE: Only DRAFT schedules can be deleted');
    },
  };
  await assert.rejects(
    () => repo.deleteSchedule('t-1', 's-1', 'sched-pub', immutableDb),
    (err) => err.message.includes('IMMUTABLE_SCHEDULE')
  );
});
