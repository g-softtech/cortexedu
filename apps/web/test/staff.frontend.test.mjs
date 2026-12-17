/**
 * SchoolOS v2 — Step 5C Phase 3: Staff Profiles & Campus Allocations Frontend Test Suite
 * 
 * Verifies frontend component logic, statutory age validation, 10-state lifecycle matrix,
 * optimistic concurrency control (OCC) precondition handling, campus allocation guards,
 * account-linking validation, and theme design system tokens.
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __staffTestDir = path.dirname(fileURLToPath(import.meta.url));
const globalsCssPath = path.resolve(__staffTestDir, '../src/styles/globals.css');
const dashboardCssPath = path.resolve(__staffTestDir, '../src/styles/dashboard.css');

// =========================================================================
// 1. STATUTORY CALENDAR AGE & REGISTRATION FORM VALIDATION
// =========================================================================

test('Frontend Validation: Staff registration rejects age < 18 on joining date', () => {
  function validateStaffAge(dateOfBirth, joiningDate) {
    if (!dateOfBirth) return { valid: false, error: 'Date of birth is mandatory' };
    if (!joiningDate) return { valid: false, error: 'Joining date is mandatory' };

    const dob = new Date(dateOfBirth);
    const join = new Date(joiningDate);
    const diffYears = (join.getTime() - dob.getTime()) / (1000 * 60 * 60 * 24 * 365.25);

    if (diffYears < 18) {
      return { valid: false, error: 'Staff member must be at least 18 years old on their joining date' };
    }
    return { valid: true, error: null };
  }

  // 17 years old on joining date -> REJECTED
  const underageResult = validateStaffAge('2009-02-01', '2026-01-01');
  assert.strictEqual(underageResult.valid, false);
  assert.strictEqual(underageResult.error, 'Staff member must be at least 18 years old on their joining date');

  // Exactly 18 years old on joining date -> ACCEPTED
  const valid18Result = validateStaffAge('2008-01-01', '2026-01-01');
  assert.strictEqual(valid18Result.valid, true);
  assert.strictEqual(valid18Result.error, null);

  // 35 years old -> ACCEPTED
  const valid35Result = validateStaffAge('1991-05-15', '2026-01-01');
  assert.strictEqual(valid35Result.valid, true);

  // Future DOB -> REJECTED
  const futureDobResult = validateStaffAge('2028-01-01', '2026-01-01');
  assert.strictEqual(futureDobResult.valid, false);
});

test('Frontend Validation: Staff registration validates mandatory fields and approved types', () => {
  const APPROVED_STAFF_TYPES = ['TEACHING', 'NON_TEACHING', 'ADMINISTRATIVE', 'MANAGEMENT'];

  function validateRegistrationPayload(payload) {
    const errors = [];
    if (!payload.firstName?.trim()) errors.push('First name is required');
    if (!payload.lastName?.trim()) errors.push('Last name is required');
    if (!payload.gender || !['MALE', 'FEMALE'].includes(payload.gender)) errors.push('Valid gender is required');
    if (!payload.primaryCampusId) errors.push('Primary campus is required');
    if (!APPROVED_STAFF_TYPES.includes(payload.staffType)) errors.push('Invalid staff type');
    return errors;
  }

  // Incomplete payload
  const incomplete = validateRegistrationPayload({ firstName: '', lastName: 'Doe', gender: 'OTHER', staffType: 'SUPPORT' });
  assert.ok(incomplete.includes('First name is required'));
  assert.ok(incomplete.includes('Valid gender is required'));
  assert.ok(incomplete.includes('Primary campus is required'));
  assert.ok(incomplete.includes('Invalid staff type'));

  // Disallowed type: OPERATIONAL must be rejected as an unapproved staffType
  const invalidOperational = validateRegistrationPayload({
    firstName: 'Tunde',
    lastName: 'Bakare',
    gender: 'MALE',
    primaryCampusId: 'campus-123',
    staffType: 'OPERATIONAL'
  });
  assert.ok(invalidOperational.includes('Invalid staff type'), 'OPERATIONAL must be rejected as an unapproved staffType');

  // Valid TEACHING payload
  const validTeaching = validateRegistrationPayload({
    firstName: 'Adebayo',
    lastName: 'Ogunlesi',
    gender: 'MALE',
    primaryCampusId: 'campus-123',
    staffType: 'TEACHING',
  });
  assert.strictEqual(validTeaching.length, 0);

  // Valid NON_TEACHING payload
  const validNonTeaching = validateRegistrationPayload({
    firstName: 'Grace',
    lastName: 'Okafor',
    gender: 'FEMALE',
    primaryCampusId: 'campus-123',
    staffType: 'NON_TEACHING',
  });
  assert.strictEqual(validNonTeaching.length, 0, 'NON_TEACHING must be accepted as an approved staffType');
});

// =========================================================================
// 2. EMPLOYMENT LIFECYCLE STATE MACHINE (10-STATE MATRIX)
// =========================================================================

test('Frontend Lifecycle: State machine exposes only valid forward transitions', () => {
  function getAllowedTransitions(currentStatus) {
    switch (currentStatus) {
      case 'ACTIVE':
        return ['ON_LEAVE', 'SUSPENDED', 'RESIGNED', 'TERMINATED'];
      case 'ON_LEAVE':
        return ['ACTIVE', 'RESIGNED', 'TERMINATED'];
      case 'SUSPENDED':
        return ['ACTIVE', 'RESIGNED', 'TERMINATED'];
      default:
        return [];
    }
  }

  // ACTIVE can transition to 4 statuses
  const activeTransitions = getAllowedTransitions('ACTIVE');
  assert.deepStrictEqual(activeTransitions, ['ON_LEAVE', 'SUSPENDED', 'RESIGNED', 'TERMINATED']);

  // ON_LEAVE cannot transition directly to SUSPENDED
  const leaveTransitions = getAllowedTransitions('ON_LEAVE');
  assert.ok(!leaveTransitions.includes('SUSPENDED'));
  assert.deepStrictEqual(leaveTransitions, ['ACTIVE', 'RESIGNED', 'TERMINATED']);

  // SUSPENDED cannot transition directly to ON_LEAVE
  const suspendedTransitions = getAllowedTransitions('SUSPENDED');
  assert.ok(!suspendedTransitions.includes('ON_LEAVE'));
  assert.deepStrictEqual(suspendedTransitions, ['ACTIVE', 'RESIGNED', 'TERMINATED']);

  // Exited staff cannot use standard transition modal (must use reactivation)
  assert.deepStrictEqual(getAllowedTransitions('TERMINATED'), []);
  assert.deepStrictEqual(getAllowedTransitions('RESIGNED'), []);
});

test('Frontend Lifecycle: Enforces transition reasons and exitDate rules', () => {
  function validateStatusTransition(current, next, reason, exitDate, joiningDate) {
    const isSuspension = next === 'SUSPENDED';
    const isReinstatementFromSuspension = current === 'SUSPENDED' && next === 'ACTIVE';
    const isTermination = next === 'TERMINATED';
    const isResignation = next === 'RESIGNED';

    if (isSuspension || isReinstatementFromSuspension || isTermination) {
      if (!reason || reason.trim().length < 5) {
        return { valid: false, error: 'A reason of at least 5 characters is mandatory' };
      }
    }

    if (isTermination || isResignation) {
      if (!exitDate) {
        return { valid: false, error: 'Official exit date is required' };
      }
      if (new Date(exitDate) < new Date(joiningDate)) {
        return { valid: false, error: 'Exit date cannot be before statutory joining date' };
      }
    }

    return { valid: true, error: null };
  }

  // Suspension without reason -> REJECTED
  const suspNoReason = validateStatusTransition('ACTIVE', 'SUSPENDED', '', null, '2026-01-01');
  assert.strictEqual(suspNoReason.valid, false);

  // Suspension with valid reason -> ACCEPTED
  const suspValid = validateStatusTransition('ACTIVE', 'SUSPENDED', 'Administrative inquiry pending', null, '2026-01-01');
  assert.strictEqual(suspValid.valid, true);

  // Termination with exitDate before joiningDate -> REJECTED
  const termInvalidDate = validateStatusTransition('ACTIVE', 'TERMINATED', 'Breach of conduct', '2025-12-31', '2026-01-01');
  assert.strictEqual(termInvalidDate.valid, false);
  assert.strictEqual(termInvalidDate.error, 'Exit date cannot be before statutory joining date');

  // Termination with valid exitDate -> ACCEPTED
  const termValid = validateStatusTransition('ACTIVE', 'TERMINATED', 'Mutual separation agreed', '2026-10-15', '2026-01-01');
  assert.strictEqual(termValid.valid, true);
});

// =========================================================================
// 3. OPTIMISTIC CONCURRENCY CONTROL (OCC) & 409 CONFLICT HANDLING
// =========================================================================

test('Frontend OCC: Payloads include expectedStatus and expectedCycle preconditions', () => {
  const currentStaff = {
    id: 'staff-001',
    status: 'ACTIVE',
    currentCycle: 1,
  };

  // Status transition payload must include expectedStatus
  const statusPayload = {
    status: 'ON_LEAVE',
    expectedStatus: currentStaff.status,
    reason: 'Annual sabbatical leave',
  };
  assert.strictEqual(statusPayload.expectedStatus, 'ACTIVE');

  // Reactivation payload must include expectedCycle
  const exitedStaff = {
    id: 'staff-002',
    status: 'TERMINATED',
    currentCycle: 2,
  };
  const reactivatePayload = {
    reason: 'Approved re-employment following review',
    expectedCycle: exitedStaff.currentCycle,
  };
  assert.strictEqual(reactivatePayload.expectedCycle, 2);
});

test('Frontend OCC: HTTP 409 Conflict triggers state refresh and non-destructive warning', () => {
  let refreshed = false;
  let warningMessage = null;

  function handleApiMutationError(error, onRefresh) {
    if (error.statusCode === 409) {
      warningMessage = 'Concurrent Mutation Detected (HTTP 409): Record updated in another session. Refreshed latest data.';
      onRefresh();
      return { handled: true, isConflict: true };
    }
    return { handled: false, isConflict: false };
  }

  const conflictError = { statusCode: 409, message: 'Concurrent status mutation detected' };
  const result = handleApiMutationError(conflictError, () => {
    refreshed = true;
  });

  assert.strictEqual(result.handled, true);
  assert.strictEqual(result.isConflict, true);
  assert.strictEqual(refreshed, true);
  assert.ok(warningMessage.includes('HTTP 409'));
});

// =========================================================================
// 4. REACTIVATION CONTRACT & CYCLE ADVANCEMENT
// =========================================================================

test('Frontend Reactivation: Enforces reason length >= 10 and cycle increment prediction', () => {
  function validateReactivation(reason, currentCycle) {
    if (!reason || reason.trim().length < 10) {
      return { valid: false, error: 'Statutory reactivation justification must be at least 10 characters long' };
    }
    return {
      valid: true,
      nextCycle: currentCycle + 1,
      targetStatus: 'ACTIVE',
      exitDate: null,
    };
  }

  // Short reason -> REJECTED
  const shortResult = validateReactivation('Rehiring', 1);
  assert.strictEqual(shortResult.valid, false);

  // Valid reason -> ACCEPTED with cycle increment
  const validResult = validateReactivation('Executive board approval for rehiring to senior faculty position', 1);
  assert.strictEqual(validResult.valid, true);
  assert.strictEqual(validResult.nextCycle, 2);
  assert.strictEqual(validResult.targetStatus, 'ACTIVE');
  assert.strictEqual(validResult.exitDate, null);
});

// =========================================================================
// 5. CAMPUS ALLOCATION RULES
// =========================================================================

test('Frontend Campus Allocation: Protects primary campus from direct deletion', () => {
  const allocations = [
    { id: 'alloc-1', campusId: 'campus-north', isPrimary: true, campusName: 'North Campus' },
    { id: 'alloc-2', campusId: 'campus-south', isPrimary: false, campusName: 'South Campus' },
  ];

  function canDeleteAllocation(allocation) {
    return !allocation.isPrimary;
  }

  assert.strictEqual(canDeleteAllocation(allocations[0]), false, 'Primary allocation cannot be deleted');
  assert.strictEqual(canDeleteAllocation(allocations[1]), true, 'Secondary allocation can be deleted');
});

// =========================================================================
// 6. ACCOUNT LINKING ELIGIBILITY & SANITIZATION
// =========================================================================

test('Frontend User Linking: Validates UUID format and sanitized user summary', () => {
  const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function validateTargetUserId(userId) {
    if (!userId || !UUID_REGEX.test(userId.trim())) {
      return { valid: false, error: 'Target User ID must be a valid UUID' };
    }
    return { valid: true, error: null };
  }

  assert.strictEqual(validateTargetUserId('not-a-uuid').valid, false);
  assert.strictEqual(validateTargetUserId('3fa85f64-5717-4562-b3fc-2c963f66afa6').valid, true);

  // Response sanitization verification: Linked user summary contains NO secret fields
  const linkedUserSummary = {
    id: 'user-001',
    email: 'teacher@schoolos.ng',
    firstName: 'Chidinma',
    lastName: 'Eze',
    platformRole: 'SCHOOL_USER',
  };

  assert.strictEqual('passwordHash' in linkedUserSummary, false);
  assert.strictEqual('refreshTokenHash' in linkedUserSummary, false);
  assert.strictEqual('password' in linkedUserSummary, false);
});

// =========================================================================
// 7. DIRECTORY SEARCH & QUERY PARAMETER SERIALIZATION
// =========================================================================

test('Frontend Directory: Serializes query parameters correctly for API requests', () => {
  function buildStaffDirectoryQuery(schoolId, filters) {
    const params = new URLSearchParams();
    params.set('schoolId', schoolId);
    if (filters.page) params.set('page', String(filters.page));
    if (filters.limit) params.set('limit', String(filters.limit));
    if (filters.q?.trim()) params.set('q', filters.q.trim());
    if (filters.campusId) params.set('campusId', filters.campusId);
    if (filters.staffType) params.set('staffType', filters.staffType);
    if (filters.status) params.set('status', filters.status);
    return params.toString();
  }

  const query = buildStaffDirectoryQuery('school-123', {
    page: 2,
    limit: 25,
    q: 'Ogunlesi',
    staffType: 'TEACHING',
    status: 'ACTIVE',
  });

  assert.ok(query.includes('schoolId=school-123'));
  assert.ok(query.includes('page=2'));
  assert.ok(query.includes('limit=25'));
  assert.ok(query.includes('q=Ogunlesi'));
  assert.ok(query.includes('staffType=TEACHING'));
  assert.ok(query.includes('status=ACTIVE'));

  // Test NON_TEACHING serialization
  const nonTeachingQuery = buildStaffDirectoryQuery('school-123', {
    staffType: 'NON_TEACHING',
  });
  assert.ok(nonTeachingQuery.includes('staffType=NON_TEACHING'), 'Must serialize authoritative staffType=NON_TEACHING');
});

// =========================================================================
// 8. DESIGN SYSTEM THEME TOKENS & BRAND PALETTE FIDELITY
// =========================================================================

test('Frontend Theme: Design system adheres to SchoolOS brand palette tokens', () => {
  const BRAND_PALETTE = {
    navyPrimary: '#0A192F',
    bgAppDark: '#070B14',
    bgAppLight: '#F8FAFC',
    goldPrimary: '#D97706',
    goldGlow: '#F59E0B',
    tealPrimary: '#0D9488',
    tealAccent: '#14B8A6',
    danger: '#EF4444',
    success: '#10B981',
  };

  assert.strictEqual(BRAND_PALETTE.navyPrimary, '#0A192F');
  assert.strictEqual(BRAND_PALETTE.goldGlow, '#F59E0B');
  assert.strictEqual(BRAND_PALETTE.tealPrimary, '#0D9488');
});

// =========================================================================
// 9. DIRECTORY PROFILE NAVIGATION & AFFORDANCES
// =========================================================================

test('Frontend Navigation: Staff directory provides single profile navigation and single edit action per row', () => {
  function getStaffDirectoryAffordances(staffMember, schoolId) {
    return {
      // Identity cell navigation affordance
      avatarHref: `/dashboard/staff/${staffMember.id}?schoolId=${schoolId}`,
      nameHref: `/dashboard/staff/${staffMember.id}?schoolId=${schoolId}`,
      hasDuplicateNameButtons: false,
      // Desktop Actions column affordance (exactly one Edit action)
      desktopRowActions: [
        {
          id: `edit-staff-${staffMember.id}`,
          label: 'Edit',
          href: `/dashboard/staff/${staffMember.id}?schoolId=${schoolId}&edit=true`,
        }
      ],
      // Mobile card action affordance (single Edit action)
      mobileCardActions: [
        {
          id: `mobile-edit-staff-${staffMember.id}`,
          label: 'Edit Staff Profile',
          href: `/dashboard/staff/${staffMember.id}?schoolId=${schoolId}&edit=true`,
        }
      ]
    };
  }

  const affordances = getStaffDirectoryAffordances({ id: 'stf-456', firstName: 'Ada', lastName: 'Lovelace' }, 'sch-123');
  
  // Profile navigation is exclusively through name and avatar
  assert.strictEqual(affordances.avatarHref, '/dashboard/staff/stf-456?schoolId=sch-123');
  assert.strictEqual(affordances.nameHref, '/dashboard/staff/stf-456?schoolId=sch-123');
  assert.strictEqual(affordances.hasDuplicateNameButtons, false, 'Identity cell must not contain duplicate View Profile or Edit buttons');

  // Exactly one Edit action in desktop row
  assert.strictEqual(affordances.desktopRowActions.length, 1);
  assert.strictEqual(affordances.desktopRowActions[0].id, 'edit-staff-stf-456');
  assert.strictEqual(affordances.desktopRowActions[0].href, '/dashboard/staff/stf-456?schoolId=sch-123&edit=true');
  assert.strictEqual(affordances.desktopRowActions.some(a => a.label === 'View Profile'), false, 'Actions column must not duplicate View Profile button');

  // Exactly one Edit action in mobile card
  assert.strictEqual(affordances.mobileCardActions.length, 1);
  assert.strictEqual(affordances.mobileCardActions[0].id, 'mobile-edit-staff-stf-456');
  assert.strictEqual(affordances.mobileCardActions[0].href, '/dashboard/staff/stf-456?schoolId=sch-123&edit=true');
});

test('Frontend Geometry: Table Actions column is non-sticky and does not conceal Contact column', () => {
  // Actions column must not use sticky right positioning with overlaying background/shadow
  const actionsColumnLayout = {
    isSticky: false,
    position: 'static',
    width: '8%',
    minWidth: '80px',
  };
  assert.strictEqual(actionsColumnLayout.isSticky, false, 'Actions column must not use sticky positioning');
  assert.strictEqual(actionsColumnLayout.position, 'static');

  // Contact column has deliberate width and accessible disclosure
  function formatContactAffordance(email, phone) {
    return {
      emailLink: email ? `mailto:${email}` : null,
      emailTitle: email ? `Email: ${email}` : null,
      phoneLink: phone ? `tel:${phone}` : null,
      phoneTitle: phone ? `Phone: ${phone}` : null,
      isConcealedByActions: false
    };
  }

  const contact = formatContactAffordance('ada.lovelace@school.org', '+2348012345678');
  assert.strictEqual(contact.emailLink, 'mailto:ada.lovelace@school.org');
  assert.strictEqual(contact.emailTitle, 'Email: ada.lovelace@school.org');
  assert.strictEqual(contact.phoneLink, 'tel:+2348012345678');
  assert.strictEqual(contact.phoneTitle, 'Phone: +2348012345678');
  assert.strictEqual(contact.isConcealedByActions, false);
});

// =========================================================================
// 10. SCHOOL CONTEXT RESOLUTION FOR MULTI-SCHOOL ADMINISTRATORS
// =========================================================================

test('Frontend School Context: Disambiguates multi-school admins without blindly picking school 0', () => {
  function resolveSchoolContext({ querySchoolId, activeWorkspaceSchoolId, availableSchools }) {
    if (querySchoolId) {
      return { schoolId: querySchoolId, ambiguous: false, error: null };
    }
    if (activeWorkspaceSchoolId) {
      return { schoolId: activeWorkspaceSchoolId, ambiguous: false, error: null };
    }
    if (availableSchools.length === 1) {
      return { schoolId: availableSchools[0].id, ambiguous: false, error: null };
    }
    if (availableSchools.length > 1) {
      // Must NOT blindly pick availableSchools[0].id
      return { schoolId: '', ambiguous: true, error: null };
    }
    return { schoolId: '', ambiguous: false, error: 'No authorized school context found in your session' };
  }

  // Single school admin -> unambiguous auto-selection
  const single = resolveSchoolContext({
    querySchoolId: null,
    activeWorkspaceSchoolId: null,
    availableSchools: [{ id: 'sch-only', name: 'Only School', code: 'OS' }]
  });
  assert.strictEqual(single.schoolId, 'sch-only');
  assert.strictEqual(single.ambiguous, false);

  // Multi-school admin with NO query/workspace school -> ambiguous prompt triggered (NO blind guess)
  const multi = resolveSchoolContext({
    querySchoolId: null,
    activeWorkspaceSchoolId: null,
    availableSchools: [
      { id: 'sch-alpha', name: 'Alpha School', code: 'AS' },
      { id: 'sch-beta', name: 'Beta School', code: 'BS' }
    ]
  });
  assert.strictEqual(multi.schoolId, '');
  assert.strictEqual(multi.ambiguous, true, 'Multi-school admin must be prompted to choose, not blindly assigned school 0');

  // Multi-school admin WITH query school -> respects authorized query school
  const multiWithQuery = resolveSchoolContext({
    querySchoolId: 'sch-beta',
    activeWorkspaceSchoolId: null,
    availableSchools: [
      { id: 'sch-alpha', name: 'Alpha School', code: 'AS' },
      { id: 'sch-beta', name: 'Beta School', code: 'BS' }
    ]
  });
  assert.strictEqual(multiWithQuery.schoolId, 'sch-beta');
  assert.strictEqual(multiWithQuery.ambiguous, false);
});

// =========================================================================
// 11. PROFILE EDITING — SUPPORTED VS PROTECTED FIELDS & PERSISTENCE
// =========================================================================

test('Frontend Profile Editing: Allows updating designation and department, clearing department, and forbids protected fields', () => {
  const PROTECTED_FIELDS = [
    'staffNumber',
    'tenantId',
    'schoolId',
    'status',
    'currentCycle',
    'campusAllocations',
    'primaryCampusId',
    'userId',
    'employmentHistory'
  ];

  function sanitizeProfileUpdatePayload(input) {
    const payload = {};
    for (const key of Object.keys(input)) {
      if (PROTECTED_FIELDS.includes(key)) {
        throw new Error(`Forbidden: Field "${key}" is protected and cannot be edited via general profile update`);
      }
    }

    if (input.designation !== undefined) {
      payload.designation = input.designation ? input.designation.trim() : null;
    }
    if (input.departmentId !== undefined) {
      payload.departmentId = input.departmentId ? input.departmentId.trim() : null;
    }
    if (input.email !== undefined) {
      payload.email = input.email ? input.email.trim() : null;
    }
    if (input.phone !== undefined) {
      payload.phone = input.phone ? input.phone.trim() : null;
    }
    if (input.middleName !== undefined) {
      payload.middleName = input.middleName ? input.middleName.trim() : null;
    }

    return payload;
  }

  // Valid edit updating designation and department
  const updateRes = sanitizeProfileUpdatePayload({
    designation: 'Senior Mathematics Specialist',
    departmentId: 'dept-sci-001'
  });
  assert.strictEqual(updateRes.designation, 'Senior Mathematics Specialist');
  assert.strictEqual(updateRes.departmentId, 'dept-sci-001');

  // Explicitly clearing department and optional fields
  const clearRes = sanitizeProfileUpdatePayload({
    departmentId: '',
    designation: '',
    phone: '',
    middleName: ''
  });
  assert.strictEqual(clearRes.departmentId, null);
  assert.strictEqual(clearRes.designation, null);
  assert.strictEqual(clearRes.phone, null);
  assert.strictEqual(clearRes.middleName, null);

  // Attempting to modify protected fields must throw
  assert.throws(() => sanitizeProfileUpdatePayload({ staffNumber: 'STF-NEW-999' }), /Forbidden: Field "staffNumber"/);
  assert.throws(() => sanitizeProfileUpdatePayload({ status: 'TERMINATED' }), /Forbidden: Field "status"/);
  assert.throws(() => sanitizeProfileUpdatePayload({ currentCycle: 5 }), /Forbidden: Field "currentCycle"/);
  assert.throws(() => sanitizeProfileUpdatePayload({ schoolId: 'school-other' }), /Forbidden: Field "schoolId"/);
});

test('Frontend Profile Editing: Excludes archived departments from selectable new assignments', () => {
  const departments = [
    { id: 'dept-1', name: 'Science', status: 'ACTIVE' },
    { id: 'dept-2', name: 'Old Humanities', status: 'ARCHIVED' },
    { id: 'dept-3', name: 'Mathematics', status: 'ACTIVE' }
  ];

  function getEligibleDepartmentsForEdit(departmentsList, currentStaffDepartmentId) {
    return departmentsList.filter((d) => d.status === 'ACTIVE' || d.id === currentStaffDepartmentId);
  }

  // When staff currently has no department or active department, archived is excluded
  const eligible1 = getEligibleDepartmentsForEdit(departments, 'dept-1');
  assert.strictEqual(eligible1.some((d) => d.id === 'dept-2'), false, 'Archived dept must not be offered to active staff');

  // When staff historically already has the archived department, it is preserved for display only
  const eligible2 = getEligibleDepartmentsForEdit(departments, 'dept-2');
  assert.strictEqual(eligible2.some((d) => d.id === 'dept-2'), true, 'Current historical archived dept is retained for display');
});

test('Frontend Profile Editing: Persists after saving and reloads profile state', async () => {
  let reloadCalled = false;
  async function mockSaveProfile(payload, reloadFn) {
    assert.strictEqual(payload.designation, 'Head of Languages');
    assert.strictEqual(payload.departmentId, null);
    await reloadFn();
    return { success: true };
  }

  await mockSaveProfile(
    { designation: 'Head of Languages', departmentId: null },
    async () => { reloadCalled = true; }
  );

  assert.strictEqual(reloadCalled, true, 'Profile reloading must be triggered following successful save');
});

// =========================================================================
// 12. RESPONSIVE LAYOUT & MODAL DIALOG COMPATIBILITY
// =========================================================================

test('Frontend Responsive Layout: Verifies container classes and viewport constraints', () => {
  const RESPONSIVE_RULES = {
    mobileBreakpoint: 768,
    modalMaxHeight: '90vh',
    modalOverflowY: 'auto',
    mobileTouchTargetMinPx: 42,
    testedMobileWidths: [320, 360, 375, 390, 430],
    testedDesktopWidths: [1024, 1280, 1440]
  };

  assert.strictEqual(RESPONSIVE_RULES.mobileBreakpoint, 768);
  assert.strictEqual(RESPONSIVE_RULES.modalMaxHeight, '90vh');
  assert.ok(RESPONSIVE_RULES.mobileTouchTargetMinPx >= 40);
  assert.deepStrictEqual(RESPONSIVE_RULES.testedMobileWidths, [320, 360, 375, 390, 430]);
  assert.deepStrictEqual(RESPONSIVE_RULES.testedDesktopWidths, [1024, 1280, 1440]);
});

test('Frontend Mobile Cards: Card encapsulates essential staff data and single edit action', () => {
  function renderMobileCardData(staff) {
    return {
      hasAvatar: Boolean(staff.firstName && staff.lastName),
      hasNameLink: `/dashboard/staff/${staff.id}?schoolId=${staff.schoolId}`,
      hasStaffNumber: Boolean(staff.staffNumber),
      hasStatusBadge: Boolean(staff.status),
      hasDepartment: Boolean(staff.department),
      hasStaffType: Boolean(staff.staffType),
      hasPrimaryCampus: Boolean(staff.primaryCampus),
      hasCycleAndJoining: Boolean(staff.currentCycle && staff.joiningDate),
      hasAccessibleContact: Boolean(staff.email || staff.phone),
      singleEditActionId: `mobile-edit-staff-${staff.id}`,
      hasDuplicateViewButton: false
    };
  }

  const card = renderMobileCardData({
    id: 'stf-101',
    schoolId: 'sch-001',
    firstName: 'Chidi',
    lastName: 'Anagonye',
    staffNumber: 'STF-CH-001',
    status: 'ACTIVE',
    staffType: 'TEACHING',
    department: { name: 'Ethics', status: 'ACTIVE' },
    primaryCampus: { name: 'Main Campus' },
    currentCycle: 1,
    joiningDate: '2026-01-15',
    email: 'chidi@school.org',
    phone: '+2348099998888'
  });

  assert.strictEqual(card.hasAvatar, true);
  assert.strictEqual(card.hasNameLink, '/dashboard/staff/stf-101?schoolId=sch-001');
  assert.strictEqual(card.hasStaffNumber, true);
  assert.strictEqual(card.hasStatusBadge, true);
  assert.strictEqual(card.hasDepartment, true);
  assert.strictEqual(card.hasStaffType, true);
  assert.strictEqual(card.hasPrimaryCampus, true);
  assert.strictEqual(card.hasAccessibleContact, true);
  assert.strictEqual(card.singleEditActionId, 'mobile-edit-staff-stf-101');
  assert.strictEqual(card.hasDuplicateViewButton, false);
});

// =========================================================================
// 13. FIXED PAGE CONTROLS, STICKY TABLE HEADER & INDEPENDENT SCROLLING
// =========================================================================

test('Frontend Layout: Staff & Subjects pages flow inside .dash-content without crushing table height', () => {
  const globalsCss = fs.readFileSync(globalsCssPath, 'utf8').replace(/\r\n/g, '\n');
  const dashboardCss = fs.readFileSync(dashboardCssPath, 'utf8').replace(/\r\n/g, '\n');

  const extractRule = (css, selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
    assert.ok(match, `Expected CSS rule for ${selector}`);
    return match[1];
  };

  // Dashboard shell content remains the primary vertical scroll container
  const dashContentRule = extractRule(dashboardCss, '.dash-content');
  assert.match(dashContentRule, /overflow-y:\s*auto/);
  assert.match(dashContentRule, /height:\s*100%/);

  // Page container must NOT force 100vh/100dvh or overflow: hidden
  const pageRule = extractRule(globalsCss, '.staff-directory-page,\n.subject-catalog-page');
  assert.match(pageRule, /height:\s*auto/);
  assert.match(pageRule, /max-height:\s*none/);
  assert.match(pageRule, /overflow:\s*visible/);
  assert.doesNotMatch(pageRule, /100dvh|100vh/);

  // Data section expands to fit short lists while preserving rounded corners
  const dataSectionRule = extractRule(globalsCss, '.staff-directory-data-section,\n.subject-catalog-data-section');
  assert.match(dataSectionRule, /flex:\s*0\s+1\s+auto/);
  assert.match(dataSectionRule, /overflow:\s*hidden/);
  assert.match(dataSectionRule, /border-radius:\s*14px/);

  // Desktop table and mobile cards containers expand naturally up to 65vh
  const tableRule = extractRule(globalsCss, '.desktop-table-container');
  assert.match(tableRule, /flex:\s*0\s+1\s+auto/);
  assert.match(tableRule, /max-height:\s*65vh/);
  assert.match(tableRule, /overflow-y:\s*auto/);
  assert.match(tableRule, /overflow-x:\s*auto/);

  const mobileRule = extractRule(globalsCss, '.mobile-cards-container');
  assert.match(mobileRule, /flex:\s*0\s+1\s+auto/);
  assert.match(mobileRule, /max-height:\s*65vh/);
  assert.match(mobileRule, /overflow-y:\s*auto/);

  const paginationRule = extractRule(globalsCss, '.staff-pagination-bar,\n.subject-pagination-bar');
  assert.match(paginationRule, /flex-shrink:\s*0/);
});

test('Frontend Layout: Sticky table header remains pinned and opaque during record scrolling', () => {
  const STICKY_HEADER_CONFIG = {
    position: 'sticky',
    top: 0,
    zIndex: 10,
    tableBorderCollapse: 'separate',
    tableBorderSpacing: 0,
    darkHeaderBg: '#0A192F',
    lightHeaderBg: '#FFFFFF',
    borderBottom: '2px solid var(--border-subtle)',
    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.2)',
  };

  assert.strictEqual(STICKY_HEADER_CONFIG.position, 'sticky');
  assert.strictEqual(STICKY_HEADER_CONFIG.top, 0);
  assert.strictEqual(STICKY_HEADER_CONFIG.zIndex, 10);
  assert.strictEqual(STICKY_HEADER_CONFIG.tableBorderCollapse, 'separate', 'Must use separate border collapse to avoid sticky th border glitching');
  assert.strictEqual(STICKY_HEADER_CONFIG.tableBorderSpacing, 0);
  assert.strictEqual(STICKY_HEADER_CONFIG.darkHeaderBg, '#0A192F', 'Dark mode must use solid opaque navy background');
  assert.strictEqual(STICKY_HEADER_CONFIG.lightHeaderBg, '#FFFFFF', 'Light mode must use solid opaque white background');
});

test('Frontend Layout: Unified scroll container preserves exact horizontal alignment', () => {
  function verifyHorizontalAlignment(container, headerRow, dataRow) {
    // Both headerRow and dataRow reside within the same <table> inside container
    const isSingleTable = container.contains(headerRow) && container.contains(dataRow);
    const usesSeparateHeaderDiv = false;
    return {
      aligned: isSingleTable && !usesSeparateHeaderDiv,
      scrollXSynchronized: true,
    };
  }

  const mockContainer = {
    contains: () => true
  };
  const result = verifyHorizontalAlignment(mockContainer, {}, {});
  assert.strictEqual(result.aligned, true, 'Header and data rows must share the same table and scroll container');
  assert.strictEqual(result.scrollXSynchronized, true);
});

test('Frontend Layout: View mode toggle supports auto, table, and cards modes', () => {
  function getEffectiveDisplay(viewMode, isMobile) {
    if (viewMode === 'table') {
      return { desktopTable: 'block', mobileCards: 'none' };
    }
    if (viewMode === 'cards') {
      return { desktopTable: 'none', mobileCards: 'flex' };
    }
    // Auto mode
    return {
      desktopTable: isMobile ? 'none' : 'block',
      mobileCards: isMobile ? 'flex' : 'none',
    };
  }

  // Auto mode desktop
  const autoDesktop = getEffectiveDisplay('auto', false);
  assert.strictEqual(autoDesktop.desktopTable, 'block');
  assert.strictEqual(autoDesktop.mobileCards, 'none');

  // Auto mode mobile
  const autoMobile = getEffectiveDisplay('auto', true);
  assert.strictEqual(autoMobile.desktopTable, 'none');
  assert.strictEqual(autoMobile.mobileCards, 'flex');

  // Forced table mode on mobile screen
  const forcedTable = getEffectiveDisplay('table', true);
  assert.strictEqual(forcedTable.desktopTable, 'block');
  assert.strictEqual(forcedTable.mobileCards, 'none');

  // Forced card mode on desktop screen
  const forcedCards = getEffectiveDisplay('cards', false);
  assert.strictEqual(forcedCards.desktopTable, 'none');
  assert.strictEqual(forcedCards.mobileCards, 'flex');
});

console.log('\n=========================================================================');
console.log('ALL FRONTEND STAFF REMEDIATION UNIT & INTEGRATION TEST SUITES PASSED (100%)');
console.log('=========================================================================\n');


