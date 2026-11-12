const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const {
  PrismaClient,
  FinInvoiceStatus,
  FinFeeCategory,
  FinAccountCategory,
  FinAccountNormalBalance,
  FinJournalSourceType,
} = require('@schoolos/database');

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL || 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test?schema=public',
    },
  },
});

describe('Finance Stage 2 — Invoice Issuance Transaction Atomicity & Sequence Rollback Suite', async () => {
  let tenant;
  let school;
  let academicYear;
  let academicTerm;
  let cls;
  let student;
  let arAccount;
  let deferredTuitionAccount;
  let tuitionRevenueAccount;
  let openPeriod;
  let feeStructure;
  let feeItem;
  const suffix = Date.now().toString().slice(-6);

  before(async () => {
    // 1. Multi-tenant fixtures
    tenant = await prisma.tenant.create({
      data: { name: `Atomicity Tenant ${suffix}`, slug: `atom-ten-${suffix}` },
    });
    school = await prisma.school.create({
      data: { tenantId: tenant.id, name: `Atomicity School ${suffix}`, code: `AS_${suffix}` },
    });
    academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `2026/2027 ${suffix}`,
        code: `AY-${suffix}`,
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
        name: `Term 1 ${suffix}`,
        code: `T1-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-18'),
        isCurrent: true,
      },
    });
    const campus = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Atomicity Campus ${suffix}`,
        code: `AC_${suffix}`,
      },
    });
    cls = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `SS1 ${suffix}`,
        code: `C1-${suffix}`,
      },
    });
    student = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        studentNumber: `STD-ATM-${suffix}`,
        firstName: 'Atomicity',
        lastName: 'Verification',
      },
    });
    await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        studentId: student.id,
        academicYearId: academicYear.id,
        classId: cls.id,
        campusId: campus.id,
        enrollmentDate: new Date('2026-09-01'),
        status: 'ACTIVE',
      },
    });

    // 2. Chart of Accounts v2.2.0 Fixtures
    arAccount = await prisma.finAccount.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        code: `1200-ATM-${suffix}`,
        name: 'Accounts Receivable',
        category: 'ASSET',
        normalBalance: 'DEBIT',
      },
    });
    deferredTuitionAccount = await prisma.finAccount.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        code: `2030-ATM-${suffix}`,
        name: 'Deferred Tuition Revenue',
        category: 'LIABILITY',
        normalBalance: 'CREDIT',
      },
    });
    tuitionRevenueAccount = await prisma.finAccount.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        code: `4010-ATM-${suffix}`,
        name: 'Tuition Revenue Earned',
        category: 'REVENUE',
        normalBalance: 'CREDIT',
      },
    });

    // 3. Accounting Period
    openPeriod = await prisma.finAccountingPeriod.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        name: `FY26-Q4-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-31'),
        status: 'OPEN',
      },
    });

    // 4. Fee Catalog Structure & Item
    feeStructure = await prisma.finFeeStructure.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        classId: cls.id,
        name: `Tuition Structure ${suffix}`,
        createdByUserId: 'admin-user',
        mandatoryAmount: 25000,
        optionalAmount: 0,
        totalAmount: 25000,
      },
    });
    feeItem = await prisma.finFeeStructureItem.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        feeStructureId: feeStructure.id,
        targetAccountId: tuitionRevenueAccount.id,
        name: 'Tuition Mandatory Item',
        amount: 25000,
        category: 'TUITION',
        isMandatory: true,
      },
    });
  });

  after(async () => {
    await prisma.$disconnect();
  });

  // Helper function to inspect current sequence value for INV prefix
  async function getSequenceCounter(year = 2026) {
    const seq = await prisma.schoolSequence.findUnique({
      where: {
        schoolId_prefix_year: {
          schoolId: school.id,
          prefix: 'INV',
          year,
        },
      },
    });
    return seq ? seq.currentValue : 0;
  }

  // -------------------------------------------------------------------------
  // TEST 1: Rollback after invoice record creation
  // -------------------------------------------------------------------------
  test('1. Fault injected AFTER_INVOICE_CREATE: rolls back invoice record and sequence counter', async () => {
    const startSeq = await getSequenceCounter(2026);
    const targetInvoiceNumber = `INV-2026-FAULT1-${Date.now()}`;
    let errorCaught = false;

    try {
      await prisma.$transaction(async (tx) => {
        // Step A: Sequence allocation inside tx
        await tx.$queryRaw`
          INSERT INTO "school_sequences" ("id", "tenantId", "schoolId", "prefix", "year", "currentValue", "createdAt", "updatedAt")
          VALUES (gen_random_uuid(), ${tenant.id}, ${school.id}, 'INV', 2026, 1, NOW(), NOW())
          ON CONFLICT ("schoolId", "prefix", "year")
          DO UPDATE SET "currentValue" = "school_sequences"."currentValue" + 1, "updatedAt" = NOW();
        `;

        // Step B: Create invoice record in DRAFT
        await tx.finInvoice.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            studentId: student.id,
            academicYearId: academicYear.id,
            termId: academicTerm.id,
            feeStructureId: feeStructure.id,
            invoiceNumber: targetInvoiceNumber,
            status: FinInvoiceStatus.DRAFT,
            issueDate: new Date(),
            dueDate: new Date('2026-11-30'),
            currency: 'NGN',
            subtotalAmount: 25000,
            totalAmount: 25000,
            balanceRemaining: 25000,
            createdById: 'atomicity-worker',
          },
        });

        // Step C: FAULT INJECTION POINT 1
        throw new Error('SIMULATED_FAULT_AFTER_INVOICE_CREATE');
      });
    } catch (err) {
      if (err.message.includes('SIMULATED_FAULT_AFTER_INVOICE_CREATE')) {
        errorCaught = true;
      } else {
        throw err;
      }
    }

    assert.equal(errorCaught, true, 'Simulated fault must be thrown and caught');

    // Assert: Zero invoice records exist
    const inv = await prisma.finInvoice.findFirst({ where: { invoiceNumber: targetInvoiceNumber } });
    assert.equal(inv, null, 'Invoice record must NOT exist in database after rollback');

    // Assert: Zero line items exist
    const items = await prisma.finInvoiceItem.findMany({ where: { tenantId: tenant.id, schoolId: school.id } });
    assert.equal(items.length, 0, 'Zero invoice items must exist');

    // Assert: Sequence counter did not advance
    const endSeq = await getSequenceCounter(2026);
    assert.equal(endSeq, startSeq, 'Sequence counter must roll back to start value on abort (no gap/burned numbers)');
  });

  // -------------------------------------------------------------------------
  // TEST 2: Rollback after invoice item creation
  // -------------------------------------------------------------------------
  test('2. Fault injected AFTER_ITEMS_CREATE: rolls back items, invoice, and sequence counter', async () => {
    const startSeq = await getSequenceCounter(2026);
    const targetInvoiceNumber = `INV-2026-FAULT2-${Date.now()}`;
    let errorCaught = false;

    try {
      await prisma.$transaction(async (tx) => {
        // Step A: Sequence allocation
        await tx.$queryRaw`
          INSERT INTO "school_sequences" ("id", "tenantId", "schoolId", "prefix", "year", "currentValue", "createdAt", "updatedAt")
          VALUES (gen_random_uuid(), ${tenant.id}, ${school.id}, 'INV', 2026, 1, NOW(), NOW())
          ON CONFLICT ("schoolId", "prefix", "year")
          DO UPDATE SET "currentValue" = "school_sequences"."currentValue" + 1, "updatedAt" = NOW();
        `;

        // Step B: Create invoice record in DRAFT
        const inv = await tx.finInvoice.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            studentId: student.id,
            academicYearId: academicYear.id,
            termId: academicTerm.id,
            feeStructureId: feeStructure.id,
            invoiceNumber: targetInvoiceNumber,
            status: FinInvoiceStatus.DRAFT,
            issueDate: new Date(),
            dueDate: new Date('2026-11-30'),
            currency: 'NGN',
            subtotalAmount: 25000,
            totalAmount: 25000,
            balanceRemaining: 25000,
            createdById: 'atomicity-worker',
          },
        });

        // Step C: Insert invoice items while in DRAFT
        await tx.finInvoiceItem.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            invoiceId: inv.id,
            feeStructureItemId: feeItem.id,
            revenueAccountId: tuitionRevenueAccount.id,
            revenueAccountCode: tuitionRevenueAccount.code,
            name: feeItem.name,
            category: feeItem.category,
            quantity: 1,
            unitAmount: 25000,
            subtotalAmount: 25000,
          },
        });

        // Step D: FAULT INJECTION POINT 2
        throw new Error('SIMULATED_FAULT_AFTER_ITEMS_CREATE');
      });
    } catch (err) {
      if (err.message.includes('SIMULATED_FAULT_AFTER_ITEMS_CREATE')) {
        errorCaught = true;
      } else {
        throw err;
      }
    }

    assert.equal(errorCaught, true);
    const inv = await prisma.finInvoice.findFirst({ where: { invoiceNumber: targetInvoiceNumber } });
    assert.equal(inv, null);
    const items = await prisma.finInvoiceItem.findMany({ where: { tenantId: tenant.id, schoolId: school.id } });
    assert.equal(items.length, 0);

    const endSeq = await getSequenceCounter(2026);
    assert.equal(endSeq, startSeq, 'Sequence counter must roll back to start value on abort');
  });

  // -------------------------------------------------------------------------
  // TEST 3: Rollback after general ledger journal creation
  // -------------------------------------------------------------------------
  test('3. Fault injected AFTER_JOURNAL_CREATE: rolls back journal, journal lines, items, and invoice', async () => {
    const startSeq = await getSequenceCounter(2026);
    const targetInvoiceNumber = `INV-2026-FAULT3-${Date.now()}`;
    const targetJournalNumber = `JRN-2026-FAULT3-${Date.now()}`;
    let errorCaught = false;

    try {
      await prisma.$transaction(async (tx) => {
        // Step A: Sequence allocation
        await tx.$queryRaw`
          INSERT INTO "school_sequences" ("id", "tenantId", "schoolId", "prefix", "year", "currentValue", "createdAt", "updatedAt")
          VALUES (gen_random_uuid(), ${tenant.id}, ${school.id}, 'INV', 2026, 1, NOW(), NOW())
          ON CONFLICT ("schoolId", "prefix", "year")
          DO UPDATE SET "currentValue" = "school_sequences"."currentValue" + 1, "updatedAt" = NOW();
        `;

        // Step B: Create invoice record in DRAFT
        const inv = await tx.finInvoice.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            studentId: student.id,
            academicYearId: academicYear.id,
            termId: academicTerm.id,
            feeStructureId: feeStructure.id,
            invoiceNumber: targetInvoiceNumber,
            status: FinInvoiceStatus.DRAFT,
            issueDate: new Date(),
            dueDate: new Date('2026-11-30'),
            currency: 'NGN',
            subtotalAmount: 25000,
            totalAmount: 25000,
            balanceRemaining: 25000,
            createdById: 'atomicity-worker',
          },
        });

        // Step C: Line items
        await tx.finInvoiceItem.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            invoiceId: inv.id,
            feeStructureItemId: feeItem.id,
            revenueAccountId: tuitionRevenueAccount.id,
            revenueAccountCode: tuitionRevenueAccount.code,
            name: feeItem.name,
            category: feeItem.category,
            quantity: 1,
            unitAmount: 25000,
            subtotalAmount: 25000,
          },
        });

        // Step D: Create balanced General Ledger journal entry with lines
        const journal = await tx.finJournalEntry.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            periodId: openPeriod.id,
            entryNumber: targetJournalNumber,
            description: 'Automated invoice accrual',
            entryDate: new Date(),
            postedAt: new Date(),
            postedByUserId: 'atomicity-worker',
            sourceType: FinJournalSourceType.INVOICE,
            sourceId: inv.id,
            isPosted: true,
          },
        });

        // Line 1: Debit Accounts Receivable 1200
        await tx.finJournalLine.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            journalEntryId: journal.id,
            accountId: arAccount.id,
            description: 'Accounts Receivable',
            debit: 25000,
            credit: 0,
          },
        });

        // Line 2: Credit Deferred Tuition 2030
        await tx.finJournalLine.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            journalEntryId: journal.id,
            accountId: deferredTuitionAccount.id,
            description: 'Deferred Revenue Tuition',
            debit: 0,
            credit: 25000,
          },
        });

        // Step E: FAULT INJECTION POINT 3
        throw new Error('SIMULATED_FAULT_AFTER_JOURNAL_CREATE');
      });
    } catch (err) {
      if (err.message.includes('SIMULATED_FAULT_AFTER_JOURNAL_CREATE')) {
        errorCaught = true;
      } else {
        throw err;
      }
    }

    assert.equal(errorCaught, true);

    // Verify 100% rollback: 0 invoices, 0 items, 0 journal entries, 0 journal lines
    const inv = await prisma.finInvoice.findFirst({ where: { invoiceNumber: targetInvoiceNumber } });
    assert.equal(inv, null);
    const items = await prisma.finInvoiceItem.findMany({ where: { tenantId: tenant.id, schoolId: school.id } });
    assert.equal(items.length, 0);
    const jrn = await prisma.finJournalEntry.findFirst({ where: { entryNumber: targetJournalNumber } });
    assert.equal(jrn, null);
    const lines = await prisma.finJournalLine.findMany({ where: { tenantId: tenant.id, schoolId: school.id } });
    assert.equal(lines.length, 0);

    const endSeq = await getSequenceCounter(2026);
    assert.equal(endSeq, startSeq, 'Sequence counter must roll back to start value on abort');
  });

  // -------------------------------------------------------------------------
  // TEST 4: Rollback immediately before transaction commit
  // -------------------------------------------------------------------------
  test('4. Fault injected BEFORE_COMMIT: full rollback leaves zero partial or orphan records', async () => {
    const startSeq = await getSequenceCounter(2026);
    const targetInvoiceNumber = `INV-2026-FAULT4-${Date.now()}`;
    const targetJournalNumber = `JRN-2026-FAULT4-${Date.now()}`;
    let errorCaught = false;

    try {
      await prisma.$transaction(async (tx) => {
        // Step A: Sequence allocation
        await tx.$queryRaw`
          INSERT INTO "school_sequences" ("id", "tenantId", "schoolId", "prefix", "year", "currentValue", "createdAt", "updatedAt")
          VALUES (gen_random_uuid(), ${tenant.id}, ${school.id}, 'INV', 2026, 1, NOW(), NOW())
          ON CONFLICT ("schoolId", "prefix", "year")
          DO UPDATE SET "currentValue" = "school_sequences"."currentValue" + 1, "updatedAt" = NOW();
        `;

        // Step B: Create invoice record in DRAFT
        const inv = await tx.finInvoice.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            studentId: student.id,
            academicYearId: academicYear.id,
            termId: academicTerm.id,
            feeStructureId: feeStructure.id,
            invoiceNumber: targetInvoiceNumber,
            status: FinInvoiceStatus.DRAFT,
            issueDate: new Date(),
            dueDate: new Date('2026-11-30'),
            currency: 'NGN',
            subtotalAmount: 25000,
            totalAmount: 25000,
            balanceRemaining: 25000,
            createdById: 'atomicity-worker',
          },
        });

        // Step C: Line items
        await tx.finInvoiceItem.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            invoiceId: inv.id,
            feeStructureItemId: feeItem.id,
            revenueAccountId: tuitionRevenueAccount.id,
            revenueAccountCode: tuitionRevenueAccount.code,
            name: feeItem.name,
            category: feeItem.category,
            quantity: 1,
            unitAmount: 25000,
            subtotalAmount: 25000,
          },
        });

        // Step D: Journal entry
        const journal = await tx.finJournalEntry.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            periodId: openPeriod.id,
            entryNumber: targetJournalNumber,
            description: 'Automated invoice accrual',
            entryDate: new Date(),
            postedAt: new Date(),
            postedByUserId: 'atomicity-worker',
            sourceType: FinJournalSourceType.INVOICE,
            sourceId: inv.id,
            isPosted: true,
          },
        });

        await tx.finJournalLine.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            journalEntryId: journal.id,
            accountId: arAccount.id,
            description: 'Accounts Receivable',
            debit: 25000,
            credit: 0,
          },
        });
        await tx.finJournalLine.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            journalEntryId: journal.id,
            accountId: deferredTuitionAccount.id,
            description: 'Deferred Revenue Tuition',
            debit: 0,
            credit: 25000,
          },
        });

        // Step E: Transition status to ISSUED and link journalEntryId
        await tx.finInvoice.update({
          where: { id: inv.id },
          data: {
            status: FinInvoiceStatus.ISSUED,
            journalEntryId: journal.id,
          },
        });

        // Step F: FAULT INJECTION POINT 4 (immediately before commit)
        throw new Error('SIMULATED_FAULT_BEFORE_COMMIT');
      });
    } catch (err) {
      if (err.message.includes('SIMULATED_FAULT_BEFORE_COMMIT')) {
        errorCaught = true;
      } else {
        throw err;
      }
    }

    assert.equal(errorCaught, true);

    // Verify 100% rollback: 0 invoices, 0 items, 0 journal entries, 0 journal lines
    const inv = await prisma.finInvoice.findFirst({ where: { invoiceNumber: targetInvoiceNumber } });
    assert.equal(inv, null);
    const items = await prisma.finInvoiceItem.findMany({ where: { tenantId: tenant.id, schoolId: school.id } });
    assert.equal(items.length, 0);
    const jrn = await prisma.finJournalEntry.findFirst({ where: { entryNumber: targetJournalNumber } });
    assert.equal(jrn, null);
    const lines = await prisma.finJournalLine.findMany({ where: { tenantId: tenant.id, schoolId: school.id } });
    assert.equal(lines.length, 0);

    const endSeq = await getSequenceCounter(2026);
    assert.equal(endSeq, startSeq, 'Sequence counter must roll back to start value on abort');
  });

  // -------------------------------------------------------------------------
  // TEST 5: Complete issuance succeeds atomically when no fault injected
  // -------------------------------------------------------------------------
  test('5. Clean execution succeeds atomically: commits invoice, items, journal, and advances sequence by 1', async () => {
    const startSeq = await getSequenceCounter(2026);
    const targetInvoiceNumber = `INV-2026-CLEAN-${Date.now()}`;
    const targetJournalNumber = `JRN-2026-CLEAN-${Date.now()}`;

    await prisma.$transaction(async (tx) => {
      // Step A: Sequence allocation
      await tx.$queryRaw`
        INSERT INTO "school_sequences" ("id", "tenantId", "schoolId", "prefix", "year", "currentValue", "createdAt", "updatedAt")
        VALUES (gen_random_uuid(), ${tenant.id}, ${school.id}, 'INV', 2026, 1, NOW(), NOW())
        ON CONFLICT ("schoolId", "prefix", "year")
        DO UPDATE SET "currentValue" = "school_sequences"."currentValue" + 1, "updatedAt" = NOW();
      `;

      // Step B: Create invoice record in DRAFT
      const inv = await tx.finInvoice.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          studentId: student.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          feeStructureId: feeStructure.id,
          invoiceNumber: targetInvoiceNumber,
          status: FinInvoiceStatus.DRAFT,
          issueDate: new Date(),
          dueDate: new Date('2026-11-30'),
          currency: 'NGN',
          subtotalAmount: 25000,
          totalAmount: 25000,
          balanceRemaining: 25000,
          createdById: 'atomicity-worker',
        },
      });

      // Step C: Line items
      await tx.finInvoiceItem.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          invoiceId: inv.id,
          feeStructureItemId: feeItem.id,
          revenueAccountId: tuitionRevenueAccount.id,
          revenueAccountCode: tuitionRevenueAccount.code,
          name: feeItem.name,
          category: feeItem.category,
          quantity: 1,
          unitAmount: 25000,
          subtotalAmount: 25000,
        },
      });

      // Step D: Journal entry
      const journal = await tx.finJournalEntry.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          periodId: openPeriod.id,
          entryNumber: targetJournalNumber,
          description: 'Automated invoice accrual',
          entryDate: new Date(),
          postedAt: new Date(),
          postedByUserId: 'atomicity-worker',
          sourceType: FinJournalSourceType.INVOICE,
          sourceId: inv.id,
          isPosted: true,
        },
      });

      await tx.finJournalLine.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          journalEntryId: journal.id,
          accountId: arAccount.id,
          description: 'Accounts Receivable',
          debit: 25000,
          credit: 0,
        },
      });
      await tx.finJournalLine.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          journalEntryId: journal.id,
          accountId: deferredTuitionAccount.id,
          description: 'Deferred Revenue Tuition',
          debit: 0,
          credit: 25000,
        },
      });

      // Step E: Transition status to ISSUED and link journalEntryId
      await tx.finInvoice.update({
        where: { id: inv.id },
        data: {
          status: FinInvoiceStatus.ISSUED,
          journalEntryId: journal.id,
        },
      });
    });

    // Assert: Invoice committed in ISSUED status
    const inv = await prisma.finInvoice.findFirst({ where: { invoiceNumber: targetInvoiceNumber } });
    assert.ok(inv !== null);
    assert.equal(inv.status, FinInvoiceStatus.ISSUED);

    // Assert: Line items committed
    const items = await prisma.finInvoiceItem.findMany({ where: { invoiceId: inv.id } });
    assert.equal(items.length, 1);

    // Assert: Journal entry committed and linked
    const jrn = await prisma.finJournalEntry.findFirst({ where: { entryNumber: targetJournalNumber } });
    assert.ok(jrn !== null);
    assert.equal(inv.journalEntryId, jrn.id);

    // Assert: Sequence counter advanced by exactly 1
    const endSeq = await getSequenceCounter(2026);
    assert.equal(endSeq, startSeq + 1, 'Sequence counter must advance by exactly 1 on successful commit');
  });
});
