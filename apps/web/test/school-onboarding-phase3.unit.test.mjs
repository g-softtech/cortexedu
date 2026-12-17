import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSchoolApplicationPayload } from '../src/components/platform/apply-form-helpers.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const applyPagePath = path.resolve(__dirname, '../src/app/apply/page.tsx');
const statusPagePath = path.resolve(__dirname, '../src/app/apply/status/page.tsx');
const activatePagePath = path.resolve(__dirname, '../src/app/activate/school-admin/page.tsx');
const loginPagePath = path.resolve(__dirname, '../src/app/login/page.tsx');
const panelPath = path.resolve(__dirname, '../src/components/platform/school-applications-panel.tsx');
const platformSchoolsPath = path.resolve(__dirname, '../src/app/dashboard/platform/schools/page.tsx');

const baseFormValues = {
  schoolName: 'Oakridge Academy',
  organizationName: 'Oakridge Trust',
  schoolType: 'COMBINED',
  primaryCampusName: 'Main Campus',
  estimatedStudentCount: '450',
  countryState: 'Lagos, Nigeria',
  websiteUrl: 'https://oakridge.test',
  applicantFirstName: 'Ada',
  applicantLastName: 'Okafor',
  applicantEmail: 'ada@oakridge.test',
  applicantPhone: '+2348011112222',
  applicantRoleTitle: 'Proprietor',
  applicantNotes: 'Launching in September',
  proposedAdminSameAsApplicant: false,
  proposedAdminFirstName: 'Chidi',
  proposedAdminLastName: 'Nwosu',
  proposedAdminEmail: 'chidi@oakridge.test',
  proposedAdminPhone: '+2348033334444',
  honeypot: '',
};

test('Phase 3 public /apply page selects separate administrator by default, renders radio selector and email guidance, and never expects rawToken', () => {
  const src = fs.readFileSync(applyPagePath, 'utf8');
  assert.match(src, /api\/v1\/public\/school-applications/);
  assert.match(src, /useState\(false\)/);
  assert.match(src, /id="apply-admin-mode-separate"/);
  assert.match(src, /id="apply-admin-mode-same"/);
  assert.match(src, /Nominate a separate initial School Administrator/);
  assert.match(src, /Use the applicant above as the initial School Administrator/);
  assert.match(src, /\{!proposedAdminSameAsApplicant && \(/);
  assert.match(src, /id="apply-admin-first"/);
  assert.match(src, /id="apply-admin-last"/);
  assert.match(src, /id="apply-admin-email"/);
  assert.match(src, /id="apply-admin-phone"/);
  assert.match(
    src,
    /If this email belongs to an existing SchoolOS account, the administrator may be asked to verify account ownership during activation\./
  );
  assert.match(src, /website_hp/);
  assert.doesNotMatch(src, /rawToken|oneTimeStatusLink/);
});

test('buildSchoolApplicationPayload builds separate administrator payload and validates required admin fields', () => {
  const payload = buildSchoolApplicationPayload(baseFormValues);
  assert.equal(payload.proposedAdminSameAsApplicant, false);
  assert.equal(payload.proposedAdminFirstName, 'Chidi');
  assert.equal(payload.proposedAdminLastName, 'Nwosu');
  assert.equal(payload.proposedAdminEmail, 'chidi@oakridge.test');
  assert.equal(payload.proposedAdminPhone, '+2348033334444');
  assert.equal(payload.estimatedStudentCount, 450);

  assert.throws(
    () =>
      buildSchoolApplicationPayload({
        ...baseFormValues,
        proposedAdminSameAsApplicant: false,
        proposedAdminEmail: '   ',
      }),
    /proposed initial School Administrator name and email/
  );
});

test('buildSchoolApplicationPayload omits stale separate admin fields when applicant-as-administrator is selected', () => {
  const payload = buildSchoolApplicationPayload({
    ...baseFormValues,
    proposedAdminSameAsApplicant: true,
    // Even if user previously typed values before switching radio option, they must not be submitted
    proposedAdminFirstName: 'Stale',
    proposedAdminLastName: 'Admin',
    proposedAdminEmail: 'stale@oakridge.test',
    proposedAdminPhone: '08099998888',
  });
  assert.equal(payload.proposedAdminSameAsApplicant, true);
  assert.equal(payload.proposedAdminFirstName, undefined);
  assert.equal(payload.proposedAdminLastName, undefined);
  assert.equal(payload.proposedAdminEmail, undefined);
  assert.equal(payload.proposedAdminPhone, undefined);
  assert.equal(payload.applicantEmail, 'ada@oakridge.test');
});

test('Phase 3 /apply/status page strips URL hash fragment and supports status, respond, and withdraw', () => {
  const src = fs.readFileSync(statusPagePath, 'utf8');
  assert.match(src, /history\.replaceState/);
  assert.match(src, /api\/v1\/public\/school-applications\/status/);
  assert.match(src, /api\/v1\/public\/school-applications\/respond/);
  assert.match(src, /api\/v1\/public\/school-applications\/withdraw/);
});

test('Phase 3 /activate/school-admin supports existing-user password verification without overwriting password', () => {
  const src = fs.readFileSync(activatePagePath, 'utf8');
  assert.match(src, /requiresExistingPasswordVerification/);
  assert.match(src, /Verify Ownership & Accept Appointment/);
  assert.match(src, /Existing SchoolOS Password/);
});

test('Phase 3 Super Admin UI and login links are wired cleanly', () => {
  const loginSrc = fs.readFileSync(loginPagePath, 'utf8');
  assert.match(loginSrc, /href="\/apply"/);
  assert.match(loginSrc, /href="\/apply\/status"/);

  const schoolsSrc = fs.readFileSync(platformSchoolsPath, 'utf8');
  assert.match(schoolsSrc, /SchoolApplicationsPanel/);
  assert.match(schoolsSrc, /School Applications/);

  const panelSrc = fs.readFileSync(panelPath, 'utf8');
  assert.match(panelSrc, /status-token\/reissue/);
  assert.match(panelSrc, /invitation\/reissue/);
  assert.match(panelSrc, /confirmExistingAdminAppointment/);
});
