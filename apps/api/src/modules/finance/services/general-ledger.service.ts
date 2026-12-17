import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import {
  db,
  PlatformRole,
  FinAccountingPeriodStatus,
  FinJournalSourceType,
} from "@schoolos/database";
import { FinanceRepository } from "../repositories/finance.repository.js";
import { SequenceService } from "./sequence.service.js";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import {
  CreateAccountDto,
  QueryAccountsDto,
  CreateAccountingPeriodDto,
  QueryPeriodsDto,
  PostJournalEntryDto,
  ReverseJournalEntryDto,
  QueryJournalsDto,
} from "../dto/finance.dto.js";

import { FinancePdfEngineService } from "./finance-pdf-engine.service.js";

export interface FinanceAuthContext {
  tenantId: string;
  schoolId: string;
  userId: string;
  role: string;
  roleCodes?: string[];
  isAdminOrBursar: boolean;
  isCampusRestricted: boolean;
  authorizedCampusId: string | null;
}

import { SupportAccessService } from "../../common/auth/support-access.service";

@Injectable()
export class GeneralLedgerService {
  constructor(
    private readonly repo: FinanceRepository,
    private readonly sequenceService: SequenceService,
    private readonly pdfEngine: FinancePdfEngineService,
    private readonly supportAccessService: SupportAccessService
  ) { }

