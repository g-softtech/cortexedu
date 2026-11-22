const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const {
  PrismaClient,
  FinAccountCategory,
  FinNormalBalance,
  FinAccountingPeriodStatus,
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinPaymentVerificationMethod,
  FinPaymentReconciliationStatus,
  FinRefundStatus,
  FinCreditNoteStatus,
  FinInvoiceStatus,
  StudentStatus,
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

describe('Finance Stage 2 Phase 2D.1 — Payments, Receipts, Refunds & Database Safeguards', async () => {
  let tenantA;
  let schoolA;
  let campusA1;
  let campusA2;
  let tenantB;
  let schoolB;
  let studentA1;
  let studentA2;
  let studentB1;
  let acctBank;
  let acctCash;
  let acctAR;
  let acctUnapplied;
  let acctRefundPayable;
  let invoiceA1;
  let invoiceA2;
  let academicYearA;
  let academicTermA;

  const suffix = Date.now().toString().slice(-6);

  before(async () => {
    // 1. Provision Multi-Tenant Fixtures
    tenantA = await prisma.tenant.create({
      data: { name: `Fin2D Tenant A ${suffix}`, slug: `fin2d-ten-a-${suffix}` },
    });
    schoolA = await prisma.school.create({
      data: { tenantId: tenantA.id, name: `Fin2D School A ${suffix}`, code: `SCH_A_${suffix}` },
    });
    campusA1 = await prisma.campus.create({
      data: { tenantId: tenantA.id, schoolId: schoolA.id, name: `Main Campus ${suffix}`, code: `MAIN_${suffix}` },
    });
    campusA2 = await prisma.campus.create({
      data: { tenantId: tenantA.id, schoolId: schoolA.id, name: `Annex Campus ${suffix}`, code: `ANNEX_${suffix}` },
    });

    tenantB = await prisma.tenant.create({
      data: { name: `Fin2D Tenant B ${suffix}`, slug: `fin2d-ten-b-${suffix}` },
    });
    schoolB = await prisma.school.create({
      data: { tenantId: tenantB.id, name: `Fin2D School B ${suffix}`, code: `SCH_B_${suffix}` },
    });

    // 2. Provision Chart of Accounts for School A
    acctBank = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: `1010-${suffix}`,
        name: 'School Operating Bank Account',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
      },
    });

    acctCash = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: `1020-${suffix}`,
        name: 'Cash-in-Hand / Cashier Till',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
      },
    });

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

    acctUnapplied = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: `2020-${suffix}`,
        name: 'Unapplied Payments Clearing',
        category: FinAccountCategory.LIABILITY,
        normalBalance: FinNormalBalance.CREDIT,
      },
    });

    acctRefundPayable = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: `2040-${suffix}`,
        name: 'Refund Payable',
        category: FinAccountCategory.LIABILITY,
        normalBalance: FinNormalBalance.CREDIT,
      },
    });

    // 3. Provision Students
    studentA1 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        currentCampusId: campusA1.id,
        studentNumber: `STU-A1-${suffix}`,
        firstName: 'Adeola',
        lastName: 'Ogunlesi',
        status: StudentStatus.ACTIVE,
      },
    });

    studentA2 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        currentCampusId: campusA1.id,
        studentNumber: `STU-A2-${suffix}`,
        firstName: 'Babajide',
        lastName: 'Sanwo',
        status: StudentStatus.ACTIVE,
      },
    });

    studentB1 = await prisma.student.create({
      data: {
        tenantId: tenantB.id,
        schoolId: schoolB.id,
        studentNumber: `STU-B1-${suffix}`,
        firstName: 'CrossTenant',
        lastName: 'Student',
        status: StudentStatus.ACTIVE,
      },
    });

    // 4. Provision Academic Terms and Invoices
    academicYearA = await prisma.academicYear.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `2026/2027 ${suffix}`,
        code: `AY-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
      },
    });

    academicTermA = await prisma.academicTerm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYearA.id,
        name: `Term 1 ${suffix}`,
        code: `T1-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
      },
    });

    invoiceA1 = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: studentA1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-${suffix}-000001`,
        status: FinInvoiceStatus.ISSUED,
        dueDate: new Date('2026-10-31'),
        subtotalAmount: 150000.00,
        discountAmount: 0.00,
        totalAmount: 150000.00,
        paidAmount: 0.00,
        balanceRemaining: 150000.00,
        createdById: 'admin-1',
      },
    });

    invoiceA2 = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: studentA2.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-${suffix}-000002`,
        status: FinInvoiceStatus.ISSUED,
        dueDate: new Date('2026-10-31'),
        subtotalAmount: 80000.00,
        discountAmount: 0.00,
        totalAmount: 80000.00,
        paidAmount: 0.00,
        balanceRemaining: 80000.00,
        createdById: 'admin-1',
      },
    });
  });

  after(async () => {
    if (maintPrisma) {
      await maintPrisma.$disconnect();
    }
    await prisma.$disconnect();
  });

  // --------------------------------------------------------------------------
  // TEST 1: Payment Creation Across Channels & Verification Methods
  // --------------------------------------------------------------------------
  test('TC_FIN_STAGE2D_01: Should create payments across all 4 payment channels with correct defaults', async () => {
    // 1. CASH with CASHIER_VERIFIED
    const cashPayment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-000001`,
        channel: FinPaymentChannel.CASH,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        verificationMethod: FinPaymentVerificationMethod.CASHIER_VERIFIED,
        amount: 50000.00,
        unallocatedAmount: 50000.00,
        depositedAccountId: acctCash.id,
        payerName: 'Mr. Ogunlesi',
        payerRelationship: 'FATHER',
        receivedById: 'cashier-1',
        confirmedById: 'cashier-1',
        confirmedAt: new Date(),
      },
    });

    assert.equal(cashPayment.channel, 'CASH');
    assert.equal(cashPayment.settlementStatus, 'CONFIRMED');
    assert.equal(cashPayment.reconciliationStatus, 'UNRECONCILED');
    assert.equal(Number(cashPayment.amount), 50000.00);
    assert.equal(Number(cashPayment.allocatedAmount), 0.00);
    assert.equal(Number(cashPayment.unallocatedAmount), 50000.00);

    // 2. BANK_TRANSFER in PENDING_CLEARANCE
    const transferPayment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-000002`,
        channel: FinPaymentChannel.BANK_TRANSFER,
        settlementStatus: FinPaymentSettlementStatus.PENDING_CLEARANCE,
        amount: 100000.00,
        unallocatedAmount: 100000.00,
        depositedAccountId: acctBank.id,
        transactionReference: `GTB-TRF-${suffix}-001`,
        payerName: 'Mrs. Ogunlesi',
        payerRelationship: 'MOTHER',
        receivedById: 'bursar-1',
      },
    });
    assert.equal(transferPayment.channel, 'BANK_TRANSFER');
    assert.equal(transferPayment.settlementStatus, 'PENDING_CLEARANCE');

    // 3. POS in INITIATED
    const posPayment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-000003`,
        channel: FinPaymentChannel.POS,
        settlementStatus: FinPaymentSettlementStatus.INITIATED,
        amount: 25000.00,
        unallocatedAmount: 25000.00,
        depositedAccountId: acctBank.id,
        transactionReference: `POS-RRN-${suffix}-001`,
        payerName: 'Mr. Ogunlesi',
        receivedById: 'cashier-1',
      },
    });
    assert.equal(posPayment.channel, 'POS');

    // 4. ONLINE_GATEWAY
    const gatewayPayment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-000004`,
        channel: FinPaymentChannel.ONLINE_GATEWAY,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        verificationMethod: FinPaymentVerificationMethod.GATEWAY_SETTLED,
        amount: 75000.00,
        unallocatedAmount: 75000.00,
        depositedAccountId: acctBank.id,
        transactionReference: `PAYSTACK-${suffix}-001`,
        idempotencyKey: `idemp-paystack-${suffix}`,
        payerName: 'Adeola Ogunlesi',
        payerEmail: 'adeola@example.com',
        receivedById: 'system-gateway',
        confirmedAt: new Date(),
      },
    });
    assert.equal(gatewayPayment.channel, 'ONLINE_GATEWAY');
  });

  // --------------------------------------------------------------------------
  // TEST 2: Multi-Tenant and Multi-School Foreign Key Restrictions
  // --------------------------------------------------------------------------
  test('TC_FIN_STAGE2D_02: Should reject cross-tenant and cross-school references', async () => {
    // Attempt to create payment in School A referencing Student B1 from School B
    await assert.rejects(
      async () => {
        await prisma.finPayment.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            studentId: studentB1.id, // School B student!
            paymentNumber: `PMT-${suffix}-CROSS-1`,
            channel: FinPaymentChannel.CASH,
            amount: 10000.00,
            unallocatedAmount: 10000.00,
            depositedAccountId: acctCash.id,
            payerName: 'Cross Payer',
            receivedById: 'admin-1',
          },
        });
      },
      /foreign key/i,
      'Expected cross-school student reference to be rejected by foreign key constraint'
    );
  });

  // --------------------------------------------------------------------------
  // TEST 3: Positive Amount and Conservation of Funds Check Constraints
  // --------------------------------------------------------------------------
  test('TC_FIN_STAGE2D_03: Should reject zero or negative payment amount', async () => {
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "fin_payments" (
            "id", "tenantId", "schoolId", "studentId", "paymentNumber", "channel",
            "settlementStatus", "amount", "allocatedAmount", "unallocatedAmount", "refundedAmount",
            "currency", "depositedAccountId", "payerName", "receivedById", "updatedAt"
          ) VALUES (
            gen_random_uuid(), '${tenantA.id}', '${schoolA.id}', '${studentA1.id}',
            'PMT-${suffix}-ZERO', 'CASH', 'CONFIRMED', 0.00, 0.00, 0.00, 0.00,
            'NGN', '${acctCash.id}', 'Payer Zero', 'admin-1', NOW()
          );
        `);
      },
      /chk_fin_payment_amounts/i,
      'Expected amount <= 0 to violate chk_fin_payment_amounts'
    );
  });

  test('TC_FIN_STAGE2D_04: Should enforce conservation of funds (allocated + unallocated = amount)', async () => {
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "fin_payments" (
            "id", "tenantId", "schoolId", "studentId", "paymentNumber", "channel",
            "settlementStatus", "amount", "allocatedAmount", "unallocatedAmount", "refundedAmount",
            "currency", "depositedAccountId", "payerName", "receivedById", "updatedAt"
          ) VALUES (
            gen_random_uuid(), '${tenantA.id}', '${schoolA.id}', '${studentA1.id}',
            'PMT-${suffix}-IMBAL', 'CASH', 'CONFIRMED', 100000.00, 40000.00, 50000.00, 0.00,
            'NGN', '${acctCash.id}', 'Payer Imbalance', 'admin-1', NOW()
          );
        `);
      },
      /chk_fin_payment_amounts/i,
      'Expected allocatedAmount (40k) + unallocatedAmount (50k) != amount (100k) to be rejected'
    );
  });

  // --------------------------------------------------------------------------
  // TEST 4: Unconfirmed Payment Allocation Gating
  // --------------------------------------------------------------------------
  test('TC_FIN_STAGE2D_05: Should reject non-zero allocatedAmount on unconfirmed payments via check constraint', async () => {
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "fin_payments" (
            "id", "tenantId", "schoolId", "studentId", "paymentNumber", "channel",
            "settlementStatus", "amount", "allocatedAmount", "unallocatedAmount", "refundedAmount",
            "currency", "depositedAccountId", "payerName", "receivedById", "updatedAt"
          ) VALUES (
            gen_random_uuid(), '${tenantA.id}', '${schoolA.id}', '${studentA1.id}',
            'PMT-${suffix}-UNCONF-ALLOC', 'BANK_TRANSFER', 'PENDING_CLEARANCE', 100000.00, 50000.00, 50000.00, 0.00,
            'NGN', '${acctBank.id}', 'Payer Pending', 'admin-1', NOW()
          );
        `);
      },
      /chk_fin_payment_unconfirmed_zero_allocation/i,
      'Expected unconfirmed payment with non-zero allocatedAmount to be rejected'
    );
  });

  test('TC_FIN_STAGE2D_06: Trigger should block creating FinPaymentAllocation on unconfirmed payment', async () => {
    // Find unconfirmed payment from Test 1
    const unconfirmed = await prisma.finPayment.findFirst({
      where: { schoolId: schoolA.id, settlementStatus: FinPaymentSettlementStatus.PENDING_CLEARANCE },
    });

    await assert.rejects(
      async () => {
        await prisma.finPaymentAllocation.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            paymentId: unconfirmed.id,
            invoiceId: invoiceA1.id,
            allocatedAmount: 20000.00,
            allocatedById: 'admin-1',
          },
        });
      },
      /Only CONFIRMED payments can be allocated/i,
      'Expected trigger fn_fin_payment_allocation_guard to block allocation on unconfirmed payment'
    );
  });

  // --------------------------------------------------------------------------
  // TEST 5: Allocation Safeguards: Single-Student Invariant & Ceiling Limit
  // --------------------------------------------------------------------------
  test('TC_FIN_STAGE2D_07: Should prohibit cross-student payment allocation', async () => {
    // Payment belongs to studentA1, invoiceA2 belongs to studentA2
    const payment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-ALLOC-GUARD-1`,
        channel: FinPaymentChannel.CASH,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 80000.00,
        unallocatedAmount: 80000.00,
        depositedAccountId: acctCash.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'cashier-1',
      },
    });

    await assert.rejects(
      async () => {
        await prisma.finPaymentAllocation.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            paymentId: payment.id,
            invoiceId: invoiceA2.id, // Belongs to Student A2!
            allocatedAmount: 50000.00,
            allocatedById: 'cashier-1',
          },
        });
      },
      /Cross-student payment allocation is prohibited/i,
      'Expected trigger to reject allocating Student 1 payment to Student 2 invoice'
    );
  });

  test('TC_FIN_STAGE2D_08: Should enforce allocation limit (allocations cannot exceed payment amount)', async () => {
    const payment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-ALLOC-CEIL`,
        channel: FinPaymentChannel.CASH,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 50000.00,
        unallocatedAmount: 50000.00,
        depositedAccountId: acctCash.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'cashier-1',
      },
    });

    // Valid allocation: 40,000
    await prisma.finPaymentAllocation.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        paymentId: payment.id,
        invoiceId: invoiceA1.id,
        allocatedAmount: 40000.00,
        allocatedById: 'cashier-1',
      },
    });

    // Excess allocation: 20,000 (total would be 60,000 > 50,000)
    await assert.rejects(
      async () => {
        await prisma.finPaymentAllocation.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            paymentId: payment.id,
            invoiceId: invoiceA1.id,
            allocatedAmount: 20000.00,
            allocatedById: 'cashier-1',
          },
        });
      },
      /Total allocated amounts .* would exceed payment .*total amount/i,
      'Expected trigger to reject cumulative allocations exceeding payment total amount'
    );
  });

  // --------------------------------------------------------------------------
  // TEST 6: Confirmed Payment Immutability Safeguards
  // --------------------------------------------------------------------------
  test('TC_FIN_STAGE2D_09: Should prohibit deletion of CONFIRMED payments', async () => {
    const payment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-IMMUT-DEL`,
        channel: FinPaymentChannel.CASH,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 30000.00,
        unallocatedAmount: 30000.00,
        depositedAccountId: acctCash.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'cashier-1',
      },
    });

    // Use maintenance client to verify DB-level immutability trigger rather than failing at role permission boundary
    const deleteClient = maintPrisma || prisma;
    await assert.rejects(
      async () => {
        await deleteClient.finPayment.delete({
          where: { id: payment.id },
        });
      },
      /Cannot delete confirmed payment/i,
      'Expected trigger trg_fin_payment_immutability to block DELETE of CONFIRMED payment'
    );
  });

  test('TC_FIN_STAGE2D_10: Should prohibit updating core financial facts of CONFIRMED payments', async () => {
    const payment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-IMMUT-UPD`,
        channel: FinPaymentChannel.CASH,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 30000.00,
        unallocatedAmount: 30000.00,
        depositedAccountId: acctCash.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'cashier-1',
      },
    });

    // 1. Attempt to alter amount
    await assert.rejects(
      async () => {
        await prisma.finPayment.update({
          where: { id: payment.id },
          data: { amount: 35000.00 },
        });
      },
      /Cannot modify core financial properties/i,
      'Expected trigger to block modification of payment amount'
    );

    // 2. Attempt to alter studentId
    await assert.rejects(
      async () => {
        await prisma.finPayment.update({
          where: { id: payment.id },
          data: { studentId: studentA2.id },
        });
      },
      /Cannot modify core financial properties/i,
      'Expected trigger to block modification of studentId'
    );

    // 3. Attempt to alter channel
    await assert.rejects(
      async () => {
        await prisma.finPayment.update({
          where: { id: payment.id },
          data: { channel: FinPaymentChannel.BANK_TRANSFER },
        });
      },
      /Cannot modify core financial properties/i,
      'Expected trigger to block modification of channel'
    );
  });

  test('TC_FIN_STAGE2D_11: Should allow permitted lifecycle and reconciliation updates on CONFIRMED payments', async () => {
    const payment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-PERMIT-UPD`,
        channel: FinPaymentChannel.BANK_TRANSFER,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 70000.00,
        unallocatedAmount: 70000.00,
        depositedAccountId: acctBank.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'bursar-1',
      },
    });

    // Update reconciliation status & notes (permitted lifecycle operations)
    const updated = await prisma.finPayment.update({
      where: { id: payment.id },
      data: {
        reconciliationStatus: FinPaymentReconciliationStatus.RECONCILED,
        reconciledAt: new Date(),
        reconciledById: 'bursar-1',
        reconciliationNotes: 'Bank statement line matched successfully',
        notes: 'Verified against GTBank statement page 4',
        allocatedAmount: 20000.00,
        unallocatedAmount: 50000.00,
      },
    });

    assert.equal(updated.reconciliationStatus, 'RECONCILED');
    assert.equal(updated.reconciliationNotes, 'Bank statement line matched successfully');
    assert.equal(Number(updated.allocatedAmount), 20000.00);
    assert.equal(Number(updated.unallocatedAmount), 50000.00);
  });

  // --------------------------------------------------------------------------
  // TEST 7: Refund Safeguards and Multi-Stage Lifecycle
  // --------------------------------------------------------------------------
  test('TC_FIN_STAGE2D_12: Should enforce refund limits and target payment validation', async () => {
    const payment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-REFUND-1`,
        channel: FinPaymentChannel.CASH,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 40000.00,
        unallocatedAmount: 40000.00,
        depositedAccountId: acctCash.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'cashier-1',
      },
    });

    // Valid partial refund request: 25,000
    const rfd1 = await prisma.finRefund.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        refundNumber: `RFD-${suffix}-000001`,
        paymentId: payment.id,
        amount: 25000.00,
        reason: 'Duplicate fee paid by sponsor',
        status: FinRefundStatus.REQUESTED,
        requestedById: 'bursar-1',
      },
    });
    assert.equal(rfd1.status, 'REQUESTED');

    // Second refund exceeding balance: 20,000 (total 45,000 > 40,000)
    await assert.rejects(
      async () => {
        await prisma.finRefund.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            refundNumber: `RFD-${suffix}-000002`,
            paymentId: payment.id,
            amount: 20000.00,
            reason: 'Excess refund attempt',
            status: FinRefundStatus.REQUESTED,
            requestedById: 'bursar-1',
          },
        });
      },
      /Total active refund amounts .* would exceed payment (unrefunded )?total amount/i,
      'Expected trigger to reject cumulative refunds exceeding payment amount'
    );

    // Approve and disburse first refund
    const disbursed = await prisma.finRefund.update({
      where: { id: rfd1.id },
      data: {
        status: FinRefundStatus.DISBURSED,
        approvedById: 'principal-1',
        approvedAt: new Date(),
        disbursedById: 'bursar-1',
        disbursedAt: new Date(),
        disbursementReference: `DISB-TRF-${suffix}-001`,
      },
    });
    assert.equal(disbursed.status, 'DISBURSED');
    assert.equal(disbursed.disbursementReference, `DISB-TRF-${suffix}-001`);
  });

  // --------------------------------------------------------------------------
  // TEST 8: Credit Note Safeguards and Traceability
  // --------------------------------------------------------------------------
  test('TC_FIN_STAGE2D_13: Should enforce credit note invoice matching and ceiling limits', async () => {
    // Valid Credit Note: 30,000 on Invoice A1 (total 150,000)
    const crn = await prisma.finCreditNote.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        creditNoteNumber: `CRN-${suffix}-000001`,
        invoiceId: invoiceA1.id,
        studentId: studentA1.id,
        amount: 30000.00,
        reason: 'Sibling rebate concession authorized by board',
        status: FinCreditNoteStatus.ISSUED,
        issuedById: 'admin-1',
        issuedAt: new Date(),
      },
    });
    assert.equal(crn.status, 'ISSUED');
    assert.equal(Number(crn.amount), 30000.00);

    // Mismatched student credit note
    await assert.rejects(
      async () => {
        await prisma.finCreditNote.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            creditNoteNumber: `CRN-${suffix}-000002`,
            invoiceId: invoiceA1.id,
            studentId: studentA2.id, // Does not match studentA1 on Invoice A1!
            amount: 10000.00,
            reason: 'Mismatched student test',
            issuedById: 'admin-1',
          },
        });
      },
      /Credit note tenant, school or student does not match target invoice/i,
      'Expected trigger to reject student mismatch on credit note'
    );

    // Excess amount credit note (> 150,000)
    await assert.rejects(
      async () => {
        await prisma.finCreditNote.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            creditNoteNumber: `CRN-${suffix}-000003`,
            invoiceId: invoiceA1.id,
            studentId: studentA1.id,
            amount: 200000.00, // Exceeds invoice totalAmount of 150,000
            reason: 'Excess credit note test',
            issuedById: 'admin-1',
          },
        });
      },
      /(Cumulative credit notes|Credit note amount) .* exceed invoice total amount/i,
      'Expected trigger to reject credit note exceeding invoice total amount'
    );
  });

  // --------------------------------------------------------------------------
  // TEST 9: Payment Receipt Creation & Number Uniqueness
  // --------------------------------------------------------------------------
  test('TC_FIN_STAGE2D_14: Should enforce receipt number uniqueness per school', async () => {
    const payment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-REC-1`,
        channel: FinPaymentChannel.CASH,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 20000.00,
        unallocatedAmount: 20000.00,
        depositedAccountId: acctCash.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'cashier-1',
      },
    });

    const receipt = await prisma.finPaymentReceipt.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        paymentId: payment.id,
        receiptNumber: `REC-${suffix}-000001`,
        totalAmount: 20000.00,
        payerName: 'Mr Ogunlesi',
        issuedById: 'cashier-1',
      },
    });
    assert.equal(receipt.receiptNumber, `REC-${suffix}-000001`);

    // Duplicate receipt number in same school
    await assert.rejects(
      async () => {
        await prisma.finPaymentReceipt.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            paymentId: payment.id,
            receiptNumber: `REC-${suffix}-000001`, // Duplicate!
            totalAmount: 20000.00,
            payerName: 'Mr Ogunlesi',
            issuedById: 'cashier-1',
          },
        });
      },
      /Unique constraint failed on the fields: \(`schoolId`,`receiptNumber`\)/i,
      'Expected duplicate receipt number to fail unique constraint'
    );
  });

  // --------------------------------------------------------------------------
  // TEST 10: Payment Fund Conservation Mathematics (Audit Part A.1)
  // --------------------------------------------------------------------------
  test('TC_FIN_STAGE2D_15: Should maintain exact fund conservation across all states (amount = allocated + unallocated + refunded)', async () => {
    // 1. Entirely Allocated: 100k amount = 100k allocated + 0 unallocated + 0 refunded
    const p1 = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-CONSERV-ALL-ALLOC`,
        channel: FinPaymentChannel.CASH,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 100000.00,
        allocatedAmount: 100000.00,
        unallocatedAmount: 0.00,
        refundedAmount: 0.00,
        depositedAccountId: acctCash.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'cashier-1',
      },
    });
    assert.equal(Number(p1.allocatedAmount) + Number(p1.unallocatedAmount) + Number(p1.refundedAmount), 100000.00);

    // 2. Entirely Unapplied: 100k amount = 0 allocated + 100k unallocated + 0 refunded
    const p2 = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-CONSERV-ALL-UNAPP`,
        channel: FinPaymentChannel.BANK_TRANSFER,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 100000.00,
        allocatedAmount: 0.00,
        unallocatedAmount: 100000.00,
        refundedAmount: 0.00,
        depositedAccountId: acctBank.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'bursar-1',
      },
    });
    assert.equal(Number(p2.allocatedAmount) + Number(p2.unallocatedAmount) + Number(p2.refundedAmount), 100000.00);

    // 3. Partially Allocated with Unapplied: 100k amount = 60k allocated + 40k unallocated + 0 refunded
    const p3 = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-CONSERV-PARTIAL`,
        channel: FinPaymentChannel.POS,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 100000.00,
        allocatedAmount: 60000.00,
        unallocatedAmount: 40000.00,
        refundedAmount: 0.00,
        depositedAccountId: acctBank.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'cashier-1',
      },
    });
    assert.equal(Number(p3.allocatedAmount) + Number(p3.unallocatedAmount) + Number(p3.refundedAmount), 100000.00);

    // 4. Refunded from Unapplied: 100k amount = 60k allocated + 15k unallocated + 25k refunded
    const p4 = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-CONSERV-REFUNDED`,
        channel: FinPaymentChannel.CASH,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 100000.00,
        allocatedAmount: 60000.00,
        unallocatedAmount: 15000.00,
        refundedAmount: 25000.00,
        depositedAccountId: acctCash.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'cashier-1',
      },
    });
    assert.equal(Number(p4.allocatedAmount) + Number(p4.unallocatedAmount) + Number(p4.refundedAmount), 100000.00);
  });

  // --------------------------------------------------------------------------
  // TEST 11: Refund Eligibility and Invoice Allocation Traceability (Audit Part A.2)
  // --------------------------------------------------------------------------
  test('TC_FIN_STAGE2D_16: Should reject invoice refund if payment was never allocated to target invoice', async () => {
    // Payment created but NOT allocated to invoiceA1
    const payment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-NO-ALLOC-REFUND`,
        channel: FinPaymentChannel.CASH,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 50000.00,
        unallocatedAmount: 50000.00,
        depositedAccountId: acctCash.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'cashier-1',
      },
    });

    // Attempt to refund targeting invoiceA1 without having allocated funds to it
    await assert.rejects(
      async () => {
        await prisma.finRefund.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            refundNumber: `RFD-${suffix}-ERR-NO-ALLOC`,
            paymentId: payment.id,
            invoiceId: invoiceA1.id,
            amount: 20000.00,
            reason: 'Invalid invoice refund attempt',
            status: FinRefundStatus.REQUESTED,
            requestedById: 'bursar-1',
          },
        });
      },
      /Payment .* has zero allocation to this invoice/i,
      'Expected trigger to reject refund for invoice with zero allocation'
    );
  });

  test('TC_FIN_STAGE2D_17: Should reject invoice refund exceeding allocated amount on that specific invoice', async () => {
    const payment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-EXCEED-INV-ALLOC`,
        channel: FinPaymentChannel.CASH,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 60000.00,
        unallocatedAmount: 60000.00,
        depositedAccountId: acctCash.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'cashier-1',
      },
    });

    // Allocate 30,000 to invoiceA1
    await prisma.finPaymentAllocation.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        paymentId: payment.id,
        invoiceId: invoiceA1.id,
        allocatedAmount: 30000.00,
        allocatedById: 'cashier-1',
      },
    });

    // Valid partial invoice refund: 15,000 <= 30,000
    const rfdValid = await prisma.finRefund.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        refundNumber: `RFD-${suffix}-VALID-INV-1`,
        paymentId: payment.id,
        invoiceId: invoiceA1.id,
        amount: 15000.00,
        reason: 'Authorized partial refund on invoice',
        status: FinRefundStatus.APPROVED,
        requestedById: 'bursar-1',
      },
    });
    assert.equal(rfdValid.status, 'APPROVED');

    // Excess invoice refund: 20,000 (cumulative would be 35,000 > 30,000 allocated)
    await assert.rejects(
      async () => {
        await prisma.finRefund.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            refundNumber: `RFD-${suffix}-EXCEED-INV-2`,
            paymentId: payment.id,
            invoiceId: invoiceA1.id,
            amount: 20000.00,
            reason: 'Excess invoice refund attempt',
            status: FinRefundStatus.REQUESTED,
            requestedById: 'bursar-1',
          },
        });
      },
      /Cumulative (active )?refunds on invoice .* would exceed (remaining|total) allocated amount/i,
      'Expected trigger to reject cumulative invoice refunds exceeding payment allocation'
    );
  });

  // --------------------------------------------------------------------------
  // TEST 12: Campus Isolation Safeguards (Audit Part A.3)
  // --------------------------------------------------------------------------
  test('TC_FIN_STAGE2D_18: Should reject cross-campus allocation between distinct campus-scoped records', async () => {
    // Invoice in Campus A2 (Annex)
    const invoiceA2Annex = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA2.id, // Annex campus
        studentId: studentA1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-${suffix}-ANNEX-001`,
        status: FinInvoiceStatus.ISSUED,
        dueDate: new Date('2026-10-31'),
        subtotalAmount: 50000.00,
        discountAmount: 0.00,
        totalAmount: 50000.00,
        paidAmount: 0.00,
        balanceRemaining: 50000.00,
        createdById: 'admin-1',
      },
    });

    // Payment scoped strictly to Campus A1 (Main)
    const paymentA1 = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id, // Main campus
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-CAMPUS-A1`,
        channel: FinPaymentChannel.CASH,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 40000.00,
        unallocatedAmount: 40000.00,
        depositedAccountId: acctCash.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'cashier-1',
      },
    });

    // Attempt cross-campus allocation: Payment (Main) -> Invoice (Annex)
    await assert.rejects(
      async () => {
        await prisma.finPaymentAllocation.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            paymentId: paymentA1.id,
            invoiceId: invoiceA2Annex.id,
            allocatedAmount: 20000.00,
            allocatedById: 'cashier-1',
          },
        });
      },
      /Campus mismatch: Cannot allocate payment from campus .* to invoice from campus/i,
      'Expected trigger to reject cross-campus allocation'
    );
  });

  test('TC_FIN_STAGE2D_19: Should reject cross-campus payment receipt', async () => {
    const payment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id, // Main campus
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-CAMPUS-REC-1`,
        channel: FinPaymentChannel.CASH,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 20000.00,
        unallocatedAmount: 20000.00,
        depositedAccountId: acctCash.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'cashier-1',
      },
    });

    // Attempt receipt with campusA2 on payment with campusA1
    await assert.rejects(
      async () => {
        await prisma.finPaymentReceipt.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA2.id, // Mismatched campus!
            paymentId: payment.id,
            receiptNumber: `REC-${suffix}-MISMATCH`,
            totalAmount: 20000.00,
            payerName: 'Mr Ogunlesi',
            issuedById: 'cashier-1',
          },
        });
      },
      /Campus mismatch: Receipt campus .* does not match payment campus/i,
      'Expected trigger to reject cross-campus receipt creation'
    );
  });

  test('TC_FIN_STAGE2D_20: Should reject cross-campus refund and credit note', async () => {
    const payment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id, // Main campus
        studentId: studentA1.id,
        paymentNumber: `PMT-${suffix}-CAMPUS-RFD-1`,
        channel: FinPaymentChannel.CASH,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 30000.00,
        unallocatedAmount: 30000.00,
        depositedAccountId: acctCash.id,
        payerName: 'Mr Ogunlesi',
        receivedById: 'cashier-1',
      },
    });

    // 1. Cross-campus refund
    await assert.rejects(
      async () => {
        await prisma.finRefund.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA2.id, // Mismatched campus!
            refundNumber: `RFD-${suffix}-CAMPUS-MISMATCH`,
            paymentId: payment.id,
            amount: 10000.00,
            reason: 'Cross campus refund test',
            requestedById: 'bursar-1',
          },
        });
      },
      /Campus mismatch: Refund campus .* does not match payment campus/i,
      'Expected trigger to reject cross-campus refund'
    );

    // 2. Cross-campus credit note on Invoice A1 (Main campus)
    await assert.rejects(
      async () => {
        await prisma.finCreditNote.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA2.id, // Mismatched campus! Invoice A1 is campusA1
            creditNoteNumber: `CRN-${suffix}-CAMPUS-MISMATCH`,
            invoiceId: invoiceA1.id,
            studentId: studentA1.id,
            amount: 15000.00,
            reason: 'Cross campus credit note test',
            issuedById: 'admin-1',
          },
        });
      },
      /Campus mismatch: Credit note campus .* does not match invoice campus/i,
      'Expected trigger to reject cross-campus credit note'
    );
  });

  // --------------------------------------------------------------------------
  // TEST 13: Cumulative Credit Note Ceiling on Invoice (Audit Part A.5)
  // --------------------------------------------------------------------------
  test('TC_FIN_STAGE2D_21: Should reject cumulative credit notes exceeding invoice total amount', async () => {
    // Create an invoice of 40,000
    const inv = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: studentA1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-${suffix}-CRN-CEIL`,
        status: FinInvoiceStatus.ISSUED,
        dueDate: new Date('2026-10-31'),
        subtotalAmount: 40000.00,
        discountAmount: 0.00,
        totalAmount: 40000.00,
        paidAmount: 0.00,
        balanceRemaining: 40000.00,
        createdById: 'admin-1',
      },
    });

    // Credit Note 1: 25,000 (valid <= 40,000)
    const crn1 = await prisma.finCreditNote.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        creditNoteNumber: `CRN-${suffix}-CEIL-01`,
        invoiceId: inv.id,
        studentId: studentA1.id,
        amount: 25000.00,
        reason: 'First credit note concession',
        status: FinCreditNoteStatus.ISSUED,
        issuedById: 'admin-1',
      },
    });
    assert.equal(crn1.status, 'ISSUED');

    // Credit Note 2: 20,000 (cumulative would be 45,000 > 40,000)
    await assert.rejects(
      async () => {
        await prisma.finCreditNote.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            creditNoteNumber: `CRN-${suffix}-CEIL-02`,
            invoiceId: inv.id,
            studentId: studentA1.id,
            amount: 20000.00,
            reason: 'Excess cumulative credit note',
            status: FinCreditNoteStatus.ISSUED,
            issuedById: 'admin-1',
          },
        });
      },
      /Cumulative credit notes .* would exceed invoice total amount/i,
      'Expected trigger to reject cumulative credit notes exceeding invoice total amount'
    );
  });

  // =========================================================================
  // TC_FIN_STAGE2D_22: Prohibits Receipt on UNCONFIRMED Payment
  // =========================================================================
  test('TC_FIN_STAGE2D_22: Should reject receipt issuance on unconfirmed payment', async () => {
    // Payment with PENDING_CLEARANCE
    const pmtPending = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        paymentNumber: `PMT-${suffix}-PENDING-REC`,
        channel: FinPaymentChannel.BANK_TRANSFER,
        amount: 30000.00,
        currency: 'NGN',
        studentId: studentA1.id,
        depositedAccountId: acctBank.id,
        payerName: 'Mr. Pending',
        settlementStatus: FinPaymentSettlementStatus.PENDING_CLEARANCE,
        unallocatedAmount: 30000.00,
        receivedById: 'cashier-1',
      },
    });

    await assert.rejects(
      async () => {
        await prisma.finPaymentReceipt.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            paymentId: pmtPending.id,
            receiptNumber: `REC-${suffix}-PENDING-FAIL`,
            totalAmount: 30000.00,
            currency: 'NGN',
            payerName: 'Mr. Pending',
            issuedById: 'bursar-1',
          },
        });
      },
      /RECEIPT_UNCONFIRMED_PAYMENT/i,
      'Expected trigger to reject receipt issuance for unconfirmed payment'
    );
  });

  // =========================================================================
  // TC_FIN_STAGE2D_23: Prohibits Duplicate Receipts for Same Payment
  // =========================================================================
  test('TC_FIN_STAGE2D_23: Should enforce unique receipt per payment (no duplicate receipts)', async () => {
    const pmtConf = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        paymentNumber: `PMT-${suffix}-REC-UNIQ`,
        channel: FinPaymentChannel.CASH,
        amount: 25000.00,
        currency: 'NGN',
        studentId: studentA1.id,
        depositedAccountId: acctCash.id,
        payerName: 'Mrs. Unique',
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        allocatedAmount: 25000.00,
        receivedById: 'cashier-1',
      },
    });

    // Receipt 1 succeeds
    const rec1 = await prisma.finPaymentReceipt.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        paymentId: pmtConf.id,
        receiptNumber: `REC-${suffix}-UNIQ-01`,
        totalAmount: 25000.00,
        currency: 'NGN',
        payerName: 'Mrs. Unique',
        issuedById: 'bursar-1',
      },
    });
    assert.ok(rec1.id);

    // Receipt 2 for same payment must fail with unique constraint violation
    await assert.rejects(
      async () => {
        await prisma.finPaymentReceipt.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            paymentId: pmtConf.id, // Duplicate payment!
            receiptNumber: `REC-${suffix}-UNIQ-02`,
            totalAmount: 25000.00,
            currency: 'NGN',
            payerName: 'Mrs. Unique',
            issuedById: 'bursar-1',
          },
        });
      },
      /Unique constraint failed on the fields: \(`schoolId`,`paymentId`\)|fin_payment_receipts_schoolId_paymentId_key/i,
      'Expected unique constraint failure for duplicate payment receipt'
    );
  });

  // =========================================================================
  // TC_FIN_STAGE2D_24: Rejects Receipt Total Exceeding Payment Amount
  // =========================================================================
  test('TC_FIN_STAGE2D_24: Should reject receipt totalAmount exceeding payment amount', async () => {
    const pmtAmount = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        paymentNumber: `PMT-${suffix}-REC-AMT`,
        channel: FinPaymentChannel.CASH,
        amount: 10000.00,
        currency: 'NGN',
        studentId: studentA1.id,
        depositedAccountId: acctCash.id,
        payerName: 'Mrs. Ceiling',
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        allocatedAmount: 10000.00,
        receivedById: 'cashier-1',
      },
    });

    await assert.rejects(
      async () => {
        await prisma.finPaymentReceipt.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            paymentId: pmtAmount.id,
            receiptNumber: `REC-${suffix}-EXCESS-01`,
            totalAmount: 15000.00, // Exceeds 10,000!
            currency: 'NGN',
            payerName: 'Mrs. Ceiling',
            issuedById: 'bursar-1',
          },
        });
      },
      /RECEIPT_AMOUNT_EXCEEDS_PAYMENT/i,
      'Expected trigger to reject receipt amount exceeding payment amount'
    );
  });
});

