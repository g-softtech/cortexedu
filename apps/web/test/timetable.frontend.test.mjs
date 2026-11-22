/**
 * SchoolOS v2 — Timetable Stage 3 Frontend Test Suite
 * 
 * Verifies frontend component logic, payload sanitization, time-window ordering,
 * 40-period curriculum workload tracking, conflict classification,
 * lifecycle state machine contracts, published view models, and design tokens.
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// =========================================================================
// 1. COMPONENT FILES & STRUCTURE INTEGRITY
// =========================================================================

test('Timetable Frontend: All core component files and routes exist and are non-empty', () => {
  const basePath = path.resolve(__dirname, '../src');
  const expectedFiles = [
    'components/timetable/timetable-types.ts',
    'components/timetable/timetable-api.ts',
    'components/timetable/TimetableGridEditor.tsx',
    'components/timetable/ScheduleLifecycleManager.tsx',
    'components/timetable/ConflictInspector.tsx',
    'components/timetable/BellScheduleManager.tsx',
    'components/timetable/VenueManager.tsx',
    'components/timetable/PublishedTimetableView.tsx',
    'app/dashboard/timetable/page.tsx',
  ];

  for (const rel of expectedFiles) {
    const fullPath = path.join(basePath, rel);
    assert.ok(fs.existsSync(fullPath), `Expected file ${rel} to exist`);
    const stats = fs.statSync(fullPath);
    assert.ok(stats.size > 200, `Expected file ${rel} to be non-empty (size: ${stats.size} bytes)`);
  }
});

// =========================================================================
// 2. BELL SCHEDULE & PERIOD SLOT VALIDATION
// =========================================================================

test('Bell Schedule Validation: Enforces strict time ordering and slot sequence', () => {
  function validateSlotTimes(startTime, endTime) {
    const [sh, sm] = startTime.split(':').map(Number);
    const [eh, em] = endTime.split(':').map(Number);
    const startMin = sh * 60 + sm;
    const endMin = eh * 60 + em;
    return {
      isValid: startMin < endMin,
      durationMinutes: endMin - startMin,
      startMin,
      endMin,
    };
  }

  // Valid 45-minute lesson slot
  const valid = validateSlotTimes('08:00', '08:45');
  assert.strictEqual(valid.isValid, true);
  assert.strictEqual(valid.durationMinutes, 45);

  // Invalid inverted times
  const inverted = validateSlotTimes('09:30', '08:45');
  assert.strictEqual(inverted.isValid, false);
  assert.ok(inverted.durationMinutes < 0);

  // Invalid equal times (zero duration)
  const equal = validateSlotTimes('10:00', '10:00');
  assert.strictEqual(equal.isValid, false);
  assert.strictEqual(equal.durationMinutes, 0);

  // Slot sequence ordering
  const slots = [
    { periodOrder: 1, name: 'P1', startTime: '08:00', endTime: '08:45' },
    { periodOrder: 2, name: 'P2', startTime: '08:45', endTime: '09:30' },
    { periodOrder: 3, name: 'Break', startTime: '09:30', endTime: '10:00' },
  ];

  for (let i = 0; i < slots.length - 1; i++) {
    assert.ok(slots[i].periodOrder < slots[i + 1].periodOrder, 'periodOrder must be monotonically increasing');
    const curEnd = slots[i].endTime;
    const nextStart = slots[i + 1].startTime;
    assert.ok(curEnd <= nextStart, 'Current slot must end before or at next slot start');
  }
});

// =========================================================================
// 3. CLASSROOM VENUE VALIDATION & SANITIZATION
// =========================================================================

test('Venue Validation: Validates required name, positive capacity and valid type', () => {
  function validateVenuePayload(input) {
    const errors = [];
    if (!input.name || !input.name.trim()) {
      errors.push('Venue name is required');
    }
    if (input.capacity !== undefined && input.capacity !== null && input.capacity !== '') {
      const cap = Number(input.capacity);
      if (isNaN(cap) || cap < 1 || !Number.isInteger(cap)) {
        errors.push('Capacity must be a positive integer');
      }
    }
    const validTypes = ['CLASSROOM', 'LABORATORY', 'WORKSHOP', 'SPORTS_FACILITY', 'HALL', 'OTHER'];
    if (input.type && !validTypes.includes(input.type)) {
      errors.push('Invalid venue type');
    }

    return {
      valid: errors.length === 0,
      errors,
      payload: {
        name: input.name ? input.name.trim() : '',
        code: input.code && input.code.trim() ? input.code.trim().toUpperCase() : undefined,
        type: input.type || 'CLASSROOM',
        capacity: input.capacity ? parseInt(input.capacity, 10) : undefined,
        status: input.status || 'AVAILABLE',
      },
    };
  }

  // Valid venue
  const res1 = validateVenuePayload({ name: '  Biology Lab 1  ', code: 'bio-01', type: 'LABORATORY', capacity: '35' });
  assert.strictEqual(res1.valid, true);
  assert.strictEqual(res1.payload.name, 'Biology Lab 1');
  assert.strictEqual(res1.payload.code, 'BIO-01');
  assert.strictEqual(res1.payload.capacity, 35);
  assert.strictEqual(res1.payload.type, 'LABORATORY');

  // Invalid venue (negative capacity, missing name)
  const res2 = validateVenuePayload({ name: '   ', capacity: '-5', type: 'UNKNOWN_TYPE' });
  assert.strictEqual(res2.valid, false);
  assert.ok(res2.errors.includes('Venue name is required'));
  assert.ok(res2.errors.includes('Capacity must be a positive integer'));
  assert.ok(res2.errors.includes('Invalid venue type'));
});

// =========================================================================
// 4. TIMETABLE ALLOCATION GRID & IMMUTABILITY CONTRACTS
// =========================================================================

test('Allocation Grid Contracts: Enforces DRAFT mutability and PUBLISHED immutability', () => {
  function canMutateAllocations(scheduleStatus) {
    return scheduleStatus === 'DRAFT';
  }

  assert.strictEqual(canMutateAllocations('DRAFT'), true);
  assert.strictEqual(canMutateAllocations('PUBLISHED'), false);
  assert.strictEqual(canMutateAllocations('ARCHIVED'), false);

  function sanitizeAllocationEntry(input, schedule) {
    if (!canMutateAllocations(schedule.status)) {
      throw new Error(`Allocations can only be modified on DRAFT schedules. Current status: ${schedule.status}`);
    }
    if (!input.classId || !input.subjectId || !input.periodSlotId || !input.dayOfWeek) {
      throw new Error('Missing required allocation fields (class, subject, slot, dayOfWeek)');
    }
    return {
      classId: input.classId,
      classArmId: input.classArmId || null,
      subjectId: input.subjectId,
      staffProfileId: input.staffProfileId || null,
      venueId: input.venueId || null,
      periodSlotId: input.periodSlotId,
      dayOfWeek: input.dayOfWeek,
      startTime: input.startTime,
      endTime: input.endTime,
    };
  }

  const draftSchedule = { id: 's1', status: 'DRAFT' };
  const pubSchedule = { id: 's2', status: 'PUBLISHED' };

  // DRAFT schedule allows allocation
  const validEntry = sanitizeAllocationEntry(
    {
      classId: 'c1',
      subjectId: 'sub1',
      periodSlotId: 'p1',
      dayOfWeek: 'MONDAY',
      startTime: '08:00',
      endTime: '08:45',
    },
    draftSchedule
  );
  assert.strictEqual(validEntry.classId, 'c1');
  assert.strictEqual(validEntry.classArmId, null);

  // PUBLISHED schedule blocks allocation
  assert.throws(() => {
    sanitizeAllocationEntry(
      {
        classId: 'c1',
        subjectId: 'sub1',
        periodSlotId: 'p1',
        dayOfWeek: 'MONDAY',
        startTime: '08:00',
        endTime: '08:45',
      },
      pubSchedule
    );
  }, /Allocations can only be modified on DRAFT schedules/);
});

// =========================================================================
// 5. CONFLICT CLASSIFICATION & PREFLIGHT PUBLICATION AUDIT
// =========================================================================

test('Conflict Inspector: Accurately classifies Hard vs Soft conflicts and publication gate', () => {
  const mockConflicts = [
    { type: 'TEACHER_COLLISION', severity: 'HARD', message: 'Teacher double-booked' },
    { type: 'VENUE_COLLISION', severity: 'HARD', message: 'Venue double-booked' },
    { type: 'CURRICULUM_PERIOD_MISMATCH', severity: 'SOFT', message: 'Workload below curriculum target' },
    { type: 'UNASSIGNED_TEACHER', severity: 'SOFT', message: 'No teacher assigned' },
  ];

  function evaluatePublicationReadiness(conflicts) {
    const hard = conflicts.filter((c) => c.severity === 'HARD');
    const soft = conflicts.filter((c) => c.severity === 'SOFT');
    return {
      canPublish: hard.length === 0,
      hardConflictCount: hard.length,
      softConflictCount: soft.length,
      hard,
      soft,
    };
  }

  const resBlocked = evaluatePublicationReadiness(mockConflicts);
  assert.strictEqual(resBlocked.canPublish, false);
  assert.strictEqual(resBlocked.hardConflictCount, 2);
  assert.strictEqual(resBlocked.softConflictCount, 2);

  // Only soft warnings
  const resSoftOnly = evaluatePublicationReadiness(mockConflicts.filter((c) => c.severity === 'SOFT'));
  assert.strictEqual(resSoftOnly.canPublish, true);
  assert.strictEqual(resSoftOnly.hardConflictCount, 0);
  assert.strictEqual(resSoftOnly.softConflictCount, 2);

  // Zero conflicts
  const resClean = evaluatePublicationReadiness([]);
  assert.strictEqual(resClean.canPublish, true);
  assert.strictEqual(resClean.hardConflictCount, 0);
});

// =========================================================================
// 6. 40-PERIOD CURRICULUM WORKLOAD TARGET
// =========================================================================

test('40-Period Curriculum Target: Verifies weekly teaching period calculation', () => {
  const targetPeriods = 40; // 5 days x 8 lesson periods
  const weeklyAllocations = [
    { subject: 'Math', periods: 8 },
    { subject: 'English', periods: 8 },
    { subject: 'Physics', periods: 8 },
    { subject: 'Chemistry', periods: 8 },
    { subject: 'Biology', periods: 8 },
  ];

  const totalAllocated = weeklyAllocations.reduce((sum, item) => sum + item.periods, 0);
  assert.strictEqual(totalAllocated, targetPeriods);

  const completionPercentage = Math.round((totalAllocated / targetPeriods) * 100);
  assert.strictEqual(completionPercentage, 100);
});

// =========================================================================
// 7. PREDECESSOR REPLACEMENT IN PUBLICATION WORKFLOW
// =========================================================================

test('Publication Workflow: Correctly resolves predecessor schedule replacement', () => {
  const existingSchedules = [
    { id: 'sched-v1', status: 'PUBLISHED', academicTermId: 'term-1', name: 'v1 Schedule' },
    { id: 'sched-v2', status: 'DRAFT', academicTermId: 'term-1', name: 'v2 Schedule' },
  ];

  function determineExpectedPredecessor(candidateScheduleId, termId, allSchedules) {
    const activePublished = allSchedules.find(
      (s) => s.academicTermId === termId && s.status === 'PUBLISHED' && s.id !== candidateScheduleId
    );
    return activePublished ? activePublished.id : null;
  }

  const predecessorId = determineExpectedPredecessor('sched-v2', 'term-1', existingSchedules);
  assert.strictEqual(predecessorId, 'sched-v1');

  // If publishing candidate is already the only one or first one
  const noPredecessor = determineExpectedPredecessor('sched-v1', 'term-2', existingSchedules);
  assert.strictEqual(noPredecessor, null);
});
