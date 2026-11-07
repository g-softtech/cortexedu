'use client';

import React from 'react';

export interface ReportCardAssessmentItem {
  componentId: string;
  componentTitle: string;
  category: string | null;
  categoryDisplayName: string;
  deliveryMethod: 'MANUAL' | 'CBT';
  score: number | null;
  maxScore: number;
  weight: number;
  isAbsent: boolean;
  isExempt: boolean;
  provenance: string;
}

export interface ReportCardSubjectRow {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  teacherName: string | null;
  components: ReportCardAssessmentItem[];
  totalScore: number | null;
  letterGrade: string | null;
  remark: string | null;
  armRank: number | null;
  classRank: number | null;
  isIncomplete: boolean;
  status: string;
}

export interface ResolvedSchoolBranding {
  id?: string;
  tenantId: string;
  schoolId: string;
  schoolName: string;
  schoolCode: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  motto: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string;
  postalCode: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  reportHeaderLayout: string;
  watermarkEnabled: boolean;
  showRank: boolean;
  showAttendance: boolean;
  showGradeScale: boolean;
  isCustomized: boolean;
}

export interface StudentReportCardData {
  reportCardId: string;
  branding: ResolvedSchoolBranding;
  student: {
    id: string;
    studentNumber: string;
    firstName: string;
    lastName: string;
    middleName: string | null;
    fullName: string;
    dateOfBirth: string | null;
    gender: string;
    photoUrl: string | null;
  };
  academicContext: {
    academicYearId: string;
    academicYearName: string;
    termId: string;
    termName: string;
    classId: string;
    className: string;
    classArmId: string | null;
    classArmName: string | null;
    campusId: string;
    campusName: string;
  };
  gradingScale: {
    scaleName: string | null;
    boundaries: Array<{
      minScore: number;
      maxScore: number;
      letterGrade: string;
      gradePoint: number;
      remark: string;
    }>;
  };
  subjects: ReportCardSubjectRow[];
  aggregate: {
    totalSubjectsOffered: number;
    totalSubjectsEvaluated: number;
    totalMarksObtained: number;
    totalMarksObtainable: number;
    termAverage: number | null;
    overallGrade: string | null;
    overallRemark: string | null;
    overallClassPosition: number | null;
    overallArmPosition: number | null;
  };
  comment?: {
    id: string;
    commentText: string;
    academicSummary: string | null;
    strengthsNarrative: string | null;
    areasForGrowth: string | null;
    recommendation: string | null;
    status: string;
    isEdited: boolean;
    isStale: boolean;
    staleReason: string | null;
    authorTeacherName: string | null;
    approverAdminName: string | null;
    approvedAt: string | null;
  } | null;
  attendance: {
    isRecorded: boolean;
    daysPresent: number | null;
    daysAbsent: number | null;
    totalDays: number | null;
    display: string;
  };
  publication: {
    status: 'PUBLISHED' | 'PREVIEW';
    publishedAt: string | null;
    isFullyPublished: boolean;
  };
  meta: {
    generatedAt: string;
    isPreview: boolean;
    watermarkText: string | null;
  };
}

interface SchoolReportCardProps {
  reportCard: StudentReportCardData;
  className?: string;
}

