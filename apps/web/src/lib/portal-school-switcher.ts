export interface PortalExperienceLike {
  role: 'GUARDIAN' | 'STUDENT' | 'TEACHER' | 'STAFF';
  schoolId: string;
  schoolName: string;
  schoolCode: string;
  tenantId: string;
  identifier?: string;
  wardsCount?: number;
  isAvailable: boolean;
}

export interface AuthorizedSchoolSummary {
  schoolId: string;
  schoolName: string;
  schoolCode: string;
  tenantId: string;
}

export function deriveAuthorizedSchools(
  experiences: PortalExperienceLike[] | null | undefined,
): AuthorizedSchoolSummary[] {
  if (!experiences || experiences.length === 0) return [];
  const seen = new Set<string>();
  const schools: AuthorizedSchoolSummary[] = [];
  for (const exp of experiences) {
    if (!exp.schoolId || seen.has(exp.schoolId)) continue;
    seen.add(exp.schoolId);
    schools.push({
      schoolId: exp.schoolId,
      schoolName: exp.schoolName,
      schoolCode: exp.schoolCode,
      tenantId: exp.tenantId,
    });
  }
  return schools;
}

export function filterExperiencesForSchool<T extends PortalExperienceLike>(
  experiences: T[] | null | undefined,
  schoolId: string | null | undefined,
): T[] {
  if (!experiences || !schoolId) return [];
  return experiences.filter((exp) => exp.schoolId === schoolId);
}

export function resolveSchoolSwitchTarget(
  experiences: PortalExperienceLike[] | null | undefined,
  targetSchoolId: string,
  currentRole: 'GUARDIAN' | 'STUDENT' | 'TEACHER',
): { isAuthorized: boolean; roleOverride?: 'GUARDIAN' | 'STUDENT' | 'TEACHER' } {
  const schoolExperiences = filterExperiencesForSchool(experiences, targetSchoolId);
  if (schoolExperiences.length === 0) {
    return { isAuthorized: false };
  }
  const hasCurrentRole = schoolExperiences.some(
    (exp) => exp.role === currentRole && exp.isAvailable,
  );
  return {
    isAuthorized: true,
    roleOverride: hasCurrentRole ? currentRole : undefined,
  };
}

export function getPreferredSchoolStorageKey(userId: string): string {
  return `schoolos_portal_preferred_school:${userId}`;
}

export function readPreferredSchoolId(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  userId: string | null | undefined,
): string | undefined {
  if (!storage || !userId) return undefined;
  try {
    const val = storage.getItem(getPreferredSchoolStorageKey(userId));
    return val && val.trim() ? val.trim() : undefined;
  } catch {
    return undefined;
  }
}

export function writePreferredSchoolId(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  userId: string | null | undefined,
  schoolId: string,
): void {
  if (!storage || !userId || !schoolId) return;
  try {
    storage.setItem(getPreferredSchoolStorageKey(userId), schoolId);
  } catch {
    // Ignore storage quota/availability errors
  }
}

export function clearPreferredSchoolId(
  storage: Pick<Storage, 'removeItem'> | null | undefined,
  userId: string | null | undefined,
): void {
  if (!storage || !userId) return;
  try {
    storage.removeItem(getPreferredSchoolStorageKey(userId));
  } catch {
    // Ignore storage availability errors
  }
}

export function resolvePreferredSchoolId(
  experiences: PortalExperienceLike[] | null | undefined,
  storedSchoolId: string | null | undefined,
): string | undefined {
  if (!storedSchoolId || !experiences) return undefined;
  return experiences.some((exp) => exp.schoolId === storedSchoolId) ? storedSchoolId : undefined;
}

export function createLatestRequestGuard() {
  let latestSeq = 0;
  return {
    next(): number {
      latestSeq += 1;
      return latestSeq;
    },
    isCurrent(seq: number): boolean {
      return seq === latestSeq;
    },
    current(): number {
      return latestSeq;
    },
  };
}
