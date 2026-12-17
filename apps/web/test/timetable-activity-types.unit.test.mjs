import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const webRoot = path.resolve('apps/web/src/components/timetable');

test('BellScheduleManager exposes Manage Activities modal and custom activity selector optgroup', () => {
  const src = fs.readFileSync(path.join(webRoot, 'BellScheduleManager.tsx'), 'utf8');
  assert.ok(src.includes('manage-activities-btn'));
  assert.ok(src.includes('Manage School Activities'));
  assert.ok(src.includes('School Custom Activities'));
  assert.ok(src.includes('custom:${act.id}'));
  assert.ok(src.includes('slot.activityType?.name || SLOT_TYPE_LABELS[slot.slotType]'));
});

test('TimetableGridEditor and PublishedTimetableView render custom activity names', () => {
  const gridSrc = fs.readFileSync(path.join(webRoot, 'TimetableGridEditor.tsx'), 'utf8');
  assert.ok(gridSrc.includes('slot.activityType?.name || SLOT_TYPE_LABELS[slot.slotType]'));
  assert.ok(gridSrc.includes('slot.activityType?.name ?'));

  const pubSrc = fs.readFileSync(path.join(webRoot, 'PublishedTimetableView.tsx'), 'utf8');
  assert.ok(pubSrc.includes('activityName: e.periodSlot.activityType?.name || null'));
  assert.ok(pubSrc.includes('{slot.activityName &&'));
});

test('timetable-api and timetable-types include activity type endpoints and PeriodSlotItem fields', () => {
  const apiSrc = fs.readFileSync(path.join(webRoot, 'timetable-api.ts'), 'utf8');
  assert.ok(apiSrc.includes('/api/v1/timetable/activity-types'));
  assert.ok(apiSrc.includes('createActivityType'));
  assert.ok(apiSrc.includes('deactivateActivityType'));

  const typesSrc = fs.readFileSync(path.join(webRoot, 'timetable-types.ts'), 'utf8');
  assert.ok(typesSrc.includes('export interface TimetableActivityTypeItem'));
  assert.ok(typesSrc.includes('activityTypeId?: string | null'));
});
