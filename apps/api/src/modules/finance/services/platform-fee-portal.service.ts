import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from "@nestjs/common";
import {
  db,
  Prisma,
  FinPlatformFeeStatus,
  FinAllocationStatus,
  FinAllocationType,
  FinAllocationChannel,
  FinPaymentSettlementStatus,
  FinSuspenseStatus,
  FinDisputeStatus,
  FinManualRemittanceStatus,
  FinExceptionStatus,
  FinExceptionSeverity,
  FinRecoveryAttemptStatus,
  EnrollmentStatus,
} from "@schoolos/database";
import { PlatformFeeAllocationSubledgerService } from "./platform-fee-allocation-subledger.service.js";
import {
  QueryPlatformSchoolsDirectoryDto,
  QuerySchoolAssessmentsDto,
} from "../dto/platform-fee-allocation.dto.js";

export interface PlatformWideOverviewResult {
  totalSchoolsAssessed: number;
  totalBillableEnrolledChildren: number;
  effectiveFeeRate: number;
  currency: string;
  totalAssessedLiability: number;
  totalConfirmedCollections: number;
  totalActualSettledRecoveries: number;
  totalOutstandingLiabilities: number;
  freelySettledRecoveries: number;
  totalFailedOrUnresolvedRecoveries: number;
  totalOverRecoveriesAndSuspense: number;
  totalDisputedAmount: number;
  totalCompensatingReversals: number;
  totalPendingRemittancesCount: number;
  totalPendingRemittancesAmount: number;
  totalVerifiedRemittancesCount: number;
  totalVerifiedRemittancesAmount: number;
  totalReconciliationExceptions: number;
  criticalExceptionsCount: number;
  highExceptionsCount: number;
  mediumExceptionsCount: number;
  lowExceptionsCount: number;
  activeUnresolvedAttemptsCount: number;
  channelBreakdown: {
    channel: string;
    totalAmount: number;
    count: number;
  }[];
  generatedAt: string;
}

export interface SchoolDirectoryItem {
  schoolId: string;
  schoolName: string;
  schoolCode: string;
  tenantId: string;
  tenantName: string;
  enrolledStudentCount: number;
  assessedChildCount: number;
  totalAssessed: number;
  totalRecovered: number;
  totalSettled: number;
  totalOutstanding: number;
  hasRegisteredPaymentMethod: boolean;
  hasActiveMandate: boolean;
  ownershipType?: string;
  cardBrand?: string;
  maskedPan?: string;
  mandateStatus?: string;
  openSuspenseAmount: number;
  openDisputeAmount: number;
  pendingRemittanceAmount: number;
  unresolvedAttemptsCount: number;
  hasUnresolvedAttempt: boolean;
  statusBadge: "HEALTHY" | "OUTSTANDING_BALANCE" | "MISSING_PAYMENT_METHOD" | "ACTIVE_DISPUTES" | "UNRESOLVED_ATTEMPTS";
}

@Injectable()
export class PlatformFeePortalService {
  constructor(
    private readonly subledgerService: PlatformFeeAllocationSubledgerService
  ) {}

  async resolveTermIdsForPeriod(
    academicYearId?: string,
    academicTermId?: string
  ): Promise<string[] | undefined> {
    if (academicTermId) {
      if (academicYearId) {
        const term = await db.academicTerm.findFirst({
          where: { id: academicTermId, academicYearId },
          select: { id: true },
        });
        if (!term) {
          throw new BadRequestException(
            "Selected academicTermId does not belong to the specified academicYearId."
          );
        }
      }
      return [academicTermId];
    }
    if (academicYearId) {
      const terms = await db.academicTerm.findMany({
        where: { academicYearId },
        select: { id: true },
      });
      return terms.map((t: { id: string }) => t.id);
    }
    return undefined;
  }

