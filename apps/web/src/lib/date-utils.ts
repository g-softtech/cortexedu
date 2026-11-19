/**
 * Strict Gregorian Calendar Date Utilities for Portal Workspaces
 *
 * Enforces:
 * 1. Exact YYYY-MM-DD string format.
 * 2. Real Gregorian calendar date validity (verifies parsed year, month, and day
 *    round-trip cleanly without rolling over invalid days such as 2026-02-29 or 2026-04-31).
 */

export function isValidGregorianDate(dateStr: string | null | undefined): boolean {
  if (!dateStr || typeof dateStr !== 'string') {
    return false;
  }
  // 1. Strict YYYY-MM-DD pattern
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }

  const parts = dateStr.split('-');
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);

  // Month: 1-12, Day: 1-31, Year: 1000-9999
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  // 2. Exact round-trip verification using Date.UTC
  // In JavaScript, Date.UTC(2026, 1, 29) rolls over to 2026-03-01.
  // Checking that UTC year, month, and day match the input components catches all invalid dates.
  const dateObj = new Date(Date.UTC(year, month - 1, day));
  return (
    dateObj.getUTCFullYear() === year &&
    dateObj.getUTCMonth() === month - 1 &&
    dateObj.getUTCDate() === day
  );
}
