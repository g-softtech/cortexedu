import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const switcherLibPath = path.resolve(__dirname, '../src/lib/portal-school-switcher.ts');
const headerPath = path.resolve(__dirname, '../src/components/portal/portal-header.tsx');
const contextPath = path.resolve(__dirname, '../src/context/portal-context.tsx');
const cssPath = path.resolve(__dirname, '../src/styles/portal.css');

// Load TypeScript helper via node --experimental-strip-types
const {
  createLatestRequestGuard,
  deriveAuthorizedSchools,
  filterExperiencesForSchool,
  resolveSchoolSwitchTarget,
  readPreferredSchoolId,
  writePreferredSchoolId,
  clearPreferredSchoolId,
  resolvePreferredSchoolId,
} = await import(pathToFileURL(switcherLibPath).href);

test('Portal school switcher derives authorized schools, scopes roles per school, and validates preferences', () => {
  const experiences = [
    { role: 'GUARDIAN', schoolId: 'school-a', schoolName: 'SOAT Academy', schoolCode: 'SOAT', tenantId: 't1', isAvailable: true },
    { role: 'TEACHER', schoolId: 'school-a', schoolName: 'SOAT Academy', schoolCode: 'SOAT', tenantId: 't1', isAvailable: true },
    { role: 'TEACHER', schoolId: 'school-b', schoolName: 'SOTA Academy', schoolCode: 'SOTA', tenantId: 't2', isAvailable: true },
  ];

  // 1. Single-school deduplication
  const singleSchool = deriveAuthorizedSchools(experiences.slice(0, 2));
  assert.equal(singleSchool.length, 1);
  assert.equal(singleSchool[0].schoolId, 'school-a');

  // 2. Multi-school deduplication
  const multiSchools = deriveAuthorizedSchools(experiences);
  assert.deepEqual(
    multiSchools.map((s) => s.schoolId),
    ['school-a', 'school-b'],
  );

  // 3. Role switcher shows only roles available in the currently selected school
  const rolesInB = filterExperiencesForSchool(experiences, 'school-b');
  assert.deepEqual(
    rolesInB.map((r) => r.role),
    ['TEACHER'],
  );

  // 4. Destination role resolution preserves matching role or clears invalid roleOverride
  assert.deepEqual(resolveSchoolSwitchTarget(experiences, 'school-b', 'TEACHER'), {
    isAuthorized: true,
    roleOverride: 'TEACHER',
  });
  assert.deepEqual(resolveSchoolSwitchTarget(experiences, 'school-b', 'GUARDIAN'), {
    isAuthorized: true,
    roleOverride: undefined,
  });
  assert.deepEqual(resolveSchoolSwitchTarget(experiences, 'school-c', 'TEACHER'), {
    isAuthorized: false,
  });

  // 5. Persisted preference is rejected when stale/unauthorized
  const map = new Map();
  const fakeStorage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
  writePreferredSchoolId(fakeStorage, 'user-1', 'school-b');
  assert.equal(readPreferredSchoolId(fakeStorage, 'user-1'), 'school-b');
  assert.equal(resolvePreferredSchoolId(experiences, 'school-b'), 'school-b');
  assert.equal(resolvePreferredSchoolId(experiences, 'school-revoked'), undefined);
  clearPreferredSchoolId(fakeStorage, 'user-1');
  assert.equal(readPreferredSchoolId(fakeStorage, 'user-1'), undefined);
});

test('PortalHeader retains static school badge for single-school users and renders accessible multi-school switcher', () => {
  const headerSource = fs.readFileSync(headerPath, 'utf8');
  const cssSource = fs.readFileSync(cssPath, 'utf8');
  assert.match(headerSource, /hasMultipleSchools\s*\?/);
  assert.match(headerSource, /className="header-school-badge hide-mobile"/);
  assert.match(headerSource, /className="header-school-switcher-wrapper"/);
  assert.doesNotMatch(headerSource, /className="header-school-switcher-wrapper hide-mobile"/);
  assert.match(headerSource, /id="school-switcher-btn"/);
  assert.match(headerSource, /className="school-switch-pill">Switch \(\{authorizedSchools\.length\}\)</);
  assert.match(headerSource, /filterExperiencesForSchool\(availableExperiences,\s*activeSchoolId\)/);
  assert.match(cssSource, /\.header-school-switcher-btn \.school-name/);
  assert.match(cssSource, /\.header-school-switcher-btn \.term-badge/);
  assert.match(cssSource, /\.header-dropdown-menu\.school-dropdown\s*\{[^}]*left:\s*0;[^}]*right:\s*auto;/s);
});

test('Monotonic request-sequence guard ignores stale out-of-order success and failure responses', async () => {
  const guard = createLatestRequestGuard();
  const state = {
    activeSchoolId: 'school-a',
    activeRole: 'GUARDIAN',
    isLoading: false,
    error: null,
  };

  function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  async function runGuardedFetch(fetcher) {
    const requestId = guard.next();
    state.isLoading = true;
    state.error = null;
    try {
      const result = await fetcher();
      if (!guard.isCurrent(requestId)) return null;
      state.activeSchoolId = result.schoolId;
      state.activeRole = result.role;
      return result.role;
    } catch (err) {
      if (!guard.isCurrent(requestId)) return null;
      state.error = err.message;
      return null;
    } finally {
      if (guard.isCurrent(requestId)) {
        state.isLoading = false;
      }
    }
  }

  // Case 1: School B starts first (delayed success), School C starts second and finishes first
  const reqB = deferred();
  const reqC = deferred();
  const pB = runGuardedFetch(() => reqB.promise);
  const pC = runGuardedFetch(() => reqC.promise);

  assert.equal(state.isLoading, true);
  reqC.resolve({ schoolId: 'school-c', role: 'TEACHER' });
  const roleC = await pC;
  assert.equal(roleC, 'TEACHER');
  assert.equal(state.activeSchoolId, 'school-c');
  assert.equal(state.activeRole, 'TEACHER');
  assert.equal(state.isLoading, false);

  // Delayed School B completes last -> must NOT overwrite School C or role
  reqB.resolve({ schoolId: 'school-b', role: 'GUARDIAN' });
  const roleB = await pB;
  assert.equal(roleB, null);
  assert.equal(state.activeSchoolId, 'school-c');
  assert.equal(state.activeRole, 'TEACHER');
  assert.equal(state.error, null);
  assert.equal(state.isLoading, false);

  // Case 2: Stale failing request completing after a newer request must NOT set error or clear newer loading
  const reqSlowFail = deferred();
  const reqFastOk = deferred();
  const pFail = runGuardedFetch(() => reqSlowFail.promise);
  const pOk = runGuardedFetch(() => reqFastOk.promise);

  reqFastOk.resolve({ schoolId: 'school-c', role: 'STUDENT' });
  await pOk;
  assert.equal(state.activeSchoolId, 'school-c');
  assert.equal(state.activeRole, 'STUDENT');
  assert.equal(state.isLoading, false);

  reqSlowFail.reject(new Error('Stale network failure'));
  await pFail;
  assert.equal(state.activeSchoolId, 'school-c');
  assert.equal(state.activeRole, 'STUDENT');
  assert.equal(state.error, null);
  assert.equal(state.isLoading, false);

  // Verify PortalContext wires createLatestRequestGuard in try, catch, and finally
  const contextSource = fs.readFileSync(contextPath, 'utf8');
  assert.match(contextSource, /createLatestRequestGuard/);
  assert.match(contextSource, /requestGuardRef\.current\.isCurrent\(requestId\)/);
});
