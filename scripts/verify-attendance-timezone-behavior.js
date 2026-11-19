/**
 * Dedicated Timezone Behavior & Invariant Audit Script for Attendance & Dashboard
 * Tests:
 * 1. Normal attendance dates (midday)
 * 2. Near midnight in a simulated local timezone (e.g., Africa/Lagos UTC+1, or US/Eastern UTC-5)
 * 3. UTC vs School-Local Date Difference simulation
 * 4. Date-only input (YYYY-MM-DD) parsing and round-trip JSON serialization
 * 5. Dashboard KPI 'today' date consistency across timezone boundaries
 */

const assert = require('assert');
const { AttendanceRosterService } = require('../apps/api/dist/modules/attendance/services/attendance-roster.service.js');

async function testTimezoneBehavior() {
  console.log('=== Attendance & Dashboard Timezone Verification ===\n');
  const rosterService = new AttendanceRosterService();

  // Test 1: Normal attendance date (calendar date string YYYY-MM-DD)
  console.log('Test 1: Normal calendar date string parsing');
  const normalDateStr = '2026-11-19';
  const parsedNormal = rosterService.normalizeDate(normalDateStr);
  assert.strictEqual(parsedNormal.toISOString(), '2026-11-19T00:00:00.000Z');
  assert.strictEqual(parsedNormal.getUTCFullYear(), 2026);
  assert.strictEqual(parsedNormal.getUTCMonth(), 10); // November (0-indexed)
  assert.strictEqual(parsedNormal.getUTCDate(), 19);
  console.log('  ✓ Normal date parsed to exact UTC midnight: 2026-11-19T00:00:00.000Z');

  // Test 2: Near-midnight request in school timezone
  // Scenario: School is in Lagos (UTC+1). At 23:45 WAT on 2026-11-19, UTC is 22:45 on 2026-11-19 (same day).
  // At 00:15 WAT on 2026-11-20, UTC is 23:15 on 2026-11-19 (different day!).
  console.log('\nTest 2: Near midnight request in school local time vs UTC');
  const watNearMidnightLocal = new Date('2026-11-20T00:15:00+01:00'); // 15 mins after midnight in Lagos
  // UTC time corresponding to this moment:
  const utcEquivalentIso = watNearMidnightLocal.toISOString(); // "2026-11-19T23:15:00.000Z"
  console.log(`  Local time: 2026-11-20 00:15:00+01:00 -> UTC time: ${utcEquivalentIso}`);

  // If client submits calendar string "2026-11-20"
  const parsedFromCalendarInput = rosterService.normalizeDate('2026-11-20');
  assert.strictEqual(parsedFromCalendarInput.toISOString(), '2026-11-20T00:00:00.000Z');
  console.log('  ✓ User calendar date string "2026-11-20" normalized correctly to 2026-11-20T00:00:00.000Z');

  // If client passes Date object created from local timestamp near midnight:
  const parsedFromDateObj = rosterService.normalizeDate(watNearMidnightLocal);
  // Notice: watNearMidnightLocal in UTC has getUTCDate() === 19!
  console.log(`  * Warning/Observation: If a Date object (not string) is passed, getUTCDate() yields day ${parsedFromDateObj.getUTCDate()} (UTC day 19, not local day 20).`);
  assert.strictEqual(parsedFromDateObj.getUTCDate(), 19);

  // Test 3: UTC and School-Local Dates that differ
  console.log('\nTest 3: UTC vs Local Date Discrepancy');
  // At 11:30 PM (23:30) on Nov 19 in UTC-5 (e.g., US Eastern), UTC is already Nov 20 04:30.
  const usEasternLateNight = new Date('2026-11-19T23:30:00-05:00');
  console.log(`  Local time: 2026-11-19 23:30:00-05:00 -> UTC time: ${usEasternLateNight.toISOString()}`);
  assert.strictEqual(usEasternLateNight.toISOString().split('T')[0], '2026-11-20'); // In UTC, it's Nov 20!

  // Test 4: Date-only input and round-trip serialization
  console.log('\nTest 4: Date-only input and round-trip serialization');
  const inputStr = '2026-11-19';
  const normalized = rosterService.normalizeDate(inputStr);
  const serializedJson = JSON.stringify({ date: normalized });
  const deserialized = JSON.parse(serializedJson);
  // Client extraction using string slice / startsWith:
  const extractedDate = deserialized.date.split('T')[0];
  assert.strictEqual(extractedDate, inputStr);
  console.log(`  ✓ Round-trip preserved via ISO string split: ${extractedDate} === ${inputStr}`);

  // Test 5: Dashboard KPI date consistency
  console.log('\nTest 5: Dashboard KPI Date Calculation Consistency');
  // In portal-access.service.ts line 1722:
  // const now = new Date();
  // const todayDateOnly = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const simulatedServerNow = new Date('2026-11-19T23:30:00.000Z'); // 11:30 PM UTC
  const dashboardToday = new Date(Date.UTC(simulatedServerNow.getUTCFullYear(), simulatedServerNow.getUTCMonth(), simulatedServerNow.getUTCDate()));
  assert.strictEqual(dashboardToday.toISOString(), '2026-11-19T00:00:00.000Z');
  console.log(`  Dashboard server-side 'today' date at 23:30Z evaluates to: ${dashboardToday.toISOString().split('T')[0]}`);

  // At 00:01Z on Nov 20:
  const simulatedServerNextDay = new Date('2026-11-20T00:01:00.000Z');
  const dashboardNextDay = new Date(Date.UTC(simulatedServerNextDay.getUTCFullYear(), simulatedServerNextDay.getUTCMonth(), simulatedServerNextDay.getUTCDate()));
  assert.strictEqual(dashboardNextDay.toISOString(), '2026-11-20T00:00:00.000Z');
  console.log(`  Dashboard server-side 'today' date at 00:01Z evaluates to: ${dashboardNextDay.toISOString().split('T')[0]}`);

  console.log('\n=== All Timezone Behavior Checks Completed Successfully ===');
}

testTimezoneBehavior().catch((err) => {
  console.error('Timezone test failure:', err);
  process.exit(1);
});
