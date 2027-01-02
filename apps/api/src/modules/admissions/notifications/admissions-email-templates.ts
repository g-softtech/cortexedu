export type AdmissionsEmailEventType =
  | "APPLICATION_SUBMITTED"
  | "APPLICATION_ACKNOWLEDGED"
  | "STAGE_ADVANCED"
  | "APPLICATION_WAITLISTED"
  | "APPLICATION_REJECTED"
  | "TRACKING_TOKEN_REISSUED";

export interface AdmissionsEmailTemplateContext {
  schoolName: string;
  applicantName: string;
  guardianName: string;
  applicationRef: string;
  stageLabel?: string;
  comments?: string;
  trackingUrl?: string;
}

export function buildAdmissionsEmailTemplate(
  eventType: AdmissionsEmailEventType,
  ctx: AdmissionsEmailTemplateContext
): { subject: string; body: string } {
  const greeting = `Dear ${ctx.guardianName || "Parent/Guardian"},`;
  const footer = `\n\nRegards,\n${ctx.schoolName} Admissions`;

  switch (eventType) {
    case "APPLICATION_SUBMITTED":
      return {
        subject: `${ctx.schoolName} — Application Received (${ctx.applicationRef})`,
        body: `${greeting}\n\nWe have received the admission application for ${ctx.applicantName}.\nApplication Reference: ${ctx.applicationRef}\n\n${ctx.trackingUrl ? `Track your application here: ${ctx.trackingUrl}` : "You can check your application status using your private tracking link."}${footer}`,
      };
    case "APPLICATION_ACKNOWLEDGED":
      return {
        subject: `${ctx.schoolName} — Application Acknowledged (${ctx.applicationRef})`,
        body: `${greeting}\n\nThe admission application for ${ctx.applicantName} (${ctx.applicationRef}) has been acknowledged and is now under review.${footer}`,
      };
    case "STAGE_ADVANCED":
      return {
        subject: `${ctx.schoolName} — Application Update (${ctx.applicationRef})`,
        body: `${greeting}\n\nThe application for ${ctx.applicantName} (${ctx.applicationRef}) has progressed${ctx.stageLabel ? ` to stage: ${ctx.stageLabel}` : ""}.${ctx.comments ? `\n\nNotes: ${ctx.comments}` : ""}${footer}`,
      };
    case "APPLICATION_WAITLISTED":
      return {
        subject: `${ctx.schoolName} — Application Waitlisted (${ctx.applicationRef})`,
        body: `${greeting}\n\nThe application for ${ctx.applicantName} (${ctx.applicationRef}) has been placed on the waitlist.${ctx.comments ? `\n\nNotes: ${ctx.comments}` : ""}${footer}`,
      };
    case "APPLICATION_REJECTED":
      return {
        subject: `${ctx.schoolName} — Application Decision (${ctx.applicationRef})`,
        body: `${greeting}\n\nThank you for applying to ${ctx.schoolName}. Unfortunately, the application for ${ctx.applicantName} (${ctx.applicationRef}) was not successful at this time.${ctx.comments ? `\n\nNotes: ${ctx.comments}` : ""}${footer}`,
      };
    case "TRACKING_TOKEN_REISSUED":
      return {
        subject: `${ctx.schoolName} — Tracking Link Reissued (${ctx.applicationRef})`,
        body: `${greeting}\n\nA new private tracking link has been issued for ${ctx.applicantName} (${ctx.applicationRef}). Any previous tracking link is no longer valid.${ctx.trackingUrl ? `\n\nTrack your application here: ${ctx.trackingUrl}` : ""}${footer}`,
      };
  }
}