export const SchoolReportCard: React.FC<SchoolReportCardProps> = ({
  reportCard,
  className = '',
}) => {
  const { branding, student, academicContext, subjects, aggregate, gradingScale, attendance, meta } = reportCard;

  const primaryColor = branding.primaryColor || '#0A192E';
  const secondaryColor = branding.secondaryColor || '#D2AD36';
  const accentColor = branding.accentColor || '#039771';

  return (
    <div
      className={`report-card-sheet ${className}`}
      style={{
        backgroundColor: '#FFFFFF',
        color: '#0A192E',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        borderRadius: '0.75rem',
        border: '1px solid #E2E8F0',
        padding: '2.5rem',
        maxWidth: '900px',
        margin: '0 auto',
        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
        position: 'relative',
        pageBreakAfter: 'always',
      }}
    >
      {/* Watermark for Preview / Non-Final states */}
      {meta.watermarkText && branding.watermarkEnabled && (
        <div
          style={{
            position: 'absolute',
            top: '40%',
            left: '50%',
            transform: 'translate(-50%, -50%) rotate(-30deg)',
            fontSize: '3.5rem',
            fontWeight: 800,
            color: 'rgba(239, 68, 68, 0.08)',
            pointerEvents: 'none',
            userSelect: 'none',
            whiteSpace: 'nowrap',
            zIndex: 1,
            letterSpacing: '0.2em',
          }}
        >
          {meta.watermarkText}
        </div>
      )}

      {/* HEADER SECTION */}
      <header
        style={{
          borderBottom: `3px solid ${primaryColor}`,
          paddingBottom: '1.25rem',
          marginBottom: '1.5rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1.5rem',
        }}
      >
        {/* School Logo */}
        <div style={{ flexShrink: 0 }}>
          {branding.logoUrl ? (
            <img
              src={branding.logoUrl}
              alt={`${branding.schoolName} Logo`}
              style={{
                width: '84px',
                height: '84px',
                objectFit: 'contain',
                borderRadius: '0.375rem',
              }}
            />
          ) : (
            <div
              style={{
                width: '84px',
                height: '84px',
                borderRadius: '0.5rem',
                backgroundColor: primaryColor,
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.75rem',
                fontWeight: 700,
                letterSpacing: '0.05em',
              }}
            >
              {branding.schoolName.slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>

        {/* School Information */}
        <div style={{ flex: 1, textAlign: 'center' }}>
          <h1
            style={{
              fontSize: '1.65rem',
              fontWeight: 800,
              color: primaryColor,
              margin: '0 0 0.25rem 0',
              letterSpacing: '-0.02em',
              textTransform: 'uppercase',
            }}
          >
            {branding.schoolName}
          </h1>

          {branding.motto && (
            <p
              style={{
                fontSize: '0.85rem',
                fontStyle: 'italic',
                fontWeight: 500,
                color: secondaryColor,
                margin: '0 0 0.35rem 0',
              }}
            >
              &ldquo;{branding.motto}&rdquo;
            </p>
          )}

          <div
            style={{
              fontSize: '0.75rem',
              color: '#475569',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: '0.75rem',
            }}
          >
            {branding.address && <span>{branding.address}</span>}
            {branding.city && <span>{branding.city}, {branding.state || ''}</span>}
            {branding.phone && <span>Tel: {branding.phone}</span>}
            {branding.email && <span>Email: {branding.email}</span>}
            {branding.website && <span>Web: {branding.website}</span>}
          </div>
        </div>

        {/* Student Photograph or Avatar */}
        <div style={{ flexShrink: 0 }}>
          {student.photoUrl ? (
            <img
              src={student.photoUrl}
              alt={student.fullName}
              style={{
                width: '80px',
                height: '80px',
                objectFit: 'cover',
                borderRadius: '0.375rem',
                border: `2px solid ${secondaryColor}`,
              }}
            />
          ) : (
            <div
              style={{
                width: '80px',
                height: '80px',
                borderRadius: '0.375rem',
                backgroundColor: '#F1F5F9',
                border: '1px solid #CBD5E1',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#64748B',
                fontSize: '0.7rem',
                fontWeight: 600,
                textAlign: 'center',
                padding: '0.25rem',
              }}
            >
              <span>STUDENT</span>
              <span>PHOTO</span>
            </div>
          )}
        </div>
      </header>

      {/* REPORT TITLE BANNER */}
      <div
        style={{
          backgroundColor: primaryColor,
          color: '#FFFFFF',
          padding: '0.5rem 1rem',
          borderRadius: '0.375rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1rem',
        }}
      >
        <span style={{ fontSize: '0.9rem', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
          Official Student Academic Performance Report
        </span>
        <span
          style={{
            fontSize: '0.75rem',
            fontWeight: 600,
            padding: '0.15rem 0.5rem',
            borderRadius: '9999px',
            backgroundColor: reportCard.publication.status === 'PUBLISHED' ? '#10B981' : '#F59E0B',
            color: '#FFFFFF',
          }}
        >
          {reportCard.publication.status}
        </span>
      </div>

      {/* STUDENT & COHORT BIO DATA */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '0.75rem',
          backgroundColor: '#F8FAFC',
          border: '1px solid #E2E8F0',
          borderRadius: '0.5rem',
          padding: '1rem',
          marginBottom: '1.5rem',
          fontSize: '0.8rem',
        }}
      >
        <div>
          <span style={{ color: '#64748B', display: 'block', fontSize: '0.7rem' }}>STUDENT NAME</span>
          <strong id="text-student-name" style={{ color: '#0A192E', fontSize: '0.875rem' }}>{student.fullName}</strong>
        </div>
        <div>
          <span style={{ color: '#64748B', display: 'block', fontSize: '0.7rem' }}>ADMISSION / ID NO.</span>
          <strong id="text-student-number" style={{ color: '#0A192E' }}>{student.studentNumber}</strong>
        </div>
        <div>
          <span style={{ color: '#64748B', display: 'block', fontSize: '0.7rem' }}>CLASS & ARM</span>
          <strong id="text-student-class" style={{ color: '#0A192E' }}>
            {academicContext.className} {academicContext.classArmName ? `(${academicContext.classArmName})` : ''}
          </strong>
        </div>
        <div>
          <span style={{ color: '#64748B', display: 'block', fontSize: '0.7rem' }}>SESSION & TERM</span>
          <strong style={{ color: '#0A192E' }}>
            {academicContext.academicYearName} — {academicContext.termName}
          </strong>
        </div>
        <div>
          <span style={{ color: '#64748B', display: 'block', fontSize: '0.7rem' }}>GENDER</span>
          <span style={{ color: '#0A192E', fontWeight: 500 }}>{student.gender}</span>
        </div>
        <div>
          <span style={{ color: '#64748B', display: 'block', fontSize: '0.7rem' }}>CAMPUS</span>
          <span style={{ color: '#0A192E', fontWeight: 500 }}>{academicContext.campusName}</span>
        </div>
        <div>
          <span style={{ color: '#64748B', display: 'block', fontSize: '0.7rem' }}>TERM AVERAGE</span>
          <strong style={{ color: primaryColor, fontSize: '0.9rem' }}>
            {aggregate.termAverage !== null ? `${aggregate.termAverage}%` : 'N/A'}
          </strong>
        </div>
        <div>
          <span style={{ color: '#64748B', display: 'block', fontSize: '0.7rem' }}>OVERALL GRADE</span>
          <strong style={{ color: secondaryColor, fontSize: '0.9rem' }}>
            {aggregate.overallGrade || 'N/A'}
          </strong>
        </div>
      </div>

      {/* SUBJECTS & SCORES TABLE */}
      <div style={{ marginBottom: '1.5rem', overflowX: 'auto' }}>
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: '0.8rem',
            textAlign: 'left',
          }}
        >
          <thead>
            <tr style={{ backgroundColor: primaryColor, color: '#FFFFFF' }}>
              <th style={{ padding: '0.6rem 0.75rem', border: '1px solid #CBD5E1' }}>Subject</th>
              <th style={{ padding: '0.6rem 0.5rem', border: '1px solid #CBD5E1', textAlign: 'center' }}>
                Continuous Assessment
              </th>
              <th style={{ padding: '0.6rem 0.5rem', border: '1px solid #CBD5E1', textAlign: 'center' }}>
                Examination
              </th>
              <th style={{ padding: '0.6rem 0.5rem', border: '1px solid #CBD5E1', textAlign: 'center' }}>
                Total (100)
              </th>
              <th style={{ padding: '0.6rem 0.5rem', border: '1px solid #CBD5E1', textAlign: 'center' }}>Grade</th>
              {branding.showRank && (
                <>
                  <th style={{ padding: '0.6rem 0.5rem', border: '1px solid #CBD5E1', textAlign: 'center' }}>Position</th>
                </>
              )}
              <th style={{ padding: '0.6rem 0.75rem', border: '1px solid #CBD5E1' }}>Remark</th>
              <th style={{ padding: '0.6rem 0.75rem', border: '1px solid #CBD5E1' }}>Teacher</th>
            </tr>
          </thead>
          <tbody>
            {subjects.length === 0 ? (
              <tr>
                <td colSpan={branding.showRank ? 8 : 7} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748B' }}>
                  No published subject records found for this academic term.
                </td>
              </tr>
            ) : (
              subjects.map((sub, idx) => {
                const caComps = sub.components.filter((c) => c.category === 'CONTINUOUS_ASSESSMENT');
                const examComps = sub.components.filter((c) => c.category === 'PAPER_EXAMINATION');
                const otherComps = sub.components.filter(
                  (c) => c.category !== 'CONTINUOUS_ASSESSMENT' && c.category !== 'PAPER_EXAMINATION'
                );

                return (
                  <tr
                    key={sub.subjectId}
                    style={{
                      backgroundColor: idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC',
                    }}
                  >
                    <td style={{ padding: '0.5rem 0.75rem', border: '1px solid #CBD5E1', fontWeight: 600 }}>
                      {sub.subjectName}
                    </td>

                    {/* CA Column */}
                    <td style={{ padding: '0.4rem 0.5rem', border: '1px solid #CBD5E1', textAlign: 'center' }}>
                      {caComps.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                          {caComps.map((c) => (
                            <span key={c.componentId} style={{ fontSize: '0.75rem' }}>
                              {c.isAbsent ? (
                                <span style={{ color: '#DC2626', fontWeight: 600 }}>ABS</span>
                              ) : c.isExempt ? (
                                <span style={{ color: '#D97706', fontWeight: 600 }}>EXM</span>
                              ) : (
                                <span>{c.score !== null ? c.score : '-'} / {c.maxScore}</span>
                              )}
                              <span
                                style={{
                                  fontSize: '0.65rem',
                                  marginLeft: '0.25rem',
                                  padding: '0.05rem 0.25rem',
                                  borderRadius: '0.2rem',
                                  backgroundColor: c.deliveryMethod === 'CBT' ? '#EEF2FF' : '#F1F5F9',
                                  color: c.deliveryMethod === 'CBT' ? '#4F46E5' : '#475569',
                                  fontWeight: 600,
                                }}
                              >
                                {c.deliveryMethod}
                              </span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span style={{ color: '#94A3B8' }}>-</span>
                      )}
                    </td>

                    {/* Examination Column */}
                    <td style={{ padding: '0.4rem 0.5rem', border: '1px solid #CBD5E1', textAlign: 'center' }}>
                      {examComps.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                          {examComps.map((c) => (
                            <span key={c.componentId} style={{ fontSize: '0.75rem' }}>
                              {c.isAbsent ? (
                                <span style={{ color: '#DC2626', fontWeight: 600 }}>ABS</span>
                              ) : c.isExempt ? (
                                <span style={{ color: '#D97706', fontWeight: 600 }}>EXM</span>
                              ) : (
                                <span>{c.score !== null ? c.score : '-'} / {c.maxScore}</span>
                              )}
                              <span
                                style={{
                                  fontSize: '0.65rem',
                                  marginLeft: '0.25rem',
                                  padding: '0.05rem 0.25rem',
                                  borderRadius: '0.2rem',
                                  backgroundColor: c.deliveryMethod === 'CBT' ? '#EEF2FF' : '#F1F5F9',
                                  color: c.deliveryMethod === 'CBT' ? '#4F46E5' : '#475569',
                                  fontWeight: 600,
                                }}
                              >
                                {c.deliveryMethod}
                              </span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span style={{ color: '#94A3B8' }}>-</span>
                      )}
                    </td>

                    {/* Total Score */}
                    <td
                      style={{
                        padding: '0.5rem',
                        border: '1px solid #CBD5E1',
                        textAlign: 'center',
                        fontWeight: 700,
                        color: sub.isIncomplete ? '#D2AD36' : '#0A192E',
                      }}
                    >
                      {sub.isIncomplete ? 'INC' : sub.totalScore !== null ? Number(sub.totalScore).toFixed(1) : '-'}
                    </td>

                    {/* Letter Grade */}
                    <td
                      style={{
                        padding: '0.5rem',
                        border: '1px solid #CBD5E1',
                        textAlign: 'center',
                        fontWeight: 700,
                        color:
                          sub.letterGrade?.startsWith('A') || sub.letterGrade?.startsWith('B')
                            ? '#059669'
                            : sub.letterGrade === 'F9'
                            ? '#DC2626'
                            : '#0A192E',
                      }}
                    >
                      {sub.letterGrade || '-'}
                    </td>

                    {/* Position */}
                    {branding.showRank && (
                      <td style={{ padding: '0.5rem', border: '1px solid #CBD5E1', textAlign: 'center', fontSize: '0.75rem' }}>
                        {sub.armRank ? `${sub.armRank}` : sub.classRank ? `${sub.classRank}` : '-'}
                      </td>
                    )}

                    {/* Remark */}
                    <td style={{ padding: '0.5rem 0.75rem', border: '1px solid #CBD5E1', fontSize: '0.75rem' }}>
                      {sub.remark || '-'}
                    </td>

                    {/* Teacher */}
                    <td style={{ padding: '0.5rem 0.75rem', border: '1px solid #CBD5E1', fontSize: '0.75rem', color: '#475569' }}>
                      {sub.teacherName || '—'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* SUMMARY, ATTENDANCE & GRADING SCALE GRID */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '1.25rem',
          marginBottom: '1.5rem',
        }}
      >
        {/* Performance & Attendance Summary */}
        <div
          style={{
            border: '1px solid #E2E8F0',
            borderRadius: '0.5rem',
            padding: '1rem',
            backgroundColor: '#F8FAFC',
          }}
        >
          <h3
            style={{
              fontSize: '0.85rem',
              fontWeight: 700,
              color: primaryColor,
              margin: '0 0 0.75rem 0',
              textTransform: 'uppercase',
              letterSpacing: '0.03em',
            }}
          >
            Academic Performance Summary
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: '0.8rem' }}>
            <div>
              <span style={{ color: '#64748B' }}>Subjects Offered:</span>{' '}
              <strong>{aggregate.totalSubjectsOffered}</strong>
            </div>
            <div>
              <span style={{ color: '#64748B' }}>Subjects Evaluated:</span>{' '}
              <strong>{aggregate.totalSubjectsEvaluated}</strong>
            </div>
            <div>
              <span style={{ color: '#64748B' }}>Total Score Obtained:</span>{' '}
              <strong>{aggregate.totalMarksObtained}</strong>
            </div>
            <div>
              <span style={{ color: '#64748B' }}>Total Score Obtainable:</span>{' '}
              <strong>{aggregate.totalMarksObtainable}</strong>
            </div>
            <div>
              <span style={{ color: '#64748B' }}>Overall Term Average:</span>{' '}
              <strong style={{ color: primaryColor }}>
                {aggregate.termAverage !== null ? `${aggregate.termAverage}%` : 'N/A'}
              </strong>
            </div>
            <div>
              <span style={{ color: '#64748B' }}>Final Evaluation:</span>{' '}
              <strong style={{ color: secondaryColor }}>{aggregate.overallRemark || 'N/A'}</strong>
            </div>
            {branding.showAttendance && (
              <div style={{ gridColumn: 'span 2', marginTop: '0.25rem', paddingTop: '0.5rem', borderTop: '1px solid #E2E8F0' }}>
                <span style={{ color: '#64748B' }}>Attendance Record:</span>{' '}
                <span style={{ fontWeight: 600, color: '#334155' }}>{attendance.display}</span>
              </div>
            )}
          </div>
        </div>

        {/* Grading Scale Partition Reference */}
        {branding.showGradeScale && (
          <div
            style={{
              border: '1px solid #E2E8F0',
              borderRadius: '0.5rem',
              padding: '1rem',
              backgroundColor: '#F8FAFC',
            }}
          >
            <h3
              style={{
                fontSize: '0.85rem',
                fontWeight: 700,
                color: primaryColor,
                margin: '0 0 0.75rem 0',
                textTransform: 'uppercase',
                letterSpacing: '0.03em',
              }}
            >
              Grading Scale Reference {gradingScale.scaleName ? `(${gradingScale.scaleName})` : ''}
            </h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', fontSize: '0.7rem' }}>
              {gradingScale.boundaries.map((b) => (
                <div
                  key={b.letterGrade}
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #CBD5E1',
                    borderRadius: '0.25rem',
                    padding: '0.2rem 0.4rem',
                  }}
                >
                  <strong style={{ color: primaryColor }}>{b.letterGrade}</strong>:{' '}
                  <span>{b.minScore}–{b.maxScore}%</span>{' '}
                  <span style={{ color: '#64748B' }}>({b.remark})</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* INDIVIDUALIZED PERFORMANCE COMMENTS & EVALUATION */}
      {reportCard.comment && (
        <div
          data-testid="report-card-comment-section"
          style={{
            border: `1.5px solid ${secondaryColor}`,
            borderRadius: '0.5rem',
            padding: '1.25rem',
            marginBottom: '2rem',
            backgroundColor: '#FCFDFF',
            pageBreakInside: 'avoid',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: '1px solid #E2E8F0',
              paddingBottom: '0.5rem',
              marginBottom: '0.75rem',
            }}
          >
            <h3
              style={{
                fontSize: '0.9rem',
                fontWeight: 700,
                color: primaryColor,
                margin: 0,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <span>Academic Performance Evaluation & Narrative</span>
              {reportCard.comment.status === 'APPROVED' ? (
                <span
                  style={{
                    fontSize: '0.65rem',
                    padding: '0.15rem 0.4rem',
                    backgroundColor: '#ECFDF5',
                    color: '#065F46',
                    borderRadius: '0.25rem',
                    border: '1px solid #A7F3D0',
                    fontWeight: 600,
                  }}
                >
                  OFFICIALLY APPROVED
                </span>
              ) : (
                <span
                  style={{
                    fontSize: '0.65rem',
                    padding: '0.15rem 0.4rem',
                    backgroundColor: '#FEF3C7',
                    color: '#92400E',
                    borderRadius: '0.25rem',
                    border: '1px solid #FDE68A',
                    fontWeight: 600,
                  }}
                >
                  {reportCard.comment.status} PREVIEW
                </span>
              )}
              {reportCard.comment.isStale && (
                <span
                  style={{
                    fontSize: '0.65rem',
                    padding: '0.15rem 0.4rem',
                    backgroundColor: '#FEE2E2',
                    color: '#991B1B',
                    borderRadius: '0.25rem',
                    border: '1px solid #FECACA',
                    fontWeight: 600,
                  }}
                >
                  REQUIRES REVISION
                </span>
              )}
            </h3>
            {reportCard.comment.isEdited && (
              <span style={{ fontSize: '0.7rem', color: '#64748B', fontStyle: 'italic' }}>
                (Faculty Customized)
              </span>
            )}
          </div>

          <p
            style={{
              fontSize: '0.85rem',
              lineHeight: 1.6,
              color: '#1E293B',
              margin: '0 0 1rem 0',
              fontWeight: 500,
            }}
          >
            {reportCard.comment.commentText}
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: '1rem',
              fontSize: '0.78rem',
              backgroundColor: '#F8FAFC',
              padding: '0.85rem',
              borderRadius: '0.375rem',
              border: '1px solid #E2E8F0',
            }}
          >
            {reportCard.comment.strengthsNarrative && (
              <div>
                <strong style={{ color: '#039771', display: 'block', marginBottom: '0.25rem' }}>
                  ★ Demonstrated Strengths:
                </strong>
                <p style={{ margin: 0, color: '#334155', lineHeight: 1.45 }}>
                  {reportCard.comment.strengthsNarrative}
                </p>
              </div>
            )}
            {reportCard.comment.areasForGrowth && (
              <div>
                <strong style={{ color: '#D97706', display: 'block', marginBottom: '0.25rem' }}>
                  ▲ Areas for Growth:
                </strong>
                <p style={{ margin: 0, color: '#334155', lineHeight: 1.45 }}>
                  {reportCard.comment.areasForGrowth}
                </p>
              </div>
            )}
            {reportCard.comment.recommendation && (
              <div>
                <strong style={{ color: primaryColor, display: 'block', marginBottom: '0.25rem' }}>
                  ✦ Faculty Recommendation:
                </strong>
                <p style={{ margin: 0, color: '#334155', lineHeight: 1.45 }}>
                  {reportCard.comment.recommendation}
                </p>
              </div>
            )}
          </div>

          {(reportCard.comment.authorTeacherName || reportCard.comment.approverAdminName) && (
            <div
              style={{
                display: 'flex',
                gap: '1.5rem',
                marginTop: '0.75rem',
                fontSize: '0.7rem',
                color: '#64748B',
                justifyContent: 'flex-end',
              }}
            >
              {reportCard.comment.authorTeacherName && (
                <span>Prepared by: <strong>{reportCard.comment.authorTeacherName}</strong></span>
              )}
              {reportCard.comment.approverAdminName && (
                <span>Approved by: <strong>{reportCard.comment.approverAdminName}</strong></span>
              )}
            </div>
          )}
        </div>
      )}

      {/* SIGNATURES & ENDORSEMENTS */}
      <footer
        style={{
          borderTop: '2px solid #E2E8F0',
          paddingTop: '1.5rem',
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '1.5rem',
          textAlign: 'center',
          fontSize: '0.75rem',
        }}
      >
        <div>
          <div style={{ height: '40px', borderBottom: '1px solid #0A192E', marginBottom: '0.35rem' }} />
          <strong>Class / Form Teacher</strong>
          <span style={{ display: 'block', color: '#64748B', fontSize: '0.7rem' }}>Signature & Date</span>
        </div>

        <div>
          <div style={{ height: '40px', borderBottom: '1px solid #0A192E', marginBottom: '0.35rem' }} />
          <strong>Principal / Head of School</strong>
          <span style={{ display: 'block', color: '#64748B', fontSize: '0.7rem' }}>Signature & Stamp</span>
        </div>

        <div>
          <div
            style={{
              height: '40px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: `1px dashed ${secondaryColor}`,
              borderRadius: '0.25rem',
              marginBottom: '0.35rem',
              color: secondaryColor,
              fontWeight: 700,
              fontSize: '0.7rem',
            }}
          >
            OFFICIAL EMBOSS STAMP
          </div>
          <strong>School Seal & Stamp</strong>
          <span style={{ display: 'block', color: '#64748B', fontSize: '0.7rem' }}>
            Issued: {new Date(meta.generatedAt).toLocaleDateString()}
          </span>
        </div>
      </footer>
    </div>
  );
};

