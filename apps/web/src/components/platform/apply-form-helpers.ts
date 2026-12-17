export interface ApplyFormValues {
  schoolName: string;
  organizationName: string;
  schoolType: string;
  primaryCampusName: string;
  estimatedStudentCount: string;
  countryState: string;
  websiteUrl: string;
  applicantFirstName: string;
  applicantLastName: string;
  applicantEmail: string;
  applicantPhone: string;
  applicantRoleTitle: string;
  applicantNotes: string;
  proposedAdminSameAsApplicant: boolean;
  proposedAdminFirstName: string;
  proposedAdminLastName: string;
  proposedAdminEmail: string;
  proposedAdminPhone: string;
  honeypot: string;
}

export function buildSchoolApplicationPayload(values: ApplyFormValues): Record<string, any> {
  const payload: Record<string, any> = {
    schoolName: values.schoolName.trim(),
    primaryCampusName: values.primaryCampusName.trim(),
    countryState: values.countryState.trim(),
    applicantFirstName: values.applicantFirstName.trim(),
    applicantLastName: values.applicantLastName.trim(),
    applicantEmail: values.applicantEmail.trim(),
    applicantPhone: values.applicantPhone.trim(),
    applicantRoleTitle: values.applicantRoleTitle.trim(),
    proposedAdminSameAsApplicant: Boolean(values.proposedAdminSameAsApplicant),
    website_hp: values.honeypot,
  };

  if (values.organizationName.trim()) payload.organizationName = values.organizationName.trim();
  if (values.schoolType) payload.schoolType = values.schoolType;
  if (values.estimatedStudentCount.trim()) {
    const count = Number(values.estimatedStudentCount.trim());
    if (!Number.isFinite(count) || count < 1) {
      throw new Error('Estimated student count must be a positive number.');
    }
    payload.estimatedStudentCount = Math.floor(count);
  }
  if (values.websiteUrl.trim()) payload.websiteUrl = values.websiteUrl.trim();
  if (values.applicantNotes.trim()) payload.applicantNotes = values.applicantNotes.trim();

  if (!values.proposedAdminSameAsApplicant) {
    if (
      !values.proposedAdminFirstName.trim() ||
      !values.proposedAdminLastName.trim() ||
      !values.proposedAdminEmail.trim()
    ) {
      throw new Error('Please provide the proposed initial School Administrator name and email.');
    }
    payload.proposedAdminFirstName = values.proposedAdminFirstName.trim();
    payload.proposedAdminLastName = values.proposedAdminLastName.trim();
    payload.proposedAdminEmail = values.proposedAdminEmail.trim();
    if (values.proposedAdminPhone.trim()) {
      payload.proposedAdminPhone = values.proposedAdminPhone.trim();
    }
  }

  return payload;
}