  /**
   * Platform-Wide Financial Overview
   * Restricted strictly to PLATFORM_OPERATOR and SUPER_ADMIN.
   */
  async getPlatformWideOverview(
    academicTermId?: string,
    academicYearId?: string
  ): Promise<PlatformWideOverviewResult> {
    const whereAssessment: Prisma.FinPlatformFeeAssessmentWhereInput = {};
    const whereAllocation: Prisma.FinPlatformFeeAllocationWhereInput = {};
    const whereSuspense: Prisma.FinPlatformFeeSuspenseEntryWhereInput = {
      status: FinSuspenseStatus.OPEN_PENDING_INVESTIGATION,
    };
    const whereDispute: Prisma.FinPlatformFeeDisputeWhereInput = {
      status: { in: [FinDisputeStatus.OPEN_UNDER_REVIEW, FinDisputeStatus.EVIDENCE_SUBMITTED] },
    };
    const whereRemittance: Prisma.FinManualRemittanceClaimWhereInput = {};

    const termIds = await this.resolveTermIdsForPeriod(academicYearId, academicTermId);
    if (termIds !== undefined) {
      const termFilter = termIds.length === 1 ? termIds[0] : { in: termIds };
      whereAssessment.academicTermId = termFilter;
      whereAllocation.academicTermId = termFilter;
      whereSuspense.academicTermId = termFilter;
      whereDispute.assessment = { academicTermId: termFilter };
      whereRemittance.academicTermId = termFilter;
    }

    const [
      assessments,
      allocations,
      openSuspenseEntries,
      activeDisputes,
      pendingRemittances,
      verifiedRemittances,
      exceptions,
      unresolvedAttempts,
      schoolsWithAssessments,
    ] = await Promise.all([
      db.finPlatformFeeAssessment.findMany({ where: whereAssessment }),
      db.finPlatformFeeAllocation.findMany({ where: whereAllocation }),
      db.finPlatformFeeSuspenseEntry.findMany({ where: whereSuspense }),
      db.finPlatformFeeDispute.findMany({ where: whereDispute }),
      db.finManualRemittanceClaim.findMany({
        where: { ...whereRemittance, status: FinManualRemittanceStatus.PENDING_VERIFICATION },
      }),
      db.finManualRemittanceClaim.findMany({
        where: { ...whereRemittance, status: { in: [FinManualRemittanceStatus.VERIFIED, FinManualRemittanceStatus.ALLOCATED] } },
      }),
      db.finReconciliationException.findMany({
        where: { status: { in: [FinExceptionStatus.OPEN_DETECTED, FinExceptionStatus.ROUTED_TO_INVESTIGATION] } },
      }),
      db.finPlatformFeeRecoveryAttempt.findMany({
        where: {
          status: { in: [FinRecoveryAttemptStatus.DISPATCH_PREPARED, FinRecoveryAttemptStatus.DISPATCHED_SIMULATED, FinRecoveryAttemptStatus.UNRESOLVED] },
        },
      }),
      db.finPlatformFeeAssessment.groupBy({
        by: ["schoolId"],
        where: whereAssessment,
      }),
    ]);

    let totalAssessed = 0;
    let totalRecovered = 0;
    let totalOutstanding = 0;

    for (const a of assessments) {
      totalAssessed += Number(a.assessedAmount);
      totalRecovered += Number(a.recoveredAmount);
      totalOutstanding += Number(a.outstandingAmount);
    }

    let grossConfirmedRecoveries = 0;
    let totalActualSettled = 0;
    let totalCompensatingReversals = 0;
    let totalFailedOrUnresolved = 0;
    const channelMap = new Map<string, { totalAmount: number; count: number }>();

    for (const alloc of allocations) {
      const amt = Number(alloc.allocatedAmount);
      const ch = alloc.channel || "UNKNOWN";

      if (!channelMap.has(ch)) {
        channelMap.set(ch, { totalAmount: 0, count: 0 });
      }
      const entry = channelMap.get(ch)!;

      if (alloc.allocationType === FinAllocationType.RECOVERY) {
        if (
          alloc.status === FinAllocationStatus.SETTLEMENT_CONFIRMED ||
          alloc.status === FinAllocationStatus.TRANSACTION_SUCCEEDED ||
          alloc.status === FinAllocationStatus.REVERSED ||
          alloc.status === FinAllocationStatus.REFUNDED ||
          alloc.status === FinAllocationStatus.CHARGED_BACK ||
          alloc.status === FinAllocationStatus.DISPUTED
        ) {
          grossConfirmedRecoveries += amt;
          entry.totalAmount += amt;
          entry.count += 1;
        }

        if (alloc.status === FinAllocationStatus.SETTLEMENT_CONFIRMED) {
          totalActualSettled += amt;
        }

        if (
          alloc.status === FinAllocationStatus.OUTCOME_UNKNOWN ||
          alloc.status === FinAllocationStatus.RECONCILIATION_REQUIRED ||
          alloc.status === FinAllocationStatus.TRANSACTION_FAILED
        ) {
          totalFailedOrUnresolved += amt;
        }
      } else {
        totalCompensatingReversals += amt;
      }
    }

    const netConfirmed = Math.max(0, grossConfirmedRecoveries - totalCompensatingReversals);
    const totalOpenSuspense = openSuspenseEntries.reduce((s, e) => s + Number(e.amount), 0);
    const totalDisputed = activeDisputes.reduce((s, d) => s + Number(d.disputedAmount), 0);
    const freelySettled = Math.max(0, netConfirmed - totalDisputed);

    const pendingRemitAmt = pendingRemittances.reduce((s, r) => s + Number(r.claimedAmount), 0);
    const verifiedRemitAmt = verifiedRemittances.reduce((s, r) => s + Number(r.claimedAmount), 0);

    const criticalCount = exceptions.filter((e) => e.severity === FinExceptionSeverity.CRITICAL).length;
    const highCount = exceptions.filter((e) => e.severity === FinExceptionSeverity.HIGH).length;
    const medCount = exceptions.filter((e) => e.severity === FinExceptionSeverity.MEDIUM).length;
    const lowCount = exceptions.filter((e) => e.severity === FinExceptionSeverity.LOW).length;

    const channelBreakdown = Array.from(channelMap.entries()).map(([channel, val]) => ({
      channel,
      totalAmount: Math.round(val.totalAmount * 100) / 100,
      count: val.count,
    }));

    return {
      totalSchoolsAssessed: schoolsWithAssessments.length,
      totalBillableEnrolledChildren: assessments.length,
      effectiveFeeRate: 1000.0,
      currency: "NGN",
      totalAssessedLiability: Math.round(totalAssessed * 100) / 100,
      totalConfirmedCollections: Math.round(netConfirmed * 100) / 100,
      totalActualSettledRecoveries: Math.round(totalActualSettled * 100) / 100,
      totalOutstandingLiabilities: Math.round(totalOutstanding * 100) / 100,
      freelySettledRecoveries: Math.round(freelySettled * 100) / 100,
      totalFailedOrUnresolvedRecoveries: Math.round(totalFailedOrUnresolved * 100) / 100,
      totalOverRecoveriesAndSuspense: Math.round(totalOpenSuspense * 100) / 100,
      totalDisputedAmount: Math.round(totalDisputed * 100) / 100,
      totalCompensatingReversals: Math.round(totalCompensatingReversals * 100) / 100,
      totalPendingRemittancesCount: pendingRemittances.length,
      totalPendingRemittancesAmount: Math.round(pendingRemitAmt * 100) / 100,
      totalVerifiedRemittancesCount: verifiedRemittances.length,
      totalVerifiedRemittancesAmount: Math.round(verifiedRemitAmt * 100) / 100,
      totalReconciliationExceptions: exceptions.length,
      criticalExceptionsCount: criticalCount,
      highExceptionsCount: highCount,
      mediumExceptionsCount: medCount,
      lowExceptionsCount: lowCount,
      activeUnresolvedAttemptsCount: unresolvedAttempts.length,
      channelBreakdown,
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Platform Schools Directory with Multi-School Financial Status
   * Restricted strictly to PLATFORM_OPERATOR and SUPER_ADMIN.
   */
  async getPlatformSchoolsDirectory(
    query: QueryPlatformSchoolsDirectoryDto
  ): Promise<{ items: SchoolDirectoryItem[]; total: number; limit: number; offset: number }> {
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 50));
    const offset = Math.max(0, Number(query.offset) || 0);

    const whereSchool: Prisma.SchoolWhereInput = {};
    if (query.searchQuery && query.searchQuery.trim().length > 0) {
      const q = query.searchQuery.trim();
      whereSchool.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { code: { contains: q, mode: "insensitive" } },
      ];
    }

