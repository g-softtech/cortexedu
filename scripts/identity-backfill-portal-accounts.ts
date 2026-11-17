/**
 * SchoolOS v2 — Unified Parent and Student Portal (Stage 1)
 * Identity Link Inspection & Safe Backfill Dry-Run Tool
 *
 * CRITICAL SAFETY DIRECTIVE:
 * - This tool is STRICTLY READ-ONLY in Stage 1.
 * - Automatic account linking is EXPLICITLY DISABLED.
 * - Dry-run is the default and only allowed operational mode.
 * - Under no circumstances will Users be created, or Guardian.userId / Student.userId updated.
 * - The --execute flag is blocked and will fail safely without modifying data.
 */

import { PrismaClient } from "../packages/database/dist/index.js";

interface ClassificationReport {
  recordId: string;
  domainType: "GUARDIAN" | "STUDENT";
  tenantId: string;
  schoolId?: string | null;
  identifier: string; // email or studentNumber
  name: string;
  classification:
    | "CONFIRMED_EXISTING_LINK"
    | "POTENTIAL_CANDIDATE_HUMAN_VERIFICATION_REQUIRED"
    | "AMBIGUOUS_MULTIPLE_USERS"
    | "CONFLICT_USER_ALREADY_LINKED"
    | "CONFLICT_NO_TENANT_MEMBERSHIP"
    | "CONFLICT_NO_SCHOOL_ACCESS"
    | "UNLINKED_NO_USER_FOUND"
    | "UNLINKED_EXCLUDED_FROM_CONSIDERATION";
  reason: string;
  candidateUserId?: string | null;
  candidateUserEmail?: string | null;
  candidateDetails?: Record<string, any>;
}

export interface InspectionSummary {
  status: "COMPLETED" | "FAILED";
  mode: "DRY_RUN";
  timestamp: string;
  tenantFilter: string | null;
  summary: {
    guardians: {
      total: number;
      confirmedExistingLinks: number;
      potentialCandidatesHumanVerificationRequired: number;
      ambiguousMatches: number;
      conflicts: number;
      unlinkedNoUserFound: number;
      excludedFromConsideration: number;
    };
    students: {
      total: number;
      confirmedExistingLinks: number;
      potentialCandidatesHumanVerificationRequired: number;
      ambiguousMatches: number;
      conflicts: number;
      unlinkedNoUserFound: number;
      excludedFromConsideration: number;
    };
  };
  reports: ClassificationReport[];
}