  /**
   * Authorize caller for financial administrative / bursary operations.
   */
  async authorizeFinanceAccess(userId: string, schoolId: string): Promise<FinanceAuthContext> {
    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        tenantMemberships: {
          include: {
            roleAssignments: {
              include: { role: true },
            },
          },
        },
        schoolAccess: true,
      },
    });

    if (!user || user.isSuspended || !user.isActive) {
      throw new ForbiddenException("Identity not authorized or suspended.");
    }

    const school = await db.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw new NotFoundException("School not found.");
    }

    // 1. Platform Super Admin (requires active Support Access session)
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      await this.supportAccessService.assertSupportReadAccess(userId, schoolId, {
        resource: "finance/general-ledger",
        sensitive: true,
      });
      return {
        tenantId: school.tenantId,
        schoolId,
        userId,
        role: "SUPER_ADMIN",
        roleCodes: ["SUPER_ADMIN"],
        isAdminOrBursar: true,
        isCampusRestricted: false,
        authorizedCampusId: null,
      };
    }

    // 2. Tenant / School Membership
    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to this organization.");
    }

    const roleCodes = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);
    const hasFinancePrivilege =
      roleCodes.includes("TENANT_ADMIN") ||
      roleCodes.includes("SCHOOL_ADMIN") ||
      roleCodes.includes("BURSAR") ||
      roleCodes.includes("ACCOUNTANT");

    if (!hasFinancePrivilege) {
      throw new ForbiddenException(
        "Access denied. Financial operations require Administrator, Bursar, or Accountant role."
      );
    }

    let isCampusRestricted = false;
    let authorizedCampusId: string | null = null;

    // Enforce school-level & campus-level authorization for non-tenant administrators
    if (!roleCodes.includes("TENANT_ADMIN")) {
      const userSchoolAccessList = user.schoolAccess || [];
      const specificAccess = userSchoolAccessList.find((sa) => sa.schoolId === schoolId);
      if (!specificAccess) {
        throw new ForbiddenException("User lacks active authorization for this specific school.");
      }
      if (specificAccess.campusId) {
        isCampusRestricted = true;
        authorizedCampusId = specificAccess.campusId;
      }
    }

    return {
      tenantId: school.tenantId,
      schoolId,
      userId,
      role: roleCodes[0] || "BURSAR",
      roleCodes,
      isAdminOrBursar: true,
      isCampusRestricted,
      authorizedCampusId,
    };
  }

  // -----------------------------------------------------------
  // CHART OF ACCOUNTS
  // -----------------------------------------------------------

  async getAccounts(userId: string, query: QueryAccountsDto) {
    const auth = await this.authorizeFinanceAccess(userId, query.schoolId);
    let accounts = await this.repo.findAccounts(auth.tenantId, auth.schoolId, query.category);

    // Auto-seed standard accounts if none exist
    if (accounts.length === 0) {
      await this.repo.seedStandardAccounts(auth.tenantId, auth.schoolId);
      accounts = await this.repo.findAccounts(auth.tenantId, auth.schoolId, query.category);
    }

    return accounts;
  }

  async seedStandardAccounts(userId: string, schoolId: string) {
    const auth = await this.authorizeFinanceAccess(userId, schoolId);
    const count = await this.repo.seedStandardAccounts(auth.tenantId, auth.schoolId);
    return { seededCount: count, message: `Successfully seeded standard chart of accounts.` };
  }

  async createAccount(userId: string, dto: CreateAccountDto) {
    const auth = await this.authorizeFinanceAccess(userId, dto.schoolId);
    const existing = await this.repo.findAccountByCode(auth.tenantId, auth.schoolId, dto.code);
    if (existing) {
      throw new ConflictException(`Account with code '${dto.code}' already exists.`);
    }

    return this.repo.createAccount({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      code: dto.code,
      name: dto.name,
      category: dto.category,
      normalBalance: dto.normalBalance,
      description: dto.description,
      parentAccountId: dto.parentAccountId,
    });
  }

  // -----------------------------------------------------------
  // ACCOUNTING PERIODS
  // -----------------------------------------------------------

  async getPeriods(userId: string, query: QueryPeriodsDto) {
    const auth = await this.authorizeFinanceAccess(userId, query.schoolId);
    return this.repo.findPeriods(auth.tenantId, auth.schoolId, query.academicYearId);
  }

  async createPeriod(userId: string, dto: CreateAccountingPeriodDto) {
    const auth = await this.authorizeFinanceAccess(userId, dto.schoolId);
    if (auth.isCampusRestricted) {
      throw new ForbiddenException(
        "Campus-restricted users cannot create school-wide accounting periods."
      );
    }

    const name = dto.name?.trim();
    if (!name) {
      throw new BadRequestException("Accounting period name is required.");
    }

    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      throw new BadRequestException("Valid startDate and endDate are required.");
    }
    if (startDate >= endDate) {
      throw new BadRequestException("End date must be after start date.");
    }

    const academicYear = await db.academicYear.findFirst({
      where: {
        id: dto.academicYearId,
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
      },
      select: { id: true },
    });
    if (!academicYear) {
      throw new NotFoundException("Academic year not found for this school.");
    }

    const existingPeriods = await this.repo.findPeriods(auth.tenantId, auth.schoolId);
    const overlapping = existingPeriods.find(
      (p) => p.startDate <= endDate && p.endDate >= startDate
    );
    if (overlapping) {
      throw new ConflictException(
        `Accounting period dates overlap with existing period "${overlapping.name}".`
      );
    }

    return this.repo.createPeriod({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      academicYearId: dto.academicYearId,
      name,
      startDate,
      endDate,
    });
  }

  async closePeriod(userId: string, schoolId: string, periodId: string) {
    if (!schoolId) {
      throw new BadRequestException("schoolId is required.");
    }
    const auth = await this.authorizeFinanceAccess(userId, schoolId);
    if (auth.isCampusRestricted) {
      throw new ForbiddenException(
        "Campus-restricted users cannot close school-wide accounting periods."
      );
    }
    const period = await this.repo.findPeriodById(auth.tenantId, auth.schoolId, periodId);
    if (!period) throw new NotFoundException("Accounting period not found.");
    if (period.status === FinAccountingPeriodStatus.CLOSED) {
      throw new BadRequestException("Period is already closed.");
    }

    return this.repo.updatePeriodStatus(
      auth.tenantId,
      auth.schoolId,
      periodId,
      FinAccountingPeriodStatus.CLOSED,
      auth.userId
    );
  }

  async reopenPeriod(userId: string, schoolId: string, periodId: string) {
    if (!schoolId) {
      throw new BadRequestException("schoolId is required.");
    }
    const auth = await this.authorizeFinanceAccess(userId, schoolId);
    if (auth.isCampusRestricted) {
      throw new ForbiddenException(
        "Campus-restricted users cannot reopen school-wide accounting periods."
      );
    }
    const period = await this.repo.findPeriodById(auth.tenantId, auth.schoolId, periodId);
    if (!period) throw new NotFoundException("Accounting period not found.");
    if (period.status === FinAccountingPeriodStatus.OPEN) {
      throw new BadRequestException("Period is already open.");
    }

    return this.repo.updatePeriodStatus(
      auth.tenantId,
      auth.schoolId,
      periodId,
      FinAccountingPeriodStatus.OPEN
    );
  }

  // -----------------------------------------------------------
  // JOURNALS & GENERAL LEDGER POSTING
  // -----------------------------------------------------------

  async postJournalEntry(userId: string, dto: PostJournalEntryDto) {
    const auth = await this.authorizeFinanceAccess(userId, dto.schoolId);

    if (auth.isCampusRestricted && dto.campusId && dto.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException(
        "Access denied: You are not authorized to post journal entries for another campus."
      );
    }

    // 1. Idempotency Check
    if (dto.idempotencyKey) {
      const existing = await this.repo.findJournalEntryByIdempotencyKey(
        auth.tenantId,
        auth.schoolId,
        dto.idempotencyKey
      );
      if (existing) {
        return {
          ...existing,
          isIdempotentReplay: true,
        };
      }
    }

    // 2. Validate Accounting Period
    const period = await this.repo.findPeriodById(auth.tenantId, auth.schoolId, dto.periodId);
    if (!period) {
      throw new NotFoundException("Accounting period not found.");
    }
    if (period.status !== FinAccountingPeriodStatus.OPEN) {
      throw new BadRequestException(
        `Cannot post journal entries to a ${period.status} accounting period.`
      );
    }

    // 3. Validate Double-Entry Invariants
    if (!dto.lines || dto.lines.length < 2) {
      throw new BadRequestException(
        "A journal entry must contain at least two valid journal lines."
      );
    }

    let totalDebit = 0;
    let totalCredit = 0;
    for (const line of dto.lines) {
      const d = Number(line.debit) || 0;
      const c = Number(line.credit) || 0;
      if (d < 0 || c < 0) {
        throw new BadRequestException("Debit and Credit amounts must be non-negative.");
      }
      if (d > 0 && c > 0) {
        throw new BadRequestException(
          "A single journal line cannot have both debit and credit amounts."
        );
      }
      if (d === 0 && c === 0) {
        throw new BadRequestException("A journal line must specify either debit or credit amount.");
      }
      totalDebit += d;
      totalCredit += c;
    }

    // Rounding safety
    const roundedDebit = Math.round(totalDebit * 100) / 100;
    const roundedCredit = Math.round(totalCredit * 100) / 100;
    if (Math.abs(roundedDebit - roundedCredit) >= 0.005) {
      throw new BadRequestException(
        `Journal entry is unbalanced. Total Debits (${roundedDebit.toFixed(
          2
        )}) must equal Total Credits (${roundedCredit.toFixed(2)}).`
      );
    }

    // 4. Validate Account IDs
    for (const line of dto.lines) {
      const acc = await this.repo.findAccountById(auth.tenantId, auth.schoolId, line.accountId);
      if (!acc) {
        throw new NotFoundException(`Account ${line.accountId} not found in this school.`);
      }
    }

    // 5. Atomic Sequence Allocation & Journal Posting
    return db.$transaction(async (tx) => {
      const year = new Date(dto.entryDate || Date.now()).getFullYear();
      const entryNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "JRN",
        year,
        tx
      );

      return this.repo.createJournalEntryWithLines(
        {
          tenant: { connect: { id: auth.tenantId } },
          school: { connect: { tenantId_id: { tenantId: auth.tenantId, id: auth.schoolId } } },
          period: { connect: { id: period.id } },
          ...(dto.campusId ? { campus: { connect: { id: dto.campusId } } } : {}),
          entryNumber,
          description: dto.description,
          entryDate: dto.entryDate ? new Date(dto.entryDate) : new Date(),
          postedAt: new Date(),
          postedByUserId: auth.userId,
          sourceType: dto.sourceType || FinJournalSourceType.MANUAL,
          sourceId: dto.sourceId || null,
          idempotencyKey: dto.idempotencyKey || null,
          isPosted: true,
        },
        dto.lines.map((line) => ({
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          accountId: line.accountId,
          debit: line.debit,
          credit: line.credit,
          description: line.description || dto.description,
        })),
        tx
      );
    });
  }

  async reverseJournalEntry(
    userId: string,
    schoolId: string,
    journalEntryId: string,
    dto: ReverseJournalEntryDto
  ) {
    const auth = await this.authorizeFinanceAccess(userId, schoolId);

    const original = await this.repo.findJournalEntryById(auth.tenantId, auth.schoolId, journalEntryId);
    if (!original) {
      throw new NotFoundException("Journal entry not found.");
    }
    if (auth.isCampusRestricted && original.campusId && original.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException(
        "Access denied: You are not authorized to reverse journal entries for another campus."
      );
    }
    if (!original.isPosted) {
      throw new BadRequestException("Only posted journal entries can be reversed.");
    }
    if (original.isReversed) {
      throw new BadRequestException("This journal entry has already been reversed.");
    }

    // Verify current period is open
    const period = await this.repo.findPeriodById(auth.tenantId, auth.schoolId, original.periodId);
    if (!period || period.status !== FinAccountingPeriodStatus.OPEN) {
      throw new BadRequestException("Cannot post reversal to a closed accounting period.");
    }

    return db.$transaction(async (tx) => {
      const year = new Date().getFullYear();
      const reversalNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "JRN",
        year,
        tx
      );

      // Invert debits and credits
      const reversedLines = original.lines.map((l) => ({
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        accountId: l.accountId,
        debit: Number(l.credit),
        credit: Number(l.debit),
        description: `Reversal of ${original.entryNumber}: ${dto.reason}`,
      }));

      const reversalEntry = await this.repo.createJournalEntryWithLines(
        {
          tenant: { connect: { id: auth.tenantId } },
          school: { connect: { tenantId_id: { tenantId: auth.tenantId, id: auth.schoolId } } },
          period: { connect: { id: period.id } },
          ...(original.campusId ? { campus: { connect: { id: original.campusId } } } : {}),
          entryNumber: reversalNumber,
          description: `Compensating reversal for ${original.entryNumber}: ${dto.reason}`,
          entryDate: new Date(),
          postedAt: new Date(),
          postedByUserId: auth.userId,
          sourceType: FinJournalSourceType.MANUAL,
          sourceId: original.id,
          reversalOfEntryId: original.id,
          isPosted: true,
        },
        reversedLines,
        tx
      );

      // Mark original entry as reversed
      await this.repo.markJournalReversed(original.id, tx);

      return reversalEntry;
    });
  }

  async getJournalEntryById(userId: string, schoolId: string, id: string) {
    const auth = await this.authorizeFinanceAccess(userId, schoolId);
    const entry = await this.repo.findJournalEntryById(auth.tenantId, auth.schoolId, id);
    if (!entry) {
      throw new NotFoundException("Journal entry not found.");
    }
    if (auth.isCampusRestricted && entry.campusId && entry.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException(
        "Access denied: You are not authorized to view journal entries for another campus."
      );
    }
    return entry;
  }

  async getJournalEntries(userId: string, query: QueryJournalsDto) {
    const auth = await this.authorizeFinanceAccess(userId, query.schoolId);
    if (auth.isCampusRestricted && query.campusId && query.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException(
        "Access denied: You are not authorized to query journal entries for another campus."
      );
    }
    return this.repo.findJournalEntries(auth.tenantId, auth.schoolId, {
      periodId: query.periodId,
      campusId: auth.isCampusRestricted ? (query.campusId || auth.authorizedCampusId || undefined) : query.campusId,
      sourceType: query.sourceType,
    });
  }

  async getTrialBalance(userId: string, schoolId: string, periodId?: string) {
    const auth = await this.authorizeFinanceAccess(userId, schoolId);
    return this.repo.getTrialBalance(auth.tenantId, auth.schoolId, periodId);
  }

  async getIncomeStatement(
    userId: string,
    schoolId: string,
    startDate?: string,
    endDate?: string,
    periodId?: string
  ) {
    const auth = await this.authorizeFinanceAccess(userId, schoolId);
    return this.repo.getIncomeStatement(auth.tenantId, auth.schoolId, startDate, endDate, periodId);
  }

  async getBalanceSheet(
    userId: string,
    schoolId: string,
    asOfDate?: string,
    periodId?: string
  ) {
    const auth = await this.authorizeFinanceAccess(userId, schoolId);
    return this.repo.getBalanceSheet(auth.tenantId, auth.schoolId, asOfDate, periodId);
  }

  async getTrialBalancePdf(userId: string, schoolId: string, periodId?: string): Promise<Buffer> {
    const auth = await this.authorizeFinanceAccess(userId, schoolId);
    const tbData = await this.repo.getTrialBalance(auth.tenantId, auth.schoolId, periodId);
    const school = await db.school.findUnique({ where: { id: auth.schoolId }, select: { name: true } });
    return this.pdfEngine.generateTrialBalancePdf({
      ...tbData,
      schoolName: school?.name || 'Springfield Academy',
    });
  }

  async getIncomeStatementPdf(
    userId: string,
    schoolId: string,
    startDate?: string,
    endDate?: string,
    periodId?: string
  ): Promise<Buffer> {
    const auth = await this.authorizeFinanceAccess(userId, schoolId);
    const incomeData = await this.repo.getIncomeStatement(auth.tenantId, auth.schoolId, startDate, endDate, periodId);
    const school = await db.school.findUnique({ where: { id: auth.schoolId }, select: { name: true } });
    return this.pdfEngine.generateIncomeStatementPdf({
      ...incomeData,
      schoolName: school?.name || 'Springfield Academy',
    });
  }

  async getBalanceSheetPdf(
    userId: string,
    schoolId: string,
    asOfDate?: string,
    periodId?: string
  ): Promise<Buffer> {
    const auth = await this.authorizeFinanceAccess(userId, schoolId);
    const bsData = await this.repo.getBalanceSheet(auth.tenantId, auth.schoolId, asOfDate, periodId);
    const school = await db.school.findUnique({ where: { id: auth.schoolId }, select: { name: true } });
    return this.pdfEngine.generateBalanceSheetPdf({
      ...bsData,
      schoolName: school?.name || 'Springfield Academy',
    });
  }
}
