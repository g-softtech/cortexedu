import { Injectable } from "@nestjs/common";
import {
  db,
  Prisma,
  FinBillingRunStatus,
  FinBillingTargetType,
} from "@schoolos/database";

@Injectable()
export class BillingRunsRepository {
  async createBillingRun(
    data: Prisma.FinBillingRunUncheckedCreateInput,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finBillingRun.create({ data });
  }

  async findBillingRunById(tenantId: string, schoolId: string, id: string) {
    return db.finBillingRun.findFirst({
      where: { tenantId, schoolId, id },
      include: {
        academicYear: true,
        term: true,
        feeStructure: {
          include: {
            items: true,
          },
        },
        campus: true,
      },
    });
  }

  async findBillingRuns(
    tenantId: string,
    schoolId: string,
    filters: {
      academicYearId?: string;
      termId?: string;
      campusId?: string;
      status?: FinBillingRunStatus;
      limit?: number;
      offset?: number;
    }
  ) {
    const limit = filters.limit || 50;
    const offset = filters.offset || 0;

    const where: Prisma.FinBillingRunWhereInput = {
      tenantId,
      schoolId,
      ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
      ...(filters.termId ? { termId: filters.termId } : {}),
      ...(filters.campusId ? { campusId: filters.campusId } : {}),
      ...(filters.status ? { status: filters.status } : {}),
    };

    const [total, runs] = await Promise.all([
      db.finBillingRun.count({ where }),
      db.finBillingRun.findMany({
        where,
        include: {
          academicYear: { select: { id: true, name: true } },
          term: { select: { id: true, name: true } },
          feeStructure: { select: { id: true, name: true } },
          campus: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
      }),
    ]);

    return { total, runs, limit, offset };
  }

  async findActiveRunForScope(
    schoolId: string,
    termId: string,
    feeStructureId: string,
    targetType: FinBillingTargetType,
    targetScopeId: string
  ) {
    return db.finBillingRun.findFirst({
      where: {
        schoolId,
        termId,
        feeStructureId,
        targetType,
        targetScopeId,
        status: { in: [FinBillingRunStatus.PENDING, FinBillingRunStatus.PROCESSING] },
      },
    });
  }

  async findEligibleEnrollmentsForCohort(
    tenantId: string,
    schoolId: string,
    academicYearId: string,
    targetType: FinBillingTargetType,
    targetScopeId: string,
    effectiveDate: Date,
    campusId?: string
  ) {
    const where: Prisma.StudentEnrollmentWhereInput = {
      tenantId,
      schoolId,
      academicYearId,
      enrollmentDate: { lte: effectiveDate },
      OR: [
        { exitDate: null },
        { exitDate: { gt: effectiveDate } },
      ],
      ...(targetType === FinBillingTargetType.CLASS ? { classId: targetScopeId } : {}),
      ...(targetType === FinBillingTargetType.CLASS_ARM ? { classArmId: targetScopeId } : {}),
      ...(targetType === FinBillingTargetType.CAMPUS ? { campusId: targetScopeId } : {}),
      ...(campusId ? { campusId } : {}),
    };

    return db.studentEnrollment.findMany({
      where,
      include: {
        student: {
          select: {
            id: true,
            studentNumber: true,
            firstName: true,
            lastName: true,
            status: true,
          },
        },
      },
      orderBy: [
        { classId: "asc" },
        { classArmId: "asc" },
        { student: { lastName: "asc" } },
      ],
    });
  }

  async assertAndRenewLeaseInTransaction(
    runId: string,
    workerToken: string,
    tx: Prisma.TransactionClient
  ): Promise<boolean> {
    const affected = await tx.$executeRawUnsafe(
      `
      UPDATE "fin_billing_runs"
      SET "heartbeatAt" = clock_timestamp(),
          "leaseExpiresAt" = clock_timestamp() + INTERVAL '2 minutes',
          "totalGenerated" = "totalGenerated" + 1,
          "updatedAt" = clock_timestamp()
      WHERE "id" = $1
        AND "workerToken" = $2
        AND "status" = 'PROCESSING'::"FinBillingRunStatus"
        AND "leaseExpiresAt" > clock_timestamp();
      `,
      runId,
      workerToken
    );

    return affected > 0;
  }

  async acquireLease(
    runId: string,
    workerToken: string,
    leaseMinutes: number = 2,
    tx?: Prisma.TransactionClient
  ): Promise<boolean> {
    const client = tx || db;
    const affected = await client.$executeRawUnsafe(
      `
      UPDATE "fin_billing_runs"
      SET "workerToken" = $1,
          "leaseExpiresAt" = clock_timestamp() + ($2 || ' minutes')::INTERVAL,
          "heartbeatAt" = clock_timestamp(),
          "status" = 'PROCESSING'::"FinBillingRunStatus",
          "startedAt" = COALESCE("startedAt", clock_timestamp()),
          "updatedAt" = clock_timestamp()
      WHERE "id" = $3
        AND (
          "status" = 'PENDING'::"FinBillingRunStatus"
          OR "status" = 'PARTIALLY_FAILED'::"FinBillingRunStatus"
          OR "status" = 'FAILED'::"FinBillingRunStatus"
          OR (
            "status" = 'PROCESSING'::"FinBillingRunStatus"
            AND ("leaseExpiresAt" IS NULL OR "leaseExpiresAt" < clock_timestamp())
          )
        );
      `,
      workerToken,
      String(leaseMinutes),
      runId
    );

    return affected > 0;
  }

  async updateBillingRun(
    id: string,
    data: Prisma.FinBillingRunUncheckedUpdateInput,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finBillingRun.update({
      where: { id },
      data,
    });
  }
}
