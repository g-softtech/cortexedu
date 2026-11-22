const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const {
  PrismaClient,
  FinAccountCategory,
  FinNormalBalance,
  FinAccountingPeriodStatus,
  FinJournalSourceType,
  FinFeeStructureStatus,
  FinFeeCategory,
  FinBillingRunStatus,
  FinBillingTargetType,
  FinInvoiceStatus,
  StudentStatus,
  EnrollmentStatus,
} = require('../dist');

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL || 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test?schema=public',
    },
  },
});

const { createTestMaintenanceClient } = require('./test-helper.js');
const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');

describe('Finance Stage 2 Phase 2A — Schema & Database Integrity Test Suite', async () => {
  let tenantA;
  let schoolA;
  let campusA1;
  let campusA2;
  let tenantB;
  let schoolB;
  let academicYearA;
  let academicTermA;
  let classA;
  let armA;
  let studentA1;
  let studentA2;
  let studentB1;
  let acctAR;
  let acctTuitionRev;
  let acctDeferredRev;
  let acctLevyRev;
  let acctBTuitionRev;
  let periodA;
  let feeStructureA;
  let feeItemA;

  const suffix = Date.now().toString().slice(-6);

  before(async () => {
    // 1. Provision Multi-Tenant Fixtures
    tenantA = await prisma.tenant.create({
      data: { name: `Fin2 Tenant A ${suffix}`, slug: `fin2-ten-a-${suffix}` },
    });
    schoolA = await prisma.school.create({
      data: { tenantId: tenantA.id, name: `Fin2 School A ${suffix}`, code: `SCH_A_${suffix}` },
    });
    campusA1 = await prisma.campus.create({
      data: { tenantId: tenantA.id, schoolId: schoolA.id, name: `Campus A1 ${suffix}`, code: `CMP_A1_${suffix}` },
    });
    campusA2 = await prisma.campus.create({
      data: { tenantId: tenantA.id, schoolId: schoolA.id, name: `Campus A2 ${suffix}`, code: `CMP_A2_${suffix}` },
    });

    tenantB = await prisma.tenant.create({
      data: { name: `Fin2 Tenant B ${suffix}`, slug: `fin2-ten-b-${suffix}` },
    });
    schoolB = await prisma.school.create({
      data: { tenantId: tenantB.id, name: `Fin2 School B ${suffix}`, code: `SCH_B_${suffix}` },
    });

    // 2. Academic structure on School A
    academicYearA = await prisma.academicYear.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `2026/2027 Year ${suffix}`,
        code: `2026-2027-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
      },
    });

    academicTermA = await prisma.academicTerm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYearA.id,
        name: `First Term ${suffix}`,
        code: `T1-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-18'),
        isCurrent: true,
      },
    });

    classA = await prisma.class.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `SS 1 ${suffix}`,
        code: `SS1-${suffix}`,
        displayOrder: 10,
      },
    });

    armA = await prisma.classArm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        classId: classA.id,
        campusId: campusA1.id,
        name: `Gold ${suffix}`,
        code: `SS1-GOLD-${suffix}`,
      },
    });

    // 3. Students
    studentA1 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        currentCampusId: campusA1.id,
        studentNumber: `STD-A1-${suffix}`,
        firstName: 'Ada',
        lastName: 'Lovelace',
        status: StudentStatus.ACTIVE,
      },
    });

    studentA2 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        currentCampusId: campusA1.id,
        studentNumber: `STD-A2-${suffix}`,
        firstName: 'Alan',
        lastName: 'Turing',
        status: StudentStatus.ACTIVE,
      },
    });

    studentB1 = await prisma.student.create({
      data: {
        tenantId: tenantB.id,
        schoolId: schoolB.id,
        studentNumber: `STD-B1-${suffix}`,
        firstName: 'TenantB',
        lastName: 'Student',
        status: StudentStatus.ACTIVE,
      },
    });

    // Initial enrollments
    await prisma.studentEnrollment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        academicYearId: academicYearA.id,
        classId: classA.id,
        classArmId: armA.id,
        campusId: campusA1.id,
        enrollmentDate: new Date('2026-09-01'),
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // 4. Accounts on School A
    acctAR = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: `1200-${suffix}`,
        name: 'Accounts Receivable',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
      },
    });

    acctTuitionRev = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: `4010-${suffix}`,
        name: 'Tuition Revenue',
        category: FinAccountCategory.REVENUE,
        normalBalance: FinNormalBalance.CREDIT,
      },
    });

    acctDeferredRev = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: `2030-${suffix}`,
        name: 'Deferred Tuition Revenue',
        category: FinAccountCategory.LIABILITY,
        normalBalance: FinNormalBalance.CREDIT,
      },
    });

    acctLevyRev = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: `4020-${suffix}`,
        name: 'Facility Levy Revenue',
        category: FinAccountCategory.REVENUE,
        normalBalance: FinNormalBalance.CREDIT,
      },
    });

    // Account on School B
    acctBTuitionRev = await prisma.finAccount.create({
      data: {
        tenantId: tenantB.id,
        schoolId: schoolB.id,
        code: `4010-B-${suffix}`,
        name: 'School B Tuition Revenue',
        category: FinAccountCategory.REVENUE,
        normalBalance: FinNormalBalance.CREDIT,
      },
    });

    // 5. Accounting Period on School A
    periodA = await prisma.finAccountingPeriod.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYearA.id,
        name: `Term 1 Period ${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-18'),
        status: FinAccountingPeriodStatus.OPEN,
      },
    });

    // 6. Fee Structure on School A
    feeStructureA = await prisma.finFeeStructure.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        classId: classA.id,
        classArmId: armA.id,
        name: `SS1 Term 1 Fee ${suffix}`,
        status: FinFeeStructureStatus.PUBLISHED,
        totalAmount: 150000.0,
        mandatoryAmount: 150000.0,
        createdByUserId: 'system-user',
      },
    });

    feeItemA = await prisma.finFeeStructureItem.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        feeStructureId: feeStructureA.id,
        name: 'Tuition Fee',
        category: FinFeeCategory.TUITION,
        amount: 150000.0,
        isMandatory: true,
        targetAccountId: acctTuitionRev.id,
      },
    });
  });

  after(async () => {
    if (maintPrisma) {
      await maintPrisma.$disconnect();
    }
    await prisma.$disconnect();
  });

  // -------------------------------------------------------------
  // TEST 1: Cross-Tenant & Cross-School Isolation
  // -------------------------------------------------------------
  test('1. Multi-Tenant Isolation: Rejects cross-tenant and cross-school references', async () => {
    // A: Invoices reject student from another school/tenant
    await assert.rejects(
      async () => {
        await prisma.finInvoice.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id, // School A
            studentId: studentB1.id, // Belonging to School B
            academicYearId: academicYearA.id,
            termId: academicTermA.id,
            invoiceNumber: `INV-${Date.now()}-1`,
            dueDate: new Date('2026-10-31'),
            subtotalAmount: 10000,
            totalAmount: 10000,
            balanceRemaining: 10000,
            createdById: 'admin-user',
          },
        });
      },
      /foreign key constraint/i,
      'Should reject invoice creation referencing student from another school/tenant'
    );

    // B: Billing runs reject fee structure from another school/tenant
    await assert.rejects(
      async () => {
        await prisma.finBillingRun.create({
          data: {
            tenantId: tenantB.id,
            schoolId: schoolB.id, // School B
            academicYearId: academicYearA.id, // School A
            termId: academicTermA.id,
            feeStructureId: feeStructureA.id, // School A
            targetType: FinBillingTargetType.SCHOOL_WIDE,
            targetScopeId: 'SCHOOL_WIDE',
            runNumber: `RUN-${Date.now()}-1`,
            executedById: 'admin-user',
          },
        });
      },
      /foreign key constraint/i,
      'Should reject billing run referencing cross-school fee structure'
    );
  });

  // -------------------------------------------------------------
  // TEST 2: Compound Account Foreign Key Enforcement
  // -------------------------------------------------------------
  test('2. Account FK Integrity: Compound (tenantId, schoolId, revenueAccountId) strictly enforced', async () => {
    // Create valid invoice on School A
    const invoice = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-${Date.now()}-2A`,
        dueDate: new Date('2026-10-31'),
        subtotalAmount: 50000,
        totalAmount: 50000,
        balanceRemaining: 50000,
        createdById: 'admin-user',
      },
    });

    // Valid invoice item referencing School A account succeeds
    const validItem = await prisma.finInvoiceItem.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        invoiceId: invoice.id,
        revenueAccountId: acctTuitionRev.id,
        revenueAccountCode: '4010',
        name: 'Tuition Fee',
        category: FinFeeCategory.TUITION,
        quantity: 1,
        unitAmount: 50000,
        subtotalAmount: 50000,
      },
    });
    assert.ok(validItem.id, 'Valid line item referencing local school account was created');

    // Invalid invoice item: Invoice on School A, but account belongs to School B
    await assert.rejects(
      async () => {
        await prisma.finInvoiceItem.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            invoiceId: invoice.id,
            revenueAccountId: acctBTuitionRev.id, // Account from School B!
            revenueAccountCode: '4010',
            name: 'Cross-School Tuition',
            category: FinFeeCategory.TUITION,
            quantity: 1,
            unitAmount: 10000,
            subtotalAmount: 10000,
          },
        });
      },
      /foreign key constraint/i,
      'Should reject invoice item referencing revenue account of a different school'
    );
  });

  // -------------------------------------------------------------
  // TEST 3: Billing Run Scope Uniqueness (including School-Wide)
  // -------------------------------------------------------------
  test('3. Billing Run Concurrency: Partial unique index blocks duplicate active runs for identical scope', async () => {
    const runNum1 = `RUN-SW-1-${Date.now()}`;
    const runNum2 = `RUN-SW-2-${Date.now()}`;

    // 1. Create first active school-wide run (status PENDING)
    const run1 = await prisma.finBillingRun.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        feeStructureId: feeStructureA.id,
        targetType: FinBillingTargetType.SCHOOL_WIDE,
        targetScopeId: 'SCHOOL_WIDE', // Non-null sentinel
        runNumber: runNum1,
        status: FinBillingRunStatus.PROCESSING,
        workerToken: crypto.randomUUID(),
        leaseExpiresAt: new Date(Date.now() + 60000),
        executedById: 'admin-user',
      },
    });
    assert.ok(run1.id, 'First active school-wide run created');

    // 2. Attempt to create concurrent active run for the same scope -> REJECTED
    await assert.rejects(
      async () => {
        await prisma.finBillingRun.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            academicYearId: academicYearA.id,
            termId: academicTermA.id,
            feeStructureId: feeStructureA.id,
            targetType: FinBillingTargetType.SCHOOL_WIDE,
            targetScopeId: 'SCHOOL_WIDE',
            runNumber: runNum2,
            status: FinBillingRunStatus.PENDING,
            executedById: 'admin-user',
          },
        });
      },
      /unique constraint|Unique constraint failed/i,
      'Concurrent active billing run on identical scope must be rejected by partial unique index'
    );

    // 3. Complete run1 -> now another run for this scope can be created
    await prisma.finBillingRun.update({
      where: { id: run1.id },
      data: { status: FinBillingRunStatus.COMPLETED, completedAt: new Date() },
    });

    const run3 = await prisma.finBillingRun.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        feeStructureId: feeStructureA.id,
        targetType: FinBillingTargetType.SCHOOL_WIDE,
        targetScopeId: 'SCHOOL_WIDE',
        runNumber: runNum2,
        status: FinBillingRunStatus.PENDING,
        executedById: 'admin-user',
      },
    });
    assert.ok(run3.id, 'Subsequent billing run for same scope succeeds once previous run is COMPLETED');
  });

  // -------------------------------------------------------------
  // TEST 4: Catalog Invoice Duplicate Prevention
  // -------------------------------------------------------------
  test('4. Catalog Invoicing: Prevents duplicate active invoices for same student, term, and feeStructure', async () => {
    const invNum1 = `INV-CAT-1-${Date.now()}`;
    const invNum2 = `INV-CAT-2-${Date.now()}`;

    // 1. Create first catalog invoice in ISSUED status
    const inv1 = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        feeStructureId: feeStructureA.id,
        invoiceNumber: invNum1,
        status: FinInvoiceStatus.ISSUED,
        dueDate: new Date('2026-10-31'),
        subtotalAmount: 150000,
        totalAmount: 150000,
        balanceRemaining: 150000,
        createdById: 'admin-user',
      },
    });
    assert.ok(inv1.id);

    // 2. Attempt duplicate active invoice for same student, term, and feeStructure -> REJECTED
    await assert.rejects(
      async () => {
        await prisma.finInvoice.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            studentId: studentA1.id,
            academicYearId: academicYearA.id,
            termId: academicTermA.id,
            feeStructureId: feeStructureA.id,
            invoiceNumber: invNum2,
            status: FinInvoiceStatus.ISSUED,
            dueDate: new Date('2026-10-31'),
            subtotalAmount: 150000,
            totalAmount: 150000,
            balanceRemaining: 150000,
            createdById: 'admin-user',
          },
        });
      },
      /unique constraint|Unique constraint failed/i,
      'Duplicate active catalog invoice must be rejected by partial unique index'
    );

    // 3. Different student succeeds
    const inv3 = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA2.id, // Student 2
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        feeStructureId: feeStructureA.id,
        invoiceNumber: invNum2,
        status: FinInvoiceStatus.ISSUED,
        dueDate: new Date('2026-10-31'),
        subtotalAmount: 150000,
        totalAmount: 150000,
        balanceRemaining: 150000,
        createdById: 'admin-user',
      },
    });
    assert.ok(inv3.id, 'Catalog invoice for different student succeeds');
  });

  // -------------------------------------------------------------
  // TEST 5: Ad-Hoc Invoice Idempotency Key Uniqueness
  // -------------------------------------------------------------
  test('5. Ad-Hoc Invoicing: Idempotency key uniqueness enforced per school', async () => {
    const idempKey = `IDEMP-${Date.now()}`;

    const inv1 = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        idempotencyKey: idempKey,
        invoiceNumber: `INV-ADH-1-${Date.now()}`,
        dueDate: new Date('2026-10-31'),
        subtotalAmount: 25000,
        totalAmount: 25000,
        balanceRemaining: 25000,
        createdById: 'admin-user',
      },
    });
    assert.ok(inv1.id);

    // Attempt second invoice with same idempotency key on School A -> REJECTED
    await assert.rejects(
      async () => {
        await prisma.finInvoice.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            studentId: studentA1.id,
            academicYearId: academicYearA.id,
            termId: academicTermA.id,
            idempotencyKey: idempKey,
            invoiceNumber: `INV-ADH-2-${Date.now()}`,
            dueDate: new Date('2026-10-31'),
            subtotalAmount: 25000,
            totalAmount: 25000,
            balanceRemaining: 25000,
            createdById: 'admin-user',
          },
        });
      },
      /unique constraint|Unique constraint failed/i,
      'Duplicate idempotency key must be rejected'
    );
  });

  // -------------------------------------------------------------
  // TEST 6: Active Replacement Uniqueness & Concurrency Safety
  // -------------------------------------------------------------
  test('6. Replacement Uniqueness: Exactly one active replacement permitted for voided invoice', async () => {
    // 1. Create and void an original catalog invoice
    const origInvoice = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-ORIG-${Date.now()}`,
        status: FinInvoiceStatus.VOIDED,
        voidReason: 'Mistakenly billed with incorrect scholarship allowance',
        voidedAt: new Date(),
        dueDate: new Date('2026-10-31'),
        subtotalAmount: 150000,
        totalAmount: 150000,
        balanceRemaining: 150000,
        createdById: 'admin-user',
      },
    });

    // 2. Concurrently attempt two replacements referencing origInvoice.id
    const rep1Promise = prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        replacedInvoiceId: origInvoice.id,
        invoiceNumber: `INV-REP-1-${Date.now()}`,
        status: FinInvoiceStatus.ISSUED,
        dueDate: new Date('2026-10-31'),
        subtotalAmount: 120000,
        totalAmount: 120000,
        balanceRemaining: 120000,
        createdById: 'admin-user',
      },
    });

    const rep2Promise = prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        replacedInvoiceId: origInvoice.id,
        invoiceNumber: `INV-REP-2-${Date.now()}`,
        status: FinInvoiceStatus.ISSUED,
        dueDate: new Date('2026-10-31'),
        subtotalAmount: 120000,
        totalAmount: 120000,
        balanceRemaining: 120000,
        createdById: 'admin-user',
      },
    });

    const results = await Promise.allSettled([rep1Promise, rep2Promise]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    assert.equal(fulfilled.length, 1, 'Exactly one concurrent replacement invoice must succeed');
    assert.equal(rejected.length, 1, 'Exactly one concurrent replacement invoice must fail');
    assert.match(
      rejected[0].reason.message,
      /unique constraint|Unique constraint failed/i,
      'Rejection must be due to fin_invoices_active_replacement_unique index collision'
    );
  });

  // -------------------------------------------------------------
  // TEST 7: Check Constraints (Arithmetic and Positive Rates)
  // -------------------------------------------------------------
  test('7. Database Constraints: Check constraints enforce subtotal, balance, and positive values', async () => {
    const inv = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-CHK-${Date.now()}`,
        status: FinInvoiceStatus.DRAFT,
        dueDate: new Date('2026-10-31'),
        subtotalAmount: 50000,
        totalAmount: 50000,
        balanceRemaining: 50000,
        createdById: 'admin-user',
      },
    });

    // A: Subtotal constraint violation (unitAmount: 10000, qty: 2, subtotal: 9999)
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "fin_invoice_items" (
            "id", "tenantId", "schoolId", "invoiceId", "revenueAccountId", "revenueAccountCode",
            "name", "category", "quantity", "unitAmount", "subtotalAmount", "createdAt"
          ) VALUES (
            gen_random_uuid(), '${tenantA.id}', '${schoolA.id}', '${inv.id}', '${acctTuitionRev.id}', '4010',
            'Arithmetic Fault Item', 'TUITION', 2, 10000, 9999, NOW()
          );
        `);
      },
      /chk_fin_invoice_item_subtotal/i,
      'Must reject item where subtotalAmount != unitAmount * quantity'
    );

    // B: Balance constraint violation (total: 50000, paid: 0, balanceRemaining: 40000)
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "fin_invoices" (
            "id", "tenantId", "schoolId", "studentId", "academicYearId", "termId",
            "invoiceNumber", "status", "dueDate", "subtotalAmount", "totalAmount",
            "paidAmount", "balanceRemaining", "createdById", "createdAt", "updatedAt"
          ) VALUES (
            gen_random_uuid(), '${tenantA.id}', '${schoolA.id}', '${studentA1.id}', '${academicYearA.id}', '${academicTermA.id}',
            'INV-BAL-FAULT', 'DRAFT', NOW(), 50000, 50000, 0, 40000, 'admin', NOW(), NOW()
          );
        `);
      },
      /chk_fin_invoice_balance/i,
      'Must reject invoice where balanceRemaining != totalAmount - paidAmount'
    );

    // C: Negative unit amount violation
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "fin_invoice_items" (
            "id", "tenantId", "schoolId", "invoiceId", "revenueAccountId", "revenueAccountCode",
            "name", "category", "quantity", "unitAmount", "subtotalAmount", "createdAt"
          ) VALUES (
            gen_random_uuid(), '${tenantA.id}', '${schoolA.id}', '${inv.id}', '${acctTuitionRev.id}', '4010',
            'Negative Rate', 'TUITION', 1, -500, -500, NOW()
          );
        `);
      },
      /chk_fin_invoice_item_positive/i,
      'Must reject item with negative unitAmount'
    );
  });

  // -------------------------------------------------------------
  // TEST 8: Immutability and Void Guards Triggers
  // -------------------------------------------------------------
  test('8. Database Triggers: Enforce item immutability on ISSUED invoices and void rules', async () => {
    // 1. Create a DRAFT invoice and add a line item
    const draftInv = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA2.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-IMM-${Date.now()}`,
        status: FinInvoiceStatus.DRAFT,
        dueDate: new Date('2026-10-31'),
        subtotalAmount: 10000,
        totalAmount: 10000,
        balanceRemaining: 10000,
        createdById: 'admin-user',
      },
    });

    const item = await prisma.finInvoiceItem.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        invoiceId: draftInv.id,
        revenueAccountId: acctTuitionRev.id,
        revenueAccountCode: '4010',
        name: 'Original Tuition',
        category: FinFeeCategory.TUITION,
        quantity: 1,
        unitAmount: 10000,
        subtotalAmount: 10000,
      },
    });

    // 2. Transition invoice to ISSUED
    const issuedInv = await prisma.finInvoice.update({
      where: { id: draftInv.id },
      data: { status: FinInvoiceStatus.ISSUED },
    });
    assert.equal(issuedInv.status, FinInvoiceStatus.ISSUED);

    // Attempting to modify line item on ISSUED invoice -> BLOCKED BY TRIGGER
    await assert.rejects(
      async () => {
        await prisma.finInvoiceItem.update({
          where: { id: item.id },
          data: { name: 'Mutated Item Name' },
        });
      },
      /INVOICE_ITEM_IMMUTABLE/i,
      'Trigger must reject mutating line items of an ISSUED invoice'
    );

    // Attempting to delete line item on ISSUED invoice -> BLOCKED BY TRIGGER
    // Use maintenance client to verify DB-level immutability trigger rather than failing at role permission boundary
    const deleteClient = maintPrisma || prisma;
    await assert.rejects(
      async () => {
        await deleteClient.finInvoiceItem.delete({
          where: { id: item.id },
        });
      },
      /INVOICE_ITEM_IMMUTABLE/i,
      'Trigger must reject deleting line items of an ISSUED invoice'
    );

    // Attempting to add new line item to ISSUED invoice -> BLOCKED BY TRIGGER
    await assert.rejects(
      async () => {
        await prisma.finInvoiceItem.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            invoiceId: issuedInv.id,
            revenueAccountId: acctLevyRev.id,
            revenueAccountCode: '4020',
            name: 'Late Levy',
            category: FinFeeCategory.FACILITY_LEVY,
            quantity: 1,
            unitAmount: 5000,
            subtotalAmount: 5000,
          },
        });
      },
      /INVOICE_ITEM_IMMUTABLE/i,
      'Trigger must reject inserting new line item on an ISSUED invoice'
    );

    // Voiding without adequate reason (< 10 chars) -> BLOCKED BY TRIGGER
    await assert.rejects(
      async () => {
        await prisma.finInvoice.update({
          where: { id: issuedInv.id },
          data: { status: FinInvoiceStatus.VOIDED, voidReason: 'Short' },
        });
      },
      /VOID_REASON_REQUIRED/i,
      'Trigger must reject voiding without authoritative reason >= 10 chars'
    );

    // Voiding unpaid invoice with valid reason (>= 10 chars) -> SUCCEEDS
    const voided = await prisma.finInvoice.update({
      where: { id: issuedInv.id },
      data: {
        status: FinInvoiceStatus.VOIDED,
        voidReason: 'Student was formally transferred before billing commencement date',
      },
    });
    assert.equal(voided.status, FinInvoiceStatus.VOIDED);
    assert.ok(voided.voidedAt, 'voidedAt timestamp automatically populated by trigger');
  });

  // -------------------------------------------------------------
  // TEST 9: Worker Lease and Ownership Field Integrity
  // -------------------------------------------------------------
  test('9. Worker Fencing: In-transaction fencing query validates workerToken and unexpired lease', async () => {
    const workerTokenA = crypto.randomUUID();
    const workerTokenB = crypto.randomUUID();

    const run = await prisma.finBillingRun.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        feeStructureId: feeStructureA.id,
        targetType: FinBillingTargetType.CLASS,
        targetScopeId: classA.id,
        runNumber: `RUN-FENCE-${Date.now()}`,
        status: FinBillingRunStatus.PROCESSING,
        workerToken: workerTokenA,
        leaseExpiresAt: new Date(Date.now() + 60000), // Valid for 60s
        executedById: 'admin-user',
      },
    });

    // Fencing query with valid token and unexpired lease succeeds
    const rowsUpdated = await prisma.$executeRaw`
      UPDATE "fin_billing_runs"
      SET "heartbeatAt" = NOW(),
          "leaseExpiresAt" = NOW() + INTERVAL '30 seconds'
      WHERE "id" = ${run.id}
        AND "workerToken" = ${workerTokenA}
        AND "status" = 'PROCESSING'::"FinBillingRunStatus"
        AND "leaseExpiresAt" > NOW();
    `;
    assert.equal(rowsUpdated, 1, 'Active worker lease successfully confirmed and extended');

    // Stale worker B attempting fencing query -> 0 rows updated
    const staleRowsUpdated = await prisma.$executeRaw`
      UPDATE "fin_billing_runs"
      SET "heartbeatAt" = NOW(),
          "leaseExpiresAt" = NOW() + INTERVAL '30 seconds'
      WHERE "id" = ${run.id}
        AND "workerToken" = ${workerTokenB}
        AND "status" = 'PROCESSING'::"FinBillingRunStatus"
        AND "leaseExpiresAt" > NOW();
    `;
    assert.equal(staleRowsUpdated, 0, 'Stale worker with wrong token fails fencing check (0 rows affected)');
  });

  // -------------------------------------------------------------
  // TEST 10: Enrollment-History Preservation Across Transfers
  // -------------------------------------------------------------
  test('10. Enrollment History: Student transfers preserve historical Class A placement and exitDate', async () => {
    // 1. Create a student with initial placement in Class A
    const transferStudent = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        currentCampusId: campusA1.id,
        studentNumber: `STD-TR-${Date.now()}`,
        firstName: 'Chidi',
        lastName: 'Anagonye',
        status: StudentStatus.ACTIVE,
      },
    });

    const termStartDate = new Date('2026-09-01');
    const transferDate = new Date('2026-10-15'); // Transferred mid-term

    const initialEnrollment = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: transferStudent.id,
        academicYearId: academicYearA.id,
        classId: classA.id,
        classArmId: armA.id,
        campusId: campusA1.id,
        enrollmentDate: termStartDate,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // 2. Perform Transfer (simulating StudentsRepository.transferEnrollment)
    await prisma.$transaction(async (tx) => {
      // Mark old enrollment TRANSFERRED with exitDate
      await tx.studentEnrollment.update({
        where: { id: initialEnrollment.id },
        data: {
          status: EnrollmentStatus.TRANSFERRED,
          exitDate: transferDate,
          exitReason: 'Transferred to Campus A2 Class',
        },
      });

      // Create new active enrollment
      await tx.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          studentId: transferStudent.id,
          academicYearId: academicYearA.id,
          classId: classA.id,
          campusId: campusA2.id,
          enrollmentDate: transferDate,
          status: EnrollmentStatus.ACTIVE,
          notes: `Transferred from ${initialEnrollment.id}`,
        },
      });
    });

    // 3. Verify historical preservation
    const historicalPlacement = await prisma.studentEnrollment.findUnique({
      where: { id: initialEnrollment.id },
    });
    assert.equal(historicalPlacement.status, EnrollmentStatus.TRANSFERRED);
    assert.equal(historicalPlacement.classId, classA.id);
    assert.equal(historicalPlacement.campusId, campusA1.id);
    assert.ok(historicalPlacement.exitDate, 'Historical exitDate is preserved');

    // 4. Test historical billing eligibility rule on cut-off date: 2026-10-01 (before transferDate)
    const billingCutOff = new Date('2026-10-01');

    const eligibleOnCutOff = await prisma.studentEnrollment.findFirst({
      where: {
        studentId: transferStudent.id,
        academicYearId: academicYearA.id,
        classId: classA.id,
        enrollmentDate: { lte: billingCutOff },
        OR: [
          { exitDate: null },
          { exitDate: { gt: billingCutOff } },
        ],
      },
    });

    assert.ok(
      eligibleOnCutOff,
      'Student must remain historically eligible for a billing run targeting cut-off date prior to transfer date'
    );
    assert.equal(eligibleOnCutOff.id, initialEnrollment.id);
  });
});