    const [allSchools, totalSchoolsCount] = await Promise.all([
      db.school.findMany({
        where: whereSchool,
        include: {
          tenant: { select: { id: true, name: true } },
        },
        orderBy: { name: "asc" },
      }),
      db.school.count({ where: whereSchool }),
    ]);

    // Query active payment methods and active enrollment counts for all returned schools
    const schoolIds = allSchools.map((s) => s.id);
    const [activePaymentMethods, enrollmentCounts] = await Promise.all([
      db.finSchoolPaymentMethod.findMany({
        where: {
          schoolId: { in: schoolIds },
          status: "ACTIVE",
        },
        include: {
          mandates: true,
        },
      }),
      schoolIds.length > 0
        ? db.studentEnrollment.groupBy({
            by: ["schoolId"],
            where: {
              schoolId: { in: schoolIds },
              status: EnrollmentStatus.ACTIVE,
            },
            _count: { _all: true },
          })
        : Promise.resolve([]),
    ]);

    const enrolledCountMap = new Map<string, number>(
      enrollmentCounts.map((row) => [row.schoolId, row._count._all])
    );

    const paymentMethodMap = new Map<string, any>();
    for (const pm of activePaymentMethods) {
      if (!paymentMethodMap.has(pm.schoolId)) {
        paymentMethodMap.set(pm.schoolId, pm);
      }
    }

    const directoryItems: SchoolDirectoryItem[] = [];

