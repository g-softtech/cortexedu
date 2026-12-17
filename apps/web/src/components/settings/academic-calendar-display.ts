export interface AcademicCalendarSummaryInput {
  sessionName?: string | null;
  termName?: string | null;
  hasActiveSession?: boolean;
  hasActiveTerm?: boolean;
}

export interface AcademicCalendarDisplay {
  yearLabel: string;
  termLabel: string;
  statusLabel: 'Active' | 'No Active Term' | 'Not Configured';
  statusColor: string;
}

export function getActiveAcademicCalendarDisplay(
  academicSession?: AcademicCalendarSummaryInput | null
): AcademicCalendarDisplay {
  const sessionName = academicSession?.sessionName?.trim() || '';
  const termName = academicSession?.termName?.trim() || '';
  const hasActiveSession = Boolean(academicSession?.hasActiveSession);
  const hasActiveTerm = Boolean(academicSession?.hasActiveTerm);

  const yearLabel = sessionName || 'Not Configured';
  const termLabel = termName || 'Not Configured';

  if (hasActiveSession && hasActiveTerm) {
    return {
      yearLabel,
      termLabel,
      statusLabel: 'Active',
      statusColor: '#34D399',
    };
  }

  if (hasActiveSession || Boolean(sessionName)) {
    return {
      yearLabel,
      termLabel,
      statusLabel: 'No Active Term',
      statusColor: '#FCD34D',
    };
  }

  return {
    yearLabel,
    termLabel,
    statusLabel: 'Not Configured',
    statusColor: '#94A3B8',
  };
}
