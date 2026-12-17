export type OperationalStaffRoleCode = 'TEACHER' | 'BURSAR' | 'ACCOUNTANT';

export interface OperationalStaffRoleOption {
  code: OperationalStaffRoleCode;
  label: string;
  description: string;
}

export const OPERATIONAL_STAFF_ACCESS_ROLES: OperationalStaffRoleOption[] = [
  {
    code: 'TEACHER',
    label: 'Teacher',
    description: 'Faculty Member & Subject Instructor',
  },
  {
    code: 'BURSAR',
    label: 'Bursar',
    description: 'Finance & Billing Operations',
  },
  {
    code: 'ACCOUNTANT',
    label: 'Accountant',
    description: 'General Ledger & Financial Reporting',
  },
];

export const PRIVILEGED_ADMIN_ROLES = ['SCHOOL_ADMIN', 'TENANT_ADMIN', 'SUPER_ADMIN'] as const;

export interface RoleRecommendationResult {
  recommendedRole: OperationalStaffRoleCode | null;
  hasDedicatedRole: boolean;
  reason: string;
}

export function getOperationalRoleOption(
  roleCode?: string | null
): OperationalStaffRoleOption | null {
  if (!roleCode) return null;
  const normalized = roleCode.trim().toUpperCase();
  return OPERATIONAL_STAFF_ACCESS_ROLES.find((r) => r.code === normalized) ?? null;
}

export function formatStaffCategoryLabel(staffType?: string | null): string {
  if (!staffType) return 'Unspecified';
  switch (staffType.toUpperCase()) {
    case 'TEACHING':
      return 'Teaching';
    case 'NON_TEACHING':
      return 'Non-Teaching';
    case 'ADMINISTRATIVE':
      return 'Administrative';
    case 'MANAGEMENT':
      return 'Management';
    default:
      return staffType;
  }
}

export function recommendOperationalRoleForStaff(
  staff?: { staffType?: string | null; designation?: string | null } | null
): RoleRecommendationResult {
  const designation = (staff?.designation || '').trim();
  const normalized = designation.toLowerCase();
  const staffType = (staff?.staffType || '').trim().toUpperCase();

  if (/\bbursar\b/.test(normalized)) {
    return {
      recommendedRole: 'BURSAR',
      hasDedicatedRole: true,
      reason: `Designation "${designation}" maps to the BURSAR operational access role.`,
    };
  }

  if (/\baccountant\b|\baccounts?\s+officer\b/.test(normalized)) {
    return {
      recommendedRole: 'ACCOUNTANT',
      hasDedicatedRole: true,
      reason: `Designation "${designation}" maps to the ACCOUNTANT operational access role.`,
    };
  }

  if (/\bteacher\b|\binstructor\b|\blecturer\b|\btutor\b|\bfaculty\b/.test(normalized)) {
    return {
      recommendedRole: 'TEACHER',
      hasDedicatedRole: true,
      reason: `Designation "${designation}" maps to the TEACHER operational access role.`,
    };
  }

  if (!designation && staffType === 'TEACHING') {
    return {
      recommendedRole: 'TEACHER',
      hasDedicatedRole: true,
      reason: 'Teaching staff category maps to the TEACHER operational access role.',
    };
  }

  return {
    recommendedRole: null,
    hasDedicatedRole: false,
    reason: designation
      ? `No dedicated portal access role exists for "${designation}" yet. Staff can remain in the directory without portal activation, or an administrator may explicitly select and confirm a supported operational role.`
      : 'No dedicated portal access role mapped automatically. Explicitly select and confirm a supported operational role if portal access is required.',
  };
}

export function validateStaffInviteForm(params: {
  nominatedEmail: string;
  selectedRole: string;
  roleConfirmed: boolean;
}): { valid: boolean; error?: string; roleCode?: OperationalStaffRoleCode } {
  if (!params.nominatedEmail.trim()) {
    return { valid: false, error: 'Nominated work email is required.' };
  }
  const normalizedRole = params.selectedRole.trim().toUpperCase();
  if ((PRIVILEGED_ADMIN_ROLES as readonly string[]).includes(normalizedRole)) {
    return {
      valid: false,
      error: `Privileged role ${normalizedRole} cannot be assigned through ordinary staff activation.`,
    };
  }
  const roleOption = getOperationalRoleOption(normalizedRole);
  if (!roleOption) {
    return {
      valid: false,
      error: 'Please select a valid operational system access role (TEACHER, BURSAR, or ACCOUNTANT).',
    };
  }
  if (!params.roleConfirmed) {
    return {
      valid: false,
      error: 'Please explicitly confirm the selected system access role before generating the invitation link.',
    };
  }
  return { valid: true, roleCode: roleOption.code };
}
