const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { PrismaClient, FinAccountCategory, FinNormalBalance, FinAccountingPeriodStatus, FinJournalSourceType, FinFeeStructureStatus, FinFeeCategory } = require('../dist');
const { createTestMaintenanceClient } = require('./test-helper.js');

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL || 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test?schema=public',
    },
  },
});
const { maintPrisma } = createTestMaintenanceClient();

describe('Finance Stage 1 Database Integrity & Safeguards', async () => {
  let tenant;
  let school;
  let campusA;
  let campusB;
  let academicYear;
  let academicTerm;
  let classSS1;
  let armGold;
  const suffix = Date.now().toString().slice(-6);

  before(async () => {
    // 1. Provision Test Fixtures
    tenant = await prisma.tenant.create({
      data: {
        name: `Finance Test Group ${suffix}`,
        slug: `fin-test-${suffix}`,
      },
    });

    school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Apex High ${suffix}`,
        code: `APX_${suffix}`,
      },
    });

    campusA = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Main Campus ${suffix}`,
        code: `MC_${suffix}`,
      },
    });

    campusB = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `North Campus ${suffix}`,
        code: `NC_${suffix}`,
      },
    });

    academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `2026/2027 Session ${suffix}`,
        code: `2026-2027-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
      },
    });

    academicTerm = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        name: `First Term ${suffix}`,
        code: `T1-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-18'),
        isCurrent: true,
      },
    });

    classSS1 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Senior Secondary 1 ${suffix}`,
        code: `SS1_${suffix}`,
      },
    });

    armGold = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: classSS1.id,
        campusId: campusA.id,
        name: `Gold ${suffix}`,
        code: `SS1_GOLD_${suffix}`,
      },
    });
  });

  after(async () => {
    // Cleanup fixtures by temporarily disabling immutability triggers for test tenant via test-maintenance client
    const cleanupClient = maintPrisma || prisma;
    if (tenant) {
      try {
        await cleanupClient.$executeRawUnsafe(`ALTER TABLE "fin_journal_entries" DISABLE TRIGGER trg_fin_journal_entry_immutability;`);
        await cleanupClient.$executeRawUnsafe(`ALTER TABLE "fin_journal_lines" DISABLE TRIGGER trg_fin_journal_line_immutability;`);
        await cleanupClient.$executeRawUnsafe(`ALTER TABLE "fin_journal_lines" DISABLE TRIGGER trg_fin_journal_line_balanced;`);
        await cleanupClient.$executeRawUnsafe(`ALTER TABLE "fin_journal_entries" DISABLE TRIGGER trg_fin_journal_entry_balanced;`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM "fin_journal_lines" WHERE "tenantId" = '${tenant.id}';`);
        await cleanupClient.$executeRawUnsafe(`DELETE FROM "fin_journal_entries" WHERE "tenantId" = '${tenant.id}';`);
        await cleanupClient.$executeRawUnsafe(`ALTER TABLE "fin_journal_entries" ENABLE TRIGGER trg_fin_journal_entry_immutability;`);
        await cleanupClient.$executeRawUnsafe(`ALTER TABLE "fin_journal_lines" ENABLE TRIGGER trg_fin_journal_line_immutability;`);
        await cleanupClient.$executeRawUnsafe(`ALTER TABLE "fin_journal_lines" ENABLE TRIGGER trg_fin_journal_line_balanced;`);
        await cleanupClient.$executeRawUnsafe(`ALTER TABLE "fin_journal_entries" ENABLE TRIGGER trg_fin_journal_entry_balanced;`);
        await cleanupClient.tenant.delete({ where: { id: tenant.id } });
      } catch (err) {
        console.warn('Warning: Could not clean up test tenant:', err.message);
      }
    }
    if (maintPrisma) await maintPrisma.$disconnect();
    await prisma.$disconnect();
  });

  // -------------------------------------------------------------
  // TEST 1: Chart of Accounts & Compound Key Isolation
  // -------------------------------------------------------------
  test('1. Chart of Accounts: Enforces school uniqueness and compound keys', async () => {
    const accBank = await prisma.finAccount.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        code: '1010',
        name: 'School Operating Bank Account',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
        description: 'Primary operating bank account',
        isSystem: true,
      },
    });

    assert.equal(accBank.code, '1010');
    assert.equal(accBank.category, FinAccountCategory.ASSET);

    // Duplicate account code in the same school must fail
    await assert.rejects(
      prisma.finAccount.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          code: '1010',
          name: 'Duplicate Bank Account',
          category: FinAccountCategory.ASSET,
          normalBalance: FinNormalBalance.DEBIT,
        },
      }),
      /Unique constraint failed/
    );
  });

  // -------------------------------------------------------------
  // TEST 2: Accounting Period Lifecycle & Constraints
  // -------------------------------------------------------------
  test('2. Accounting Periods: Enforces unique naming per academic year and status constraints', async () => {
    const period = await prisma.finAccountingPeriod.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        name: `First Term Fiscal ${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-18'),
        status: FinAccountingPeriodStatus.OPEN,
      },
    });

    assert.equal(period.status, FinAccountingPeriodStatus.OPEN);

    // Duplicate period name in same academic year must fail
    await assert.rejects(
      prisma.finAccountingPeriod.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          name: `First Term Fiscal ${suffix}`,
          startDate: new Date('2026-09-01'),
          endDate: new Date('2026-12-18'),
        },
      }),
      /Unique constraint failed/
    );
  });

  // -------------------------------------------------------------
  // TEST 3: Safeguard 1 — Balanced Journal Commit Trigger
  // -------------------------------------------------------------
  test('3. Safeguard 1: Balanced Journal Trigger enforces Debits == Credits at commit', async () => {
    const accAR = await prisma.finAccount.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        code: '1200',
        name: 'Accounts Receivable',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
      },
    });

    const accRev = await prisma.finAccount.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        code: '4010',
        name: 'Tuition Revenue',
        category: FinAccountCategory.REVENUE,
        normalBalance: FinNormalBalance.CREDIT,
      },
    });

    const period = await prisma.finAccountingPeriod.findFirst({
      where: { schoolId: school.id, status: 'OPEN' },
    });

    // Subtest 3A: Valid balanced journal commits successfully
    const entryId1 = `jrn_test_bal_1_${suffix}`;
    const [balancedJournal] = await prisma.$transaction([
      prisma.finJournalEntry.create({
        data: {
          id: entryId1,
          tenantId: tenant.id,
          schoolId: school.id,
          periodId: period.id,
          entryNumber: `JRN/${suffix}/00001`,
          description: 'Valid opening balance entry',
          postedByUserId: 'usr_test_bursar',
          sourceType: FinJournalSourceType.OPENING_BALANCE,
          isPosted: true,
        },
      }),
      prisma.finJournalLine.createMany({
        data: [
          {
            tenantId: tenant.id,
            schoolId: school.id,
            journalEntryId: entryId1,
            accountId: accAR.id,
            debit: 50000.0,
            credit: 0.0,
            description: 'Debit AR',
          },
          {
            tenantId: tenant.id,
            schoolId: school.id,
            journalEntryId: entryId1,
            accountId: accRev.id,
            debit: 0.0,
            credit: 50000.0,
            description: 'Credit Revenue',
          },
        ],
      }),
    ]);

    assert.ok(balancedJournal.id);

    // Subtest 3B: Unbalanced journal (Debits != Credits) is rejected at commit by trigger
    const entryId2 = `jrn_test_unbal_2_${suffix}`;
    await assert.rejects(
      prisma.$transaction([
        prisma.finJournalEntry.create({
          data: {
            id: entryId2,
            tenantId: tenant.id,
            schoolId: school.id,
            periodId: period.id,
            entryNumber: `JRN/${suffix}/00002`,
            description: 'Unbalanced entry attempt',
            postedByUserId: 'usr_test_bursar',
            isPosted: true,
          },
        }),
        prisma.finJournalLine.createMany({
          data: [
            {
              tenantId: tenant.id,
              schoolId: school.id,
              journalEntryId: entryId2,
              accountId: accAR.id,
              debit: 50000.0,
              credit: 0.0,
            },
            {
              tenantId: tenant.id,
              schoolId: school.id,
              journalEntryId: entryId2,
              accountId: accRev.id,
              debit: 0.0,
              credit: 40000.0, // Mismatch: 50k != 40k!
            },
          ],
        }),
      ]),
      /JOURNAL_UNBALANCED/
    );

    // Subtest 3C: Single-line journal (< 2 lines) is rejected at commit by trigger
    const entryId3 = `jrn_test_single_3_${suffix}`;
    await assert.rejects(
      prisma.$transaction([
        prisma.finJournalEntry.create({
          data: {
            id: entryId3,
            tenantId: tenant.id,
            schoolId: school.id,
            periodId: period.id,
            entryNumber: `JRN/${suffix}/00003`,
            description: 'Single-line entry attempt',
            postedByUserId: 'usr_test_bursar',
            isPosted: true,
          },
        }),
        prisma.finJournalLine.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            journalEntryId: entryId3,
            accountId: accAR.id,
            debit: 50000.0,
            credit: 0.0,
          },
        }),
      ]),
      /JOURNAL_UNBALANCED/
    );

    // Subtest 3D: Zero-line posted journal (0 lines) is rejected at commit by trigger
    const entryId4 = `jrn_test_zero_4_${suffix}`;
    await assert.rejects(
      prisma.finJournalEntry.create({
        data: {
          id: entryId4,
          tenantId: tenant.id,
          schoolId: school.id,
          periodId: period.id,
          entryNumber: `JRN/${suffix}/00004`,
          description: 'Zero-line entry attempt',
          postedByUserId: 'usr_test_bursar',
          isPosted: true,
        },
      }),
      /JOURNAL_UNBALANCED/
    );

    // Subtest 3E: Duplicate idempotency key is rejected
    const entryId5 = `jrn_test_idem_5_${suffix}`;
    const idemKey = `idem_key_${suffix}_001`;
    await prisma.$transaction([
      prisma.finJournalEntry.create({
        data: {
          id: entryId5,
          tenantId: tenant.id,
          schoolId: school.id,
          periodId: period.id,
          entryNumber: `JRN/${suffix}/00005`,
          idempotencyKey: idemKey,
          description: 'Idempotency test entry',
          postedByUserId: 'usr_test_bursar',
          isPosted: true,
        },
      }),
      prisma.finJournalLine.createMany({
        data: [
          { tenantId: tenant.id, schoolId: school.id, journalEntryId: entryId5, accountId: accAR.id, debit: 1000, credit: 0 },
          { tenantId: tenant.id, schoolId: school.id, journalEntryId: entryId5, accountId: accRev.id, debit: 0, credit: 1000 },
        ],
      }),
    ]);

    // Second entry with identical idempotency key must fail
    await assert.rejects(
      prisma.finJournalEntry.create({
        data: {
          id: `jrn_test_idem_dup_${suffix}`,
          tenantId: tenant.id,
          schoolId: school.id,
          periodId: period.id,
          entryNumber: `JRN/${suffix}/00006`,
          idempotencyKey: idemKey,
          description: 'Duplicate idempotency entry attempt',
          postedByUserId: 'usr_test_bursar',
          isPosted: false,
        },
      }),
      /Unique constraint failed/
    );

    // Subtest 3F: Controlled Reversal Entry balance test
    const reversalId = `jrn_test_rev_${suffix}`;
    const [reversalEntry] = await prisma.$transaction([
      prisma.finJournalEntry.create({
        data: {
          id: reversalId,
          tenantId: tenant.id,
          schoolId: school.id,
          periodId: period.id,
          entryNumber: `JRN/${suffix}/00007-REV`,
          description: `Compensating reversal for JRN/${suffix}/00001`,
          postedByUserId: 'usr_test_bursar',
          sourceType: FinJournalSourceType.REVERSAL,
          isPosted: true,
        },
      }),
      prisma.finJournalLine.createMany({
        data: [
          {
            tenantId: tenant.id,
            schoolId: school.id,
            journalEntryId: reversalId,
            accountId: accAR.id,
            debit: 0.0,
            credit: 50000.0, // Reverses original 50k Debit
            description: 'Reverse Debit AR',
          },
          {
            tenantId: tenant.id,
            schoolId: school.id,
            journalEntryId: reversalId,
            accountId: accRev.id,
            debit: 50000.0, // Reverses original 50k Credit
            credit: 0.0,
            description: 'Reverse Credit Revenue',
          },
        ],
      }),
      // Mark original entry as reversed (allowed by immutability trigger)
      prisma.finJournalEntry.update({
        where: { id: entryId1 },
        data: { isReversed: true },
      }),
    ]);

    assert.ok(reversalEntry.id);
    const updatedOriginal = await prisma.finJournalEntry.findUnique({ where: { id: entryId1 } });
    assert.strictEqual(updatedOriginal.isReversed, true);
  });

  // -------------------------------------------------------------
  // TEST 4: Safeguard 2 — Journal Immutability Trigger
  // -------------------------------------------------------------
  test('4. Safeguard 2: Immutability Trigger prevents mutation and deletion of posted entries', async () => {
    const entry = await prisma.finJournalEntry.findFirst({
      where: { schoolId: school.id, isPosted: true },
    });
    assert.ok(entry);

    // Attempting to delete a posted journal entry must be blocked by trigger or least-privilege permission denial
    await assert.rejects(
      prisma.finJournalEntry.delete({
        where: { id: entry.id },
      }),
      /(JOURNAL_IMMUTABLE|permission denied)/
    );

    // Attempting to update a posted journal entry's core fields must be blocked
    await assert.rejects(
      prisma.finJournalEntry.update({
        where: { id: entry.id },
        data: { description: 'Tampered description' },
      }),
      /(JOURNAL_IMMUTABLE|permission denied)/
    );

    // Attempting to delete lines of a posted entry must be blocked
    const line = await prisma.finJournalLine.findFirst({
      where: { journalEntryId: entry.id },
    });
    assert.ok(line);

    await assert.rejects(
      prisma.finJournalLine.delete({
        where: { id: line.id },
      }),
      /(JOURNAL_IMMUTABLE|permission denied)/
    );
  });

  // -------------------------------------------------------------
  // TEST 5: Safeguard 3 — Accounting Period Posting Restriction
  // -------------------------------------------------------------
  test('5. Safeguard 3: Period Status Trigger rejects postings to CLOSED or LOCKED periods', async () => {
    const closedPeriod = await prisma.finAccountingPeriod.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        name: `Closed Historical Period ${suffix}`,
        startDate: new Date('2025-09-01'),
        endDate: new Date('2025-12-18'),
        status: FinAccountingPeriodStatus.CLOSED,
      },
    });

    const accAR = await prisma.finAccount.findFirst({ where: { schoolId: school.id, code: '1200' } });
    const accRev = await prisma.finAccount.findFirst({ where: { schoolId: school.id, code: '4010' } });

    // Attempting to post to a CLOSED period must fail
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        const entry = await tx.finJournalEntry.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            periodId: closedPeriod.id,
            entryNumber: `JRN/${suffix}/CLOSED_TEST`,
            description: 'Illegal closed period posting',
            postedByUserId: 'usr_test_bursar',
            isPosted: true,
          },
        });

        await tx.finJournalLine.createMany({
          data: [
            { tenantId: tenant.id, schoolId: school.id, journalEntryId: entry.id, accountId: accAR.id, debit: 100, credit: 0 },
            { tenantId: tenant.id, schoolId: school.id, journalEntryId: entry.id, accountId: accRev.id, debit: 0, credit: 100 },
          ],
        });
      }),
      /PERIOD_CLOSED/
    );
  });

  // -------------------------------------------------------------
  // TEST 6: Fee Structure Catalog & Multi-Campus Scoping
  // -------------------------------------------------------------
  test('6. Fee Structure Catalog: CRUD, Campus Scoping, and Duplicate Prevention', async () => {
    const accTuition = await prisma.finAccount.findFirst({ where: { schoolId: school.id, code: '4010' } });

    // Create school-wide structure for SS1
    const structureAllCampuses = await prisma.finFeeStructure.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        classId: classSS1.id,
        campusId: null, // School-wide across all campuses
        name: `SS1 General Tuition ${suffix}`,
        totalAmount: 150000.0,
        mandatoryAmount: 120000.0,
        optionalAmount: 30000.0,
        createdByUserId: 'usr_bursar_1',
        status: FinFeeStructureStatus.DRAFT,
        items: {
          create: [
            {
              tenantId: tenant.id,
              schoolId: school.id,
              name: 'Basic Tuition',
              amount: 100000.0,
              isMandatory: true,
              category: FinFeeCategory.TUITION,
              targetAccountId: accTuition.id,
              orderIndex: 1,
            },
            {
              tenantId: tenant.id,
              schoolId: school.id,
              name: 'Science Laboratory Levy',
              amount: 20000.0,
              isMandatory: true,
              category: FinFeeCategory.FACILITY_LEVY,
              orderIndex: 2,
            },
            {
              tenantId: tenant.id,
              schoolId: school.id,
              name: 'Music Club / Elective',
              amount: 30000.0,
              isMandatory: false,
              category: FinFeeCategory.ELECTIVE_ACTIVITY,
              orderIndex: 3,
            },
          ],
        },
      },
      include: {
        items: true,
      },
    });

    assert.equal(structureAllCampuses.items.length, 3);
    assert.equal(Number(structureAllCampuses.totalAmount), 150000.0);

    // Partial unique index test: Duplicate school-wide fee structure for same class/year/term must fail
    await assert.rejects(
      prisma.finFeeStructure.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          classId: classSS1.id,
          campusId: null,
          name: `SS1 Duplicate General Tuition ${suffix}`,
          createdByUserId: 'usr_bursar_1',
        },
      }),
      /Unique constraint failed/
    );

    // Campus-specific structure for Campus B can be created alongside school-wide
    const campusBStructure = await prisma.finFeeStructure.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        classId: classSS1.id,
        campusId: campusB.id, // Scoped to Campus B
        name: `SS1 Boarding Campus B Tuition ${suffix}`,
        totalAmount: 250000.0,
        mandatoryAmount: 250000.0,
        optionalAmount: 0.0,
        createdByUserId: 'usr_bursar_1',
      },
    });

    assert.equal(campusBStructure.campusId, campusB.id);

    // Duplicate campus structure for Campus B must fail
    await assert.rejects(
      prisma.finFeeStructure.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          classId: classSS1.id,
          campusId: campusB.id,
          name: `SS1 Duplicate Campus B Tuition ${suffix}`,
          createdByUserId: 'usr_bursar_1',
        },
      }),
      /Unique constraint failed/
    );
  });
});
