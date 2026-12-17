import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { filterAcademicYearsAndTerms } from '../src/lib/academics-filter.ts';

const webRoot = path.resolve(import.meta.dirname, '..');

test('Academics page exposes Edit, Archive/Reactivate, Delete, confirmation modals, and current/archived guards for Years & Terms', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/academics/page.tsx'), 'utf8');

  // Filter toggle & default false
  assert.ok(src.includes('toggle-inactive-sessions'));
  assert.ok(src.includes('const [showInactiveSessions, setShowInactiveSessions] = useState<boolean>(false);'));

  // Endpoints
  assert.ok(src.includes('api/v1/academics/years/${editingYear.id}'));
  assert.ok(src.includes('api/v1/academics/terms/${editingTerm.id}'));
  assert.ok(src.includes('api/v1/academics/years/${archiveTarget.id}'));
  assert.ok(src.includes('api/v1/academics/terms/${archiveTarget.id}'));
  assert.ok(src.includes('api/v1/academics/years/${deleteTarget.id}'));
  assert.ok(src.includes('api/v1/academics/terms/${deleteTarget.id}'));

  // Action buttons & confirmation modals
  assert.ok(src.includes('edit-year-btn-${y.code}'));
  assert.ok(src.includes('archive-year-btn-${y.code}'));
  assert.ok(src.includes('reactivate-year-btn-${y.code}'));
  assert.ok(src.includes('delete-year-btn-${y.code}'));

  assert.ok(src.includes('edit-term-btn-${t.code}'));
  assert.ok(src.includes('archive-term-btn-${t.code}'));
  assert.ok(src.includes('reactivate-term-btn-${t.code}'));
  assert.ok(src.includes('delete-term-btn-${t.code}'));

  assert.ok(src.includes('save-edit-year-btn'));
  assert.ok(src.includes('save-edit-term-btn'));
  assert.ok(src.includes('confirm-archive-session-term-btn'));
  assert.ok(src.includes('confirm-delete-class-arm-btn'));

  // Guards for current and archived items
  assert.ok(src.includes('{!y.isCurrent && !isYearArchived && ('));
  assert.ok(src.includes('{!t.isCurrent && !isTermArchived && !isYearArchived && ('));
  assert.ok(src.includes('disabled={Boolean(y.isCurrent)}'));
  assert.ok(src.includes('disabled={Boolean(t.isCurrent)}'));
});

test('filterAcademicYearsAndTerms hides INACTIVE/ARCHIVED sessions and terms by default and reveals them when toggled', () => {
  const sample = [
    {
      id: 'y1',
      name: '2026/2027',
      status: 'ACTIVE',
      terms: [
        { id: 't1', name: 'First Term', status: 'ACTIVE' },
        { id: 't2', name: 'Archived Term', status: 'ARCHIVED' },
        { id: 't3', name: 'Inactive Term', status: 'INACTIVE' },
      ],
    },
    {
      id: 'y2',
      name: '2024/2025',
      status: 'ARCHIVED',
      terms: [{ id: 't4', name: 'Old Term', status: 'ARCHIVED' }],
    },
  ];

  const hidden = filterAcademicYearsAndTerms(sample, false);
  assert.equal(hidden.length, 1);
  assert.equal(hidden[0].id, 'y1');
  assert.deepEqual(hidden[0].terms.map((t) => t.id), ['t1']);

  const shown = filterAcademicYearsAndTerms(sample, true);
  assert.equal(shown.length, 2);
  assert.equal(shown[0].terms.length, 3);
  assert.equal(shown[1].terms.length, 1);
});