    for (const school of allSchools) {
      const liability = await this.subledgerService.getAuthoritativeSchoolLiability(
        school.id,
        query.academicTermId
      );

      const activeCard = paymentMethodMap.get(school.id);
      const hasCard = !!activeCard;
      const hasActiveMandate = !!activeCard?.mandates?.some(
        (m: any) => m.termsAccepted && m.isSchoolAuthorized && !m.isRevoked
      );

      let statusBadge: SchoolDirectoryItem["statusBadge"] = "HEALTHY";
      if (liability.authoritativeOutstanding > 0) {
        statusBadge = "OUTSTANDING_BALANCE";
      } else if (!hasCard || !hasActiveMandate) {
        statusBadge = "MISSING_PAYMENT_METHOD";
      } else if (liability.ledgerBreakdown.totalDisputedAmount > 0) {
        statusBadge = "ACTIVE_DISPUTES";
      } else if (liability.hasUnresolvedAttempts) {
        statusBadge = "UNRESOLVED_ATTEMPTS";
      }

      // Filter by requested status if provided
      if (query.status && query.status !== "ALL") {
        if (query.status === "HAS_OUTSTANDING" && liability.authoritativeOutstanding <= 0) continue;
        if (query.status === "ZERO_BALANCE" && liability.authoritativeOutstanding > 0) continue;
        if (query.status === "MISSING_PAYMENT_METHOD" && hasCard && hasActiveMandate) continue;
        if (query.status === "HAS_DISPUTES" && liability.ledgerBreakdown.totalDisputedAmount <= 0) continue;
      }

      directoryItems.push({
        schoolId: school.id,
        schoolName: school.name,
        schoolCode: school.code,
        tenantId: school.tenantId,
        tenantName: school.tenant?.name || "",
        enrolledStudentCount: enrolledCountMap.get(school.id) ?? 0,
        assessedChildCount: liability.assessmentsCount,
        totalAssessed: liability.totalAssessed,
        totalRecovered: liability.totalRecovered,
        totalSettled: liability.ledgerBreakdown.freelySettledRecoveries,
        totalOutstanding: liability.authoritativeOutstanding,
        hasRegisteredPaymentMethod: hasCard,
        hasActiveMandate,
        ownershipType: activeCard?.ownershipType,
        cardBrand: activeCard?.cardBrand,
        maskedPan: activeCard?.maskedPan,
        mandateStatus: hasActiveMandate ? "ACTIVE" : hasCard ? "PENDING_AUTHORIZATION" : "NONE",
        openSuspenseAmount: liability.ledgerBreakdown.totalOpenSuspense,
        openDisputeAmount: liability.ledgerBreakdown.totalDisputedAmount,
        pendingRemittanceAmount: liability.ledgerBreakdown.totalPendingRemittanceAmount,
        unresolvedAttemptsCount: liability.hasUnresolvedAttempts ? 1 : 0,
        hasUnresolvedAttempt: liability.hasUnresolvedAttempts,
        statusBadge,
      });
    }

    const paged = directoryItems.slice(offset, offset + limit);

