import test from 'node:test';
import assert from 'node:assert/strict';
import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { validateSync } from 'class-validator';
import { plainToInstance } from 'class-transformer';

const { resolvePeriodSlotsWithActivityTypes } = await import(
  '../dist/modules/timetable/services/timetable.service.js'
);
const { CreateTimetableActivityTypeDto, CreatePeriodSlotDto } = await import(
  '../dist/modules/timetable/dto/bell-schedule.dto.js'
);

const PRACTICAL_ID = '11111111-1111-4111-8111-111111111111';
const SPORT_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_SCHOOL_ACTIVITY_ID = '33333333-3333-4333-8333-333333333333';

test('CreateTimetableActivityTypeDto validates name and baseSlotType', () => {
  const valid = plainToInstance(CreateTimetableActivityTypeDto, {
    name: 'Science Practical',
    baseSlotType: 'LESSON',
  });
  assert.equal(validateSync(valid).length, 0);

  const invalid = plainToInstance(CreateTimetableActivityTypeDto, {
    name: 'A',
    baseSlotType: 'INVALID_TYPE',
  });
  assert.ok(validateSync(invalid).length > 0);
});

test('CreatePeriodSlotDto accepts optional activityTypeId UUID and null', () => {
  const withActivity = plainToInstance(CreatePeriodSlotDto, {
    name: 'Lab Session',
    periodOrder: 1,
    slotType: 'LESSON',
    activityTypeId: PRACTICAL_ID,
    startTime: '08:00',
    endTime: '08:45',
  });
  assert.equal(validateSync(withActivity).length, 0);

  const builtIn = plainToInstance(CreatePeriodSlotDto, {
    name: 'Morning Break',
    periodOrder: 2,
    slotType: 'BREAK',
    activityTypeId: null,
    startTime: '10:15',
    endTime: '10:45',
  });
  assert.equal(validateSync(builtIn).length, 0);
});

test('resolvePeriodSlotsWithActivityTypes derives slotType for allocatable and non-teaching custom activities while preserving built-in slots', () => {
  const schoolActivities = [
    { id: PRACTICAL_ID, name: 'Science Practical', baseSlotType: 'LESSON', isActive: true },
    { id: SPORT_ID, name: 'Sport', baseSlotType: 'HOMEROOM', isActive: true },
  ];

  const resolved = resolvePeriodSlotsWithActivityTypes(
    [
      {
        name: 'Period 1',
        periodOrder: 1,
        slotType: 'LESSON',
        startTime: '08:00',
        endTime: '08:45',
      },
      {
        name: 'Chemistry Lab',
        periodOrder: 2,
        slotType: 'BREAK', // overridden by Practical's baseSlotType (LESSON)
        activityTypeId: PRACTICAL_ID,
        startTime: '08:45',
        endTime: '09:30',
      },
      {
        name: 'Friday Games',
        periodOrder: 3,
        slotType: 'LESSON', // overridden by Sport's baseSlotType (HOMEROOM)
        activityTypeId: SPORT_ID,
        startTime: '14:00',
        endTime: '15:00',
      },
    ],
    schoolActivities
  );

  // Built-in slot preserved
  assert.equal(resolved[0].slotType, 'LESSON');
  assert.equal(resolved[0].activityTypeId, null);

  // Allocatable custom activity resolves to LESSON (usable by timetable generator & grid)
  assert.equal(resolved[1].slotType, 'LESSON');
  assert.equal(resolved[1].activityTypeId, PRACTICAL_ID);

  // Non-teaching custom activity resolves to HOMEROOM (excluded from teaching slots)
  assert.equal(resolved[2].slotType, 'HOMEROOM');
  assert.equal(resolved[2].activityTypeId, SPORT_ID);

  // Generator teaching-slot filter compatibility
  const teachableSlots = resolved.filter((s) => s.slotType === 'LESSON');
  assert.equal(teachableSlots.length, 2);
});

test('resolvePeriodSlotsWithActivityTypes enforces school isolation by rejecting foreign activityTypeId', () => {
  const schoolActivities = [
    { id: PRACTICAL_ID, name: 'Science Practical', baseSlotType: 'LESSON', isActive: true },
  ];

  assert.throws(
    () =>
      resolvePeriodSlotsWithActivityTypes(
        [
          {
            name: 'Cross-School Tamper',
            periodOrder: 1,
            slotType: 'LESSON',
            activityTypeId: OTHER_SCHOOL_ACTIVITY_ID,
            startTime: '08:00',
            endTime: '08:45',
          },
        ],
        schoolActivities
      ),
    BadRequestException
  );
});