export async function runIdentityInspection(options: {
  tenantId?: string;
  execute?: boolean;
  prisma?: PrismaClient;
}): Promise<InspectionSummary> {
  // Safety guard: Stage 1 strictly prohibits execution
  if (options.execute) {
    throw new Error(
      "SAFETY VIOLATION: Execution mode is explicitly DISABLED in Stage 1. " +
      "Automatic account linking is unauthorized. Stage 1 authorizes dry-run reporting only."
    );
  }

  const prisma = options.prisma || new PrismaClient();
  const shouldDisconnect = !options.prisma;

  try {
    const tenantFilter = options.tenantId || null;
    const reports: ClassificationReport[] = [];

    // Summary counts
    const guardianSummary = {
      total: 0,
      confirmedExistingLinks: 0,
      potentialCandidatesHumanVerificationRequired: 0,
      ambiguousMatches: 0,
      conflicts: 0,
      unlinkedNoUserFound: 0,
      excludedFromConsideration: 0,
    };

    const studentSummary = {
      total: 0,
      confirmedExistingLinks: 0,
      potentialCandidatesHumanVerificationRequired: 0,
      ambiguousMatches: 0,
      conflicts: 0,
      unlinkedNoUserFound: 0,
      excludedFromConsideration: 0,
    };

    // -------------------------------------------------------------
    // 1. INSPECT GUARDIAN RECORDS
    // -------------------------------------------------------------
    const guardianWhere: any = {};
    if (tenantFilter) {
      guardianWhere.tenantId = tenantFilter;
    }

    const guardians = await prisma.guardian.findMany({
      where: guardianWhere,
      include: {
        user: true,
        tenant: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    guardianSummary.total = guardians.length;

    for (const guardian of guardians) {
      const fullName = `${guardian.firstName} ${guardian.lastName}`.trim();

      // Case 1: Already linked
      if (guardian.userId) {
        guardianSummary.confirmedExistingLinks++;
        reports.push({
          recordId: guardian.id,
          domainType: "GUARDIAN",
          tenantId: guardian.tenantId,
          identifier: guardian.email || "NO_EMAIL",
          name: fullName,
          classification: "CONFIRMED_EXISTING_LINK",
          reason: "Guardian record already linked to User account",
          candidateUserId: guardian.userId,
          candidateUserEmail: guardian.user?.email || null,
        });
        continue;
      }

      // Case 2: Excluded (no email)
      if (!guardian.email || !guardian.email.trim()) {
        guardianSummary.excludedFromConsideration++;
        reports.push({
          recordId: guardian.id,
          domainType: "GUARDIAN",
          tenantId: guardian.tenantId,
          identifier: "EMPTY_EMAIL",
          name: fullName,
          classification: "UNLINKED_EXCLUDED_FROM_CONSIDERATION",
          reason: "Guardian record lacks an email address; cannot evaluate candidate without verified contact",
        });
        continue;
      }

      // Case 3: Evaluate User candidates by exact normalized email
      const normalizedEmail = guardian.email.trim().toLowerCase();
      const candidateUsers = await prisma.user.findMany({
        where: { email: normalizedEmail },
        include: {
          tenantMemberships: true,
          guardians: { where: { tenantId: guardian.tenantId } },
        },
      });

      if (candidateUsers.length === 0) {
        guardianSummary.unlinkedNoUserFound++;
        reports.push({
          recordId: guardian.id,
          domainType: "GUARDIAN",
          tenantId: guardian.tenantId,
          identifier: guardian.email,
          name: fullName,
          classification: "UNLINKED_NO_USER_FOUND",
          reason: "No user account exists matching guardian email address",
        });
        continue;
      }

      if (candidateUsers.length > 1) {
        guardianSummary.ambiguousMatches++;
        reports.push({
          recordId: guardian.id,
          domainType: "GUARDIAN",
          tenantId: guardian.tenantId,
          identifier: guardian.email,
          name: fullName,
          classification: "AMBIGUOUS_MULTIPLE_USERS",
          reason: "Multiple user accounts found with identical email; requires manual investigation",
          candidateDetails: {
            candidateUserIds: candidateUsers.map((u) => u.id),
          },
        });
        continue;
      }

      const candidateUser = candidateUsers[0];

      // Check for conflicts: Is the candidate User already linked to another Guardian in this tenant?
      if (candidateUser.guardians.length > 0) {
        guardianSummary.conflicts++;
        reports.push({
          recordId: guardian.id,
          domainType: "GUARDIAN",
          tenantId: guardian.tenantId,
          identifier: guardian.email,
          name: fullName,
          classification: "CONFLICT_USER_ALREADY_LINKED",
          reason: `Matching user is already linked to Guardian profile (${candidateUser.guardians[0].id}) in this tenant`,
          candidateUserId: candidateUser.id,
          candidateUserEmail: candidateUser.email,
        });
        continue;
      }

      // Check tenant membership
      const hasMembership = candidateUser.tenantMemberships.some(
        (m) => m.tenantId === guardian.tenantId && m.status === "ACTIVE"
      );

      if (!hasMembership) {
        guardianSummary.conflicts++;
        reports.push({
          recordId: guardian.id,
          domainType: "GUARDIAN",
          tenantId: guardian.tenantId,
          identifier: guardian.email,
          name: fullName,
          classification: "CONFLICT_NO_TENANT_MEMBERSHIP",
          reason: "User account exists with matching email but lacks an active membership in this tenant",
          candidateUserId: candidateUser.id,
          candidateUserEmail: candidateUser.email,
        });
        continue;
      }

      // Candidate identified, but REQUIRES human verification before linking
      guardianSummary.potentialCandidatesHumanVerificationRequired++;
      reports.push({
        recordId: guardian.id,
        domainType: "GUARDIAN",
        tenantId: guardian.tenantId,
        identifier: guardian.email,
        name: fullName,
        classification: "POTENTIAL_CANDIDATE_HUMAN_VERIFICATION_REQUIRED",
        reason: "Exact email match with active tenant membership found; requires authenticated human verification",
        candidateUserId: candidateUser.id,
        candidateUserEmail: candidateUser.email,
        candidateDetails: {
          userFirstName: candidateUser.firstName,
          userLastName: candidateUser.lastName,
          userIsActive: candidateUser.isActive,
          userLastLoginAt: candidateUser.lastLoginAt,
        },
      });
    }

    // -------------------------------------------------------------
    // 2. INSPECT STUDENT RECORDS
    // -------------------------------------------------------------
    const studentWhere: any = {};
    if (tenantFilter) {
      studentWhere.tenantId = tenantFilter;
    }

    const students = await prisma.student.findMany({
      where: studentWhere,
      include: {
        user: true,
      },
      orderBy: { createdAt: "asc" },
    });

    studentSummary.total = students.length;

    for (const student of students) {
      const fullName = `${student.firstName} ${student.lastName}`.trim();

      // Case 1: Already linked
      if (student.userId) {
        studentSummary.confirmedExistingLinks++;
        reports.push({
          recordId: student.id,
          domainType: "STUDENT",
          tenantId: student.tenantId,
          schoolId: student.schoolId,
          identifier: student.studentNumber,
          name: fullName,
          classification: "CONFIRMED_EXISTING_LINK",
          reason: "Student record already linked to User account",
          candidateUserId: student.userId,
          candidateUserEmail: student.user?.email || null,
        });
        continue;
      }

      // Case 2: In Nigerian K-12 systems, students do not maintain personal emails.
      // Therefore, students without personal email addresses are excluded from auto-matching
      // and designated for school-controlled activation.
      studentSummary.excludedFromConsideration++;
      reports.push({
        recordId: student.id,
        domainType: "STUDENT",
        tenantId: student.tenantId,
        schoolId: student.schoolId,
        identifier: student.studentNumber,
        name: fullName,
        classification: "UNLINKED_EXCLUDED_FROM_CONSIDERATION",
        reason: "Student profile lacks external personal email; requires school-controlled provisioning slip",
      });
    }

    return {
      status: "COMPLETED",
      mode: "DRY_RUN",
      timestamp: new Date().toISOString(),
      tenantFilter,
      summary: {
        guardians: guardianSummary,
        students: studentSummary,
      },
      reports,
    };
  } finally {
    if (shouldDisconnect) {
      await prisma.$disconnect();
    }
  }
}

// CLI Execution Entrypoint
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("identity-backfill-portal-accounts.ts")) {
  const args = process.argv.slice(2);
  const tenantIndex = args.indexOf("--tenant-id");
  const tenantId = tenantIndex !== -1 && args[tenantIndex + 1] ? args[tenantIndex + 1] : undefined;
  const isExecute = args.includes("--execute");

  runIdentityInspection({ tenantId, execute: isExecute })
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error(JSON.stringify({
        status: "FAILED",
        error: err.message,
        timestamp: new Date().toISOString(),
      }, null, 2));
      process.exit(1);
    });
}
