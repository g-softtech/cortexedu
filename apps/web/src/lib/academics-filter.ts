/**
 * Filters classes and their nested arms by campus scope and active/inactive/archived visibility.
 */
export function filterAcademicClassesAndArms(
  classes: any[],
  selectedCampus: string,
  activeCampus: { id?: string } | null,
  showInactiveClasses: boolean
) {
  const base = showInactiveClasses
    ? classes
    : classes.filter((c) => !c.status || c.status === 'ACTIVE');

  if (!selectedCampus || selectedCampus === 'ALL') {
    return base.map((c) => ({
      ...c,
      arms: showInactiveClasses
        ? c.arms || []
        : (c.arms || []).filter((a: any) => !a.status || a.status === 'ACTIVE'),
      totalArmsCount: c.arms?.length || 0,
    }));
  }

  return base
    .map((c) => {
      const matchingArms = (c.arms || []).filter((a: any) => {
        if (!showInactiveClasses && a.status && a.status !== 'ACTIVE') return false;
        if (a.campus?.code) return a.campus.code === selectedCampus;
        if (activeCampus && a.campusId) return a.campusId === activeCampus.id;
        if (!a.campusId && !a.campus) return true;
        return false;
      });
      return {
        ...c,
        arms: matchingArms,
        totalArmsCount: c.arms?.length || 0,
      };
    })
    .filter((c) => c.arms.length > 0);
}

/**
 * Filters academic years and their nested terms by active/inactive/archived visibility.
 */
export function filterAcademicYearsAndTerms(
  years: any[],
  showInactiveSessions: boolean
) {
  const base = showInactiveSessions
    ? years
    : years.filter((y) => !y.status || y.status === 'ACTIVE');

  return base.map((y) => ({
    ...y,
    terms: showInactiveSessions
      ? y.terms || []
      : (y.terms || []).filter((t: any) => !t.status || t.status === 'ACTIVE'),
    totalTermsCount: y.terms?.length || 0,
  }));
}

/**
 * Computes unambiguous footer presentation metadata for a ClassArm card.
 * Keeps ACTIVE arm cards unchanged while preventing INACTIVE/ARCHIVED cards
 * from displaying "(Active)" or active-styled badges.
 */
export function getArmCardContextPresentation(params: {
  armStatus?: string | null;
  contextYearName?: string | null;
  activeTermName?: string | null;
  contextTermCount: number;
}) {
  const status = params.armStatus || 'ACTIVE';
  const isOperational = status === 'ACTIVE';
  const sessionLabel = params.contextYearName || 'No Session';

  if (isOperational) {
    return {
      isOperational: true,
      sessionBadgeText: sessionLabel,
      termBadgeText: params.activeTermName
        ? `${params.activeTermName} (Active)`
        : `${params.contextTermCount} ${params.contextTermCount === 1 ? 'Term' : 'Terms'}`,
      termBadgeVariant: params.activeTermName ? ('active-teal' as const) : ('neutral' as const),
      statusNotice: null as string | null,
    };
  }

  return {
    isOperational: false,
    sessionBadgeText: `Context: ${sessionLabel}`,
    termBadgeText: params.activeTermName
      ? params.activeTermName
      : `${params.contextTermCount} ${params.contextTermCount === 1 ? 'Term' : 'Terms'}`,
    termBadgeVariant: 'muted' as const,
    statusNotice:
      status === 'ARCHIVED'
        ? 'Archived — Historical Reference Only'
        : 'Inactive — Unavailable for New Use',
  };
}
