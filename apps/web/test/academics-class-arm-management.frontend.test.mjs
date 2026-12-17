import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { filterAcademicClassesAndArms, getArmCardContextPresentation } from '../src/lib/academics-filter.ts';

const webRoot = path.resolve(import.meta.dirname, '..');

test('Academics page defaults to hiding inactive/archived classes and arms, distinguishes archived cards, and restricts Reactivate', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/academics/page.tsx'), 'utf8');

  // Default hidden
  assert.ok(src.includes('useState<boolean>(false)'), 'showInactiveClasses must default to false');

  // Endpoints
  assert.ok(src.includes('api/v1/academics/classes/${editingClass.id}'));
  assert.ok(src.includes('api/v1/academics/arms/${editingArm.id}'));
  assert.ok(src.includes('api/v1/academics/classes/${deleteTarget.id}'));
  assert.ok(src.includes('api/v1/academics/arms/${deleteTarget.id}'));

  // Status badges, visual distinction & visibility toggle
  assert.ok(src.includes('toggle-inactive-classes'));
  assert.ok(src.includes('Show Inactive / Archived'));
  assert.ok(src.includes("1px dashed rgba(148, 163, 184, 0.42)"), 'Archived arm card must be visually distinguished');
  assert.ok(src.includes("(!a.status || a.status === 'ACTIVE')"), 'Reactivate must be restricted to non-ACTIVE arms');
  for (const status of ['ACTIVE', 'INACTIVE', 'ARCHIVED']) {
    assert.ok(src.includes(`value="${status}"`), `Missing status option ${status}`);
  }

  // Confirmation modal & dependency conflict alert
  assert.ok(src.includes('confirm-delete-class-arm-btn'));
  assert.ok(src.includes('Hard deletion is permitted only when no student enrollments'));
  assert.ok(src.includes('modal-error-alert'));
});

test('filterAcademicClassesAndArms hides INACTIVE/ARCHIVED by default and reveals them when toggled', () => {
  const sample = [
    {
      id: 'c1',
      name: 'SS 1',
      status: 'ACTIVE',
      arms: [
        { id: 'a1', name: 'Gold', status: 'ACTIVE', campusId: 'cmp1' },
        { id: 'a2', name: 'Diamond', status: 'ARCHIVED', campusId: 'cmp1' },
        { id: 'a3', name: 'Silver', status: 'INACTIVE', campusId: 'cmp1' },
      ],
    },
    {
      id: 'c2',
      name: 'Old Class',
      status: 'ARCHIVED',
      arms: [{ id: 'a4', name: 'A', status: 'ACTIVE', campusId: 'cmp1' }],
    },
  ];

  // Default (showInactiveClasses = false): only ACTIVE class and ACTIVE arm visible
  const defaultView = filterAcademicClassesAndArms(sample, 'ALL', null, false);
  assert.equal(defaultView.length, 1);
  assert.equal(defaultView[0].id, 'c1');
  assert.deepEqual(defaultView[0].arms.map((a) => a.id), ['a1']);
  assert.equal(defaultView[0].totalArmsCount, 3);

  // Toggled on (showInactiveClasses = true): all classes and arms revealed
  const expandedView = filterAcademicClassesAndArms(sample, 'ALL', null, true);
  assert.equal(expandedView.length, 2);
  assert.deepEqual(expandedView[0].arms.map((a) => a.id), ['a1', 'a2', 'a3']);
  assert.deepEqual(expandedView[1].arms.map((a) => a.id), ['a4']);
});

test('getArmCardContextPresentation preserves ACTIVE footer and removes (Active) from INACTIVE/ARCHIVED cards', () => {
  const active = getArmCardContextPresentation({
    armStatus: 'ACTIVE',
    contextYearName: '2026/2027',
    activeTermName: 'First Term',
    contextTermCount: 3,
  });
  assert.equal(active.isOperational, true);
  assert.equal(active.sessionBadgeText, '2026/2027');
  assert.equal(active.termBadgeText, 'First Term (Active)');
  assert.equal(active.termBadgeVariant, 'active-teal');
  assert.equal(active.statusNotice, null);

  const archived = getArmCardContextPresentation({
    armStatus: 'ARCHIVED',
    contextYearName: '2026/2027',
    activeTermName: 'First Term',
    contextTermCount: 3,
  });
  assert.equal(archived.isOperational, false);
  assert.equal(archived.sessionBadgeText, 'Context: 2026/2027');
  assert.equal(archived.termBadgeText, 'First Term');
  assert.equal(archived.termBadgeText.includes('(Active)'), false);
  assert.equal(archived.termBadgeVariant, 'muted');
  assert.equal(archived.statusNotice, 'Archived — Historical Reference Only');

  const inactive = getArmCardContextPresentation({
    armStatus: 'INACTIVE',
    contextYearName: '2026/2027',
    activeTermName: 'First Term',
    contextTermCount: 3,
  });
  assert.equal(inactive.isOperational, false);
  assert.equal(inactive.sessionBadgeText, 'Context: 2026/2027');
  assert.equal(inactive.termBadgeText, 'First Term');
  assert.equal(inactive.termBadgeText.includes('(Active)'), false);
  assert.equal(inactive.termBadgeVariant, 'muted');
  assert.equal(inactive.statusNotice, 'Inactive — Unavailable for New Use');
});