    return {
      items: paged,
      total: directoryItems.length,
      limit,
      offset,
    };
  }

  /**
   * Child-Level Assessment Breakdown with Itemized Recovery Ledger
   * Authorized for School Owner (own school) and Platform Operator (any school).
   */
  async getSchoolAssessmentsList(
    schoolId: string,
    query: QuerySchoolAssessmentsDto
  ): Promise<{ items: any[]; total: number; limit: number; offset: number }> {
    const limit = Math.max(1, Math.min(200, Number(query.limit) || 50));
    const offset = Math.max(0, Number(query.offset) || 0);

    const where: Prisma.FinPlatformFeeAssessmentWhereInput = { schoolId };
    const dirTermIds = await this.resolveTermIdsForPeriod(query.academicYearId, query.academicTermId);
    if (dirTermIds !== undefined) {
      where.academicTermId = dirTermIds.length === 1 ? dirTermIds[0] : { in: dirTermIds };
    }
    if (query.status) {
      where.status = query.status as FinPlatformFeeStatus;
    }

    if (query.searchQuery && query.searchQuery.trim().length > 0) {
      const q = query.searchQuery.trim();
      where.student = {
        OR: [
          { firstName: { contains: q, mode: "insensitive" } },
          { lastName: { contains: q, mode: "insensitive" } },
          { studentNumber: { contains: q, mode: "insensitive" } },
        ],
      };
    }

    const [assessments, total] = await Promise.all([
      db.finPlatformFeeAssessment.findMany({
        where,
        include: {
          student: {
            select: {
              id: true,
              studentNumber: true,
              firstName: true,
              lastName: true,
              middleName: true,
              status: true,
              enrollments: {
                where: { status: "ACTIVE" },
                select: {
                  class: { select: { name: true } },
                  classArm: { select: { name: true } },
                },
                take: 1,
              },
            },
          },
          academicTerm: {
            select: {
              id: true,
              name: true,
              academicYear: { select: { name: true } },
            },
          },
          allocations: {
            select: {
              id: true,
              clientReference: true,
              providerReference: true,
              channel: true,
              allocatedAmount: true,
              status: true,
              settlementStatus: true,
              createdAt: true,
            },
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
        skip: offset,
        take: limit,
      }),
      db.finPlatformFeeAssessment.count({ where }),
    ]);

    const items = assessments.map((a) => {
      const studentName = `${a.student.lastName}, ${a.student.firstName}${a.student.middleName ? " " + a.student.middleName : ""}`;
      const activeEnrollment = a.student.enrollments?.[0];
      const className = activeEnrollment
        ? `${activeEnrollment.class.name}${activeEnrollment.classArm ? " - " + activeEnrollment.classArm.name : ""}`
        : "Unassigned";

      return {
        id: a.id,
        studentId: a.studentId,
        studentNumber: a.student.studentNumber,
        studentName,
        className,
        academicTermId: a.academicTermId,
        termName: `${a.academicTerm.academicYear.name} - ${a.academicTerm.name}`,
        assessedAmount: Number(a.assessedAmount),
        recoveredAmount: Number(a.recoveredAmount),
        outstandingAmount: Number(a.outstandingAmount),
        status: a.status,
        assessedAt: a.assessedAt,
        recoveredAt: a.recoveredAt,
        allocationsCount: a.allocations.length,
        allocations: a.allocations.map((alloc) => ({
          id: alloc.id,
          clientReference: alloc.clientReference,
          providerReference: alloc.providerReference,
          channel: alloc.channel,
          allocatedAmount: Number(alloc.allocatedAmount),
          status: alloc.status,
          settlementStatus: alloc.settlementStatus,
          createdAt: alloc.createdAt,
        })),
      };
    });

    return { items, total, limit, offset };
  }

  /**
   * School Payment Methods and Mandate Transparency
   * Authorized for School Owner (own school) and Platform Operator.
   */
  async getSchoolPaymentMethodsOverview(schoolId: string) {
    const [methods, recentAttempts] = await Promise.all([
      db.finSchoolPaymentMethod.findMany({
        where: { schoolId },
        include: {
          mandates: { orderBy: { createdAt: "desc" } },
          auditLogs: { orderBy: { createdAt: "desc" }, take: 10 },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.finPlatformFeeRecoveryAttempt.findMany({
        where: { schoolId },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
    ]);

    return {
      schoolId,
      paymentMethods: methods.map((m) => ({
        id: m.id,
        ownershipType: m.ownershipType,
        cardBrand: m.cardBrand,
        maskedPan: m.maskedPan,
        last4: m.last4,
        expiryMonth: m.expiryMonth,
        expiryYear: m.expiryYear,
        provider: m.provider,
        status: m.status,
        verificationStatus: m.verificationStatus,
        isChargeEligible: m.isChargeEligible,
        cardholderName: m.cardholderName,
        cardholderRole: m.cardholderRole,
        registeredAt: m.createdAt,
        mandates: m.mandates.map((mand) => ({
          id: mand.id,
          mandateReference: mand.mandateReference,
          ownershipType: mand.ownershipType,
          scope: mand.scope,
          captureMethod: mand.captureMethod,
          termsAccepted: mand.termsAccepted,
          cardholderConsentedAt: mand.cardholderConsentedAt,
          isSchoolAuthorized: mand.isSchoolAuthorized,
          schoolAuthorizedAt: mand.schoolAuthorizedAt,
          schoolAuthorizationReference: mand.schoolAuthorizationReference,
          isRevoked: mand.isRevoked,
          revokedAt: mand.revokedAt,
          revocationReason: mand.revocationReason,
          status:
            mand.isRevoked
              ? "REVOKED"
              : mand.termsAccepted && mand.isSchoolAuthorized
              ? "ACTIVE"
              : "PENDING_AUTHORIZATION",
        })),
        auditLogs: m.auditLogs.map((log) => ({
          id: log.id,
          action: log.action,
          performedByUserId: log.performedByUserId,
          details: log.details,
          timestamp: log.createdAt,
        })),
      })),
      recentRecoveryAttempts: recentAttempts.map((att) => ({
        id: att.id,
        attemptReference: att.attemptReference,
        strategy: att.strategy,
        requestedAmount: Number(att.requestedAmount),
        eligibleAmount: Number(att.eligibleAmount),
        status: att.status,
        rejectionReason: att.rejectionReason,
        assessmentIds: att.assessmentIds,
        createdAt: att.createdAt,
      })),
      nextScheduledCollection: {
        isScheduled: false,
        note: "No automated recurring debit configured. Operations run on-demand or during term assessment runs.",
      },
    };
  }

  /**
   * Reconciled School Financial Statement
   */
  async generateSchoolFinancialStatement(schoolId: string, academicTermId?: string) {
    const school = await db.school.findUnique({
      where: { id: schoolId },
      include: { tenant: true },
    });

    if (!school) {
      throw new NotFoundException(`School ${schoolId} not found.`);
    }

    const liability = await this.subledgerService.getAuthoritativeSchoolLiability(schoolId, academicTermId);

    let termInfo: any = null;
    if (academicTermId) {
      termInfo = await db.academicTerm.findUnique({
        where: { id: academicTermId },
        include: { academicYear: true },
      });
    }

    const [allocations, suspenseEntries, disputes, remittances] = await Promise.all([
      db.finPlatformFeeAllocation.findMany({
        where: { schoolId, ...(academicTermId ? { academicTermId } : {}) },
        orderBy: { createdAt: "desc" },
      }),
      db.finPlatformFeeSuspenseEntry.findMany({
        where: { schoolId, ...(academicTermId ? { academicTermId } : {}) },
        orderBy: { createdAt: "desc" },
      }),
      db.finPlatformFeeDispute.findMany({
        where: {
          schoolId,
          ...(academicTermId ? { assessment: { academicTermId } } : {}),
        },
        orderBy: { createdAt: "desc" },
      }),
      db.finManualRemittanceClaim.findMany({
        where: { schoolId, ...(academicTermId ? { academicTermId } : {}) },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const statementNumber = `PFS-${school.code.toUpperCase()}-${Date.now().toString().slice(-6)}`;

    // INDEPENDENT DUAL-SOURCE RECONCILIATION:
    // Source 1: Assessments table (debits/receivables)
    const sourceAssessmentAssessed = Math.round(liability.totalAssessed * 100) / 100;
    const sourceAssessmentRecovered = Math.round(liability.totalRecovered * 100) / 100;
    const sourceAssessmentOutstanding = Math.round(liability.authoritativeOutstanding * 100) / 100;

    // Source 2: Allocations Subledger table (credits/receipts/reversals)
    let subledgerGrossRecoveries = 0;
    let subledgerCompensatingReversals = 0;
    let subledgerSettledRecoveries = 0;

    for (const alloc of allocations) {
      const amt = Number(alloc.allocatedAmount);
      if (alloc.allocationType === FinAllocationType.RECOVERY) {
        if (
          alloc.status === FinAllocationStatus.SETTLEMENT_CONFIRMED ||
          alloc.status === FinAllocationStatus.TRANSACTION_SUCCEEDED ||
          alloc.status === FinAllocationStatus.REVERSED ||
          alloc.status === FinAllocationStatus.REFUNDED ||
          alloc.status === FinAllocationStatus.CHARGED_BACK ||
          alloc.status === FinAllocationStatus.DISPUTED
        ) {
          subledgerGrossRecoveries += amt;
        }
        if (
          alloc.status === FinAllocationStatus.SETTLEMENT_CONFIRMED ||
          alloc.settlementStatus === FinPaymentSettlementStatus.CONFIRMED
        ) {
          subledgerSettledRecoveries += amt;
        }
      } else {
        // Compensating entries: REVERSAL, REFUND, CHARGEBACK
        subledgerCompensatingReversals += amt;
      }
    }

    const subledgerNetRecoveries = Math.round((subledgerGrossRecoveries - subledgerCompensatingReversals) * 100) / 100;

    // Independent Reconciliation Check 1:
    // Cross-checks the net recovery in the subledger against the recovered sum across student assessments.
    const subledgerToAssessmentVariance = Math.round(Math.abs(sourceAssessmentRecovered - subledgerNetRecoveries) * 100) / 100;

    // Independent Reconciliation Check 2:
    // Cross-checks total assessed minus independent subledger net recoveries against authoritative outstanding.
    const subledgerBalanceVariance = Math.round(
      Math.abs(sourceAssessmentAssessed - (subledgerNetRecoveries + sourceAssessmentOutstanding)) * 100
    ) / 100;

    // Internal Row Arithmetic Check: Assessed - (Recovered + Outstanding) on assessment records
    const rowArithmeticVariance = Math.round(
      Math.abs(sourceAssessmentAssessed - (sourceAssessmentRecovered + sourceAssessmentOutstanding)) * 100
    ) / 100;

    // Overall Variance: Maximum of all cross-table discrepancy checks
    const variance = Math.max(subledgerToAssessmentVariance, subledgerBalanceVariance, rowArithmeticVariance);
    const isZeroVariance = variance === 0.0;

    return {
      statementNumber,
      schoolId: school.id,
      schoolName: school.name,
      schoolCode: school.code,
      tenantName: school.tenant.name,
      academicTerm: termInfo ? `${termInfo.academicYear.name} - ${termInfo.name}` : "All Active Terms",
      generatedAt: new Date().toISOString(),
      summary: {
        billableStudentsCount: liability.assessmentsCount,
        ratePerChild: 1000.0,
        currency: "NGN",
        totalAssessed: sourceAssessmentAssessed,
        totalRecovered: sourceAssessmentRecovered,
        totalOutstanding: sourceAssessmentOutstanding,
        freelySettledRecoveries: liability.ledgerBreakdown.freelySettledRecoveries,
        openSuspenseAmount: liability.ledgerBreakdown.totalOpenSuspense,
        totalDisputedAmount: liability.ledgerBreakdown.totalDisputedAmount,
        pendingRemittanceAmount: liability.ledgerBreakdown.totalPendingRemittanceAmount,
        isZeroVariance,
        variance,
        independentReconciliation: {
          subledgerGrossRecoveries: Math.round(subledgerGrossRecoveries * 100) / 100,
          subledgerCompensatingReversals: Math.round(subledgerCompensatingReversals * 100) / 100,
          subledgerNetRecoveries,
          subledgerSettledRecoveries: Math.round(subledgerSettledRecoveries * 100) / 100,
          subledgerToAssessmentVariance,
          subledgerBalanceVariance,
          rowArithmeticVariance,
          isIndependentLedgerVerified: isZeroVariance,
        },
      },
      itemizedAllocations: allocations.map((a) => ({
        id: a.id,
        clientReference: a.clientReference,
        providerReference: a.providerReference,
        channel: a.channel,
        type: a.allocationType,
        allocatedAmount: Number(a.allocatedAmount),
        status: a.status,
        settlementStatus: a.settlementStatus,
        createdAt: a.createdAt,
      })),
      suspenseEntries: suspenseEntries.map((s) => ({
        id: s.id,
        suspenseReference: s.suspenseReference,
        amount: Number(s.amount),
        reason: s.reason,
        status: s.status,
        createdAt: s.createdAt,
      })),
      disputes: disputes.map((d) => ({
        id: d.id,
        disputeReference: d.disputeReference,
        disputedAmount: Number(d.disputedAmount),
        disputeType: d.disputeType,
        status: d.status,
        evidenceDeadline: d.evidenceDeadline,
        createdAt: d.createdAt,
      })),
      manualRemittances: remittances.map((r) => ({
        id: r.id,
        claimReference: r.claimReference,
        claimedAmount: Number(r.claimedAmount),
        bankName: r.bankName,
        depositorName: r.depositorName,
        tellerOrTransactionRef: r.tellerOrTransactionRef,
        status: r.status,
        createdAt: r.createdAt,
      })),
    };
  }

  // =========================================================================
  // PLATFORM-WIDE RECONCILIATION QUEUES (PII-FREE, ADMIN-ONLY)
  // =========================================================================

  async getPlatformWideAllocations(query?: {
    schoolId?: string;
    channel?: FinAllocationChannel;
    status?: FinAllocationStatus;
    limit?: number;
    offset?: number;
  }) {
    const limit = query?.limit ? Math.min(100, Math.max(1, Number(query.limit))) : 50;
    const offset = query?.offset ? Math.max(0, Number(query.offset)) : 0;

    const where: Prisma.FinPlatformFeeAllocationWhereInput = {};
    if (query?.schoolId?.trim()) where.schoolId = query.schoolId.trim();
    if (query?.channel) where.channel = query.channel;
    if (query?.status) where.status = query.status;

    const [items, total] = await Promise.all([
      db.finPlatformFeeAllocation.findMany({
        where,
        take: limit,
        skip: offset,
        select: {
          id: true,
          schoolId: true,
          assessmentId: true,
          academicTermId: true,
          channel: true,
          allocationType: true,
          clientReference: true,
          providerReference: true,
          allocatedAmount: true,
          status: true,
          settlementStatus: true,
          dispatchedAt: true,
          settledAt: true,
          reversedAt: true,
          createdAt: true,
          school: { select: { id: true, name: true, code: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.finPlatformFeeAllocation.count({ where }),
    ]);

    return { items, total, limit, offset };
  }

  async getPlatformWideSuspenseEntries(query?: {
    schoolId?: string;
    status?: FinSuspenseStatus;
    reason?: any;
    academicTermId?: string;
    academicYearId?: string;
    limit?: number;
    offset?: number;
  }) {
    const limit = query?.limit ? Math.min(100, Math.max(1, Number(query.limit))) : 50;
    const offset = query?.offset ? Math.max(0, Number(query.offset)) : 0;

    const where: Prisma.FinPlatformFeeSuspenseEntryWhereInput = {};
    if (query?.schoolId?.trim()) where.schoolId = query.schoolId.trim();
    if (query?.status) where.status = query.status;
    if (query?.reason) where.reason = query.reason;
    const suspTermIds = await this.resolveTermIdsForPeriod(
      query?.academicYearId?.trim(),
      query?.academicTermId?.trim()
    );
    if (suspTermIds !== undefined) {
      where.academicTermId = suspTermIds.length === 1 ? suspTermIds[0] : { in: suspTermIds };
    }

    const [total, entries] = await Promise.all([
      db.finPlatformFeeSuspenseEntry.count({ where }),
      db.finPlatformFeeSuspenseEntry.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          schoolId: true,
          assessmentId: true,
          academicTermId: true,
          suspenseReference: true,
          providerReference: true,
          channel: true,
          amount: true,
          currency: true,
          reason: true,
          status: true,
          resolvedAmount: true,
          resolutionType: true,
          resolvedAt: true,
          createdAt: true,
          school: { select: { id: true, name: true, code: true } },
          originatingAllocation: {
            select: { id: true, clientReference: true, providerReference: true, allocatedAmount: true, status: true },
          },
        },
      }),
    ]);

    return { total, limit, offset, entries };
  }

  async getPlatformWideSuspenseSummary(schoolId?: string) {
    const where: Prisma.FinPlatformFeeSuspenseEntryWhereInput = {};
    if (schoolId?.trim()) where.schoolId = schoolId.trim();

    const entries = await db.finPlatformFeeSuspenseEntry.findMany({
      where,
      select: { amount: true, status: true, resolvedAmount: true },
    });

    let totalOpenSuspense = 0;
    let totalResolvedRefunded = 0;
    let totalResolvedReallocated = 0;
    let totalResolvedCredit = 0;
    let openCount = 0;
    let resolvedCount = 0;

    for (const e of entries) {
      const amt = Number(e.amount);
      if (e.status === FinSuspenseStatus.OPEN_PENDING_INVESTIGATION) {
        totalOpenSuspense += amt;
        openCount++;
      } else if (e.status === FinSuspenseStatus.RESOLVED_REFUNDED) {
        totalResolvedRefunded += Number(e.resolvedAmount || amt);
        resolvedCount++;
      } else if (e.status === FinSuspenseStatus.RESOLVED_REALLOCATED) {
        totalResolvedReallocated += Number(e.resolvedAmount || amt);
        resolvedCount++;
      } else if (e.status === FinSuspenseStatus.RESOLVED_CREDIT_APPLIED) {
        totalResolvedCredit += Number(e.resolvedAmount || amt);
        resolvedCount++;
      }
    }

    return {
      schoolId: schoolId?.trim() || null,
      totalEntries: entries.length,
      openCount,
      resolvedCount,
      totalOpenSuspense: Math.round(totalOpenSuspense * 100) / 100,
      totalResolvedRefunded: Math.round(totalResolvedRefunded * 100) / 100,
      totalResolvedReallocated: Math.round(totalResolvedReallocated * 100) / 100,
      totalResolvedCredit: Math.round(totalResolvedCredit * 100) / 100,
      netActiveLiabilityAdjustment: Math.round(totalOpenSuspense * 100) / 100,
    };
  }

  async getPlatformWideDisputes(query?: {
    schoolId?: string;
    status?: FinDisputeStatus;
    disputeType?: any;
    academicTermId?: string;
    academicYearId?: string;
    limit?: number;
    offset?: number;
  }) {
    const limit = query?.limit ? Math.min(100, Math.max(1, Number(query.limit))) : 50;
    const offset = query?.offset ? Math.max(0, Number(query.offset)) : 0;

    const where: Prisma.FinPlatformFeeDisputeWhereInput = {};
    if (query?.schoolId?.trim()) where.schoolId = query.schoolId.trim();
    if (query?.status) where.status = query.status;
    if (query?.disputeType) where.disputeType = query.disputeType;
    const dispTermIds = await this.resolveTermIdsForPeriod(
      query?.academicYearId?.trim(),
      query?.academicTermId?.trim()
    );
    if (dispTermIds !== undefined) {
      where.assessment = {
        academicTermId: dispTermIds.length === 1 ? dispTermIds[0] : { in: dispTermIds },
      };
    }

    const [total, disputes] = await Promise.all([
      db.finPlatformFeeDispute.count({ where }),
      db.finPlatformFeeDispute.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          schoolId: true,
          assessmentId: true,
          allocationId: true,
          disputeReference: true,
          disputeType: true,
          disputedAmount: true,
          status: true,
          evidenceDeadline: true,
          decision: true,
          decisionAt: true,
          resolutionNotes: true,
          createdAt: true,
          school: { select: { id: true, name: true, code: true } },
          allocation: {
            select: { id: true, clientReference: true, providerReference: true, channel: true, allocatedAmount: true, status: true },
          },
        },
      }),
    ]);

    return { total, limit, offset, disputes };
  }

  async getPlatformWideManualRemittances(query?: {
    schoolId?: string;
    status?: FinManualRemittanceStatus;
    academicTermId?: string;
    academicYearId?: string;
    limit?: number;
    offset?: number;
  }) {
    const limit = query?.limit ? Math.min(100, Math.max(1, Number(query.limit))) : 50;
    const offset = query?.offset ? Math.max(0, Number(query.offset)) : 0;

    const where: Prisma.FinManualRemittanceClaimWhereInput = {};
    if (query?.schoolId?.trim()) where.schoolId = query.schoolId.trim();
    if (query?.status) where.status = query.status;
    const remTermIds = await this.resolveTermIdsForPeriod(
      query?.academicYearId?.trim(),
      query?.academicTermId?.trim()
    );
    if (remTermIds !== undefined) {
      where.academicTermId = remTermIds.length === 1 ? remTermIds[0] : { in: remTermIds };
    }

    const [total, claims] = await Promise.all([
      db.finManualRemittanceClaim.count({ where }),
      db.finManualRemittanceClaim.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          schoolId: true,
          assessmentId: true,
          academicTermId: true,
          claimReference: true,
          claimedAmount: true,
          currency: true,
          bankName: true,
          tellerOrTransactionRef: true,
          paymentDate: true,
          status: true,
          rejectionReason: true,
          verifiedAt: true,
          createdAt: true,
          school: { select: { id: true, name: true, code: true } },
        },
      }),
    ]);

    return { total, limit, offset, claims };
  }
}
