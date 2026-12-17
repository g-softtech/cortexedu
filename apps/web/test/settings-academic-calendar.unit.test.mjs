import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getActiveAcademicCalendarDisplay } from '../src/components/settings/academic-calendar-display.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const settingsPagePath = path.resolve(__dirname, '../src/app/dashboard/settings/page.tsx');

test('Unconfigured academic session shows Not Configured for year, term, and status', () => {
  const empty = getActiveAcademicCalendarDisplay({
    sessionName: '',
    termName: '',
    hasActiveSession: false,
    hasActiveTerm: false,
  });
  assert.deepEqual(empty, {
    yearLabel: 'Not Configured',
    termLabel: 'Not Configured',
    statusLabel: 'Not Configured',
    statusColor: '#94A3B8',
  });

  const missing = getActiveAcademicCalendarDisplay(null);
  assert.equal(missing.yearLabel, 'Not Configured');
  assert.equal(missing.termLabel, 'Not Configured');
  assert.equal(missing.statusLabel, 'Not Configured');
});

test('Session without active term shows No Active Term partial status', () => {
  const partial = getActiveAcademicCalendarDisplay({
    sessionName: '2026/2027',
    termName: '',
    hasActiveSession: true,
    hasActiveTerm: false,
  });
  assert.deepEqual(partial, {
    yearLabel: '2026/2027',
    termLabel: 'Not Configured',
    statusLabel: 'No Active Term',
    statusColor: '#FCD34D',
  });
});

test('Active session and active term show Active status', () => {
  const active = getActiveAcademicCalendarDisplay({
    sessionName: '2026/2027',
    termName: 'First Term',
    hasActiveSession: true,
    hasActiveTerm: true,
  });
  assert.deepEqual(active, {
    yearLabel: '2026/2027',
    termLabel: 'First Term',
    statusLabel: 'Active',
    statusColor: '#34D399',
  });
});

test('School Settings page uses getActiveAcademicCalendarDisplay and contains no hardcoded 2026/2027 or Second Term fallbacks', () => {
  const src = fs.readFileSync(settingsPagePath, 'utf8');
  assert.match(src, /getActiveAcademicCalendarDisplay\(academicSession\)/);
  assert.doesNotMatch(src, /'2026\/2027'/);
  assert.doesNotMatch(src, /'Second Term'/);
});
