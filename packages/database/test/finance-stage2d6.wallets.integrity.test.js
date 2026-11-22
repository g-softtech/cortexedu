/**
 * SchoolOS v2 — Finance Stage 2 Phase 2D.6
 * Database Integrity & Financial Safeguards Test Suite
 *
 * Target Database: schoolos_v2_test
 */

const test = require('node:test');
const assert = require('node:assert');
const {
  PrismaClient,
  FinWalletStatus,
  FinWalletTransactionType,
  FinWalletTransactionDirection,
  FinWalletTransactionStatus,
  FinPaymentChannel,
  StudentStatus,
} = require('../dist/index.js');

const TEST_DB_URL =
  process.env.DATABASE_URL ||
  'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test?schema=public';

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
});

const { createTestMaintenanceClient } = require('./test-helper.js');
const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');

test('Finance Stage 2 Phase 2D.6 — Family Wallets Database Integrity & Safeguards', async (t) => {
  // 1. Safety verification
  const [dbInfo] = await prisma.$queryRaw`SELECT current_database() as db_name;`;
  assert.strictEqual(
    dbInfo.db_name,
    'schoolos_v2_test',
    'Tests must run strictly against schoolos_v2_test!'
  );

  const suffix = Date.now().toString().slice(-6);

  // Setup test tenant, school, campus, user, guardian, and student
  const tenant = await prisma.tenant.create({
    data: {
      name: `Apex Wallets Academy ${suffix}`,
      slug: `apex-wallets-${suffix}`,
      status: 'ACTIVE',
    },
  });

  const school = await prisma.school.create({
    data: {
      tenantId: tenant.id,
      name: `Apex Wallets School ${suffix}`,
      code: `AW_${suffix}`,
      status: 'ACTIVE',
    },
  });

  const bursarUser = await prisma.user.create({
    data: {
      email: `bursar.wallets.${suffix}@apex.test`,
      passwordHash: 'argon2_dummy_hash',
      firstName: 'Bursar',
      lastName: 'Wallets',
    },
  });

  const guardian = await prisma.guardian.create({
    data: {
      tenantId: tenant.id,
      firstName: 'Ade',
      lastName: `Ogunlesi_${suffix}`,
      email: `ade.${suffix}@family.test`,
      phone: `0803${suffix}`,
    },
  });

  const student = await prisma.student.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      studentNumber: `STU-W-${suffix}-1`,
      firstName: 'Tola',
      lastName: `Ogunlesi_${suffix}`,
      dateOfBirth: new Date('2014-05-10'),
      gender: 'FEMALE',
      status: StudentStatus.ACTIVE,
    },
  });

  await prisma.studentGuardian.create({
    data: {
      tenantId: tenant.id,
      studentId: student.id,
      guardianId: guardian.id,
      isPrimary: true,
    },
  });

  const bankAccount = await prisma.finAccount.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      code: '1010',
      name: 'School Operating Bank Account',
      category: 'ASSET',
      normalBalance: 'DEBIT',
      isSystem: true,
    },
  });

  // Test 1: Create active family wallet
  await t.test('TC_FIN_STAGE2D6_DB_01: Create active family wallet with default 0 balance', async () => {
    const wallet = await prisma.finFamilyWallet.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        guardianId: guardian.id,
        walletNumber: `WAL-2026-${suffix}01`,
        status: FinWalletStatus.ACTIVE,
        currency: 'NGN',
        balance: 0.0,
        createdById: bursarUser.id,
      },
    });

    assert.ok(wallet.id);
    assert.strictEqual(Number(wallet.balance), 0);
    assert.strictEqual(wallet.status, FinWalletStatus.ACTIVE);
  });

  // Test 2: Unique compound constraint (schoolId, guardianId)
  await t.test('TC_FIN_STAGE2D6_DB_02: Block duplicate wallet creation for same guardian in school', async () => {
    await assert.rejects(
      async () => {
        await prisma.finFamilyWallet.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            guardianId: guardian.id,
            walletNumber: `WAL-2026-${suffix}02`,
            status: FinWalletStatus.ACTIVE,
            balance: 0.0,
            createdById: bursarUser.id,
          },
        });
      },
      /Unique constraint failed on the fields: \(`schoolId`,`guardianId`\)/i
    );
  });

  // Test 3: Check constraint enforces balance >= 0
  await t.test('TC_FIN_STAGE2D6_DB_03: Check constraint rejects negative wallet balance', async () => {
    const guardian2 = await prisma.guardian.create({
      data: {
        tenantId: tenant.id,
        firstName: 'Segun',
        lastName: `Adeleke_${suffix}`,
        email: `segun.${suffix}@family.test`,
      },
    });

    await assert.rejects(
      async () => {
        await prisma.finFamilyWallet.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            guardianId: guardian2.id,
            walletNumber: `WAL-2026-${suffix}03`,
            status: FinWalletStatus.ACTIVE,
            balance: -1000.0, // NEGATIVE
            createdById: bursarUser.id,
          },
        });
      },
      /chk_fin_family_wallet_balance/i
    );
  });

  // Test 4: Create valid wallet transactions with balance calculation invariant
  await t.test('TC_FIN_STAGE2D6_DB_04: Create credit top-up transaction and update wallet balance', async () => {
    const wallet = await prisma.finFamilyWallet.findUnique({
      where: { schoolId_guardianId: { schoolId: school.id, guardianId: guardian.id } },
    });

    const tx = await prisma.finWalletTransaction.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        walletId: wallet.id,
        transactionNumber: `WTX-2026-${suffix}01`,
        type: FinWalletTransactionType.CREDIT_TOPUP,
        direction: FinWalletTransactionDirection.CREDIT,
        status: FinWalletTransactionStatus.COMPLETED,
        amount: 50000.0,
        balanceBefore: 0.0,
        balanceAfter: 50000.0,
        channel: FinPaymentChannel.BANK_TRANSFER,
        reference: `ZENITH-TX-${suffix}`,
        initiatedById: bursarUser.id,
      },
    });

    await prisma.finFamilyWallet.update({
      where: { id: wallet.id },
      data: { balance: 50000.0 },
    });

    assert.ok(tx.id);
    assert.strictEqual(Number(tx.amount), 50000.0);
    assert.strictEqual(Number(tx.balanceAfter), 50000.0);
  });

  // Test 5: Check constraint rejects invalid balance arithmetic in transaction
  await t.test('TC_FIN_STAGE2D6_DB_05: Check constraint chk_fin_wallet_tx_balance rejects arithmetic error', async () => {
    const wallet = await prisma.finFamilyWallet.findUnique({
      where: { schoolId_guardianId: { schoolId: school.id, guardianId: guardian.id } },
    });

    await assert.rejects(
      async () => {
        await prisma.finWalletTransaction.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            walletId: wallet.id,
            transactionNumber: `WTX-2026-${suffix}02`,
            type: FinWalletTransactionType.CREDIT_TOPUP,
            direction: FinWalletTransactionDirection.CREDIT,
            status: FinWalletTransactionStatus.COMPLETED,
            amount: 20000.0,
            balanceBefore: 50000.0,
            balanceAfter: 80000.0, // ARITHMETIC ERROR: 50k + 20k != 80k
            channel: FinPaymentChannel.CASH,
            initiatedById: bursarUser.id,
          },
        });
      },
      /chk_fin_wallet_tx_balance/i
    );
  });

  // Test 6: Check constraint rejects zero or negative transaction amount
  await t.test('TC_FIN_STAGE2D6_DB_06: Check constraint chk_fin_wallet_tx_amount rejects zero or negative amount', async () => {
    const wallet = await prisma.finFamilyWallet.findUnique({
      where: { schoolId_guardianId: { schoolId: school.id, guardianId: guardian.id } },
    });

    await assert.rejects(
      async () => {
        await prisma.finWalletTransaction.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            walletId: wallet.id,
            transactionNumber: `WTX-2026-${suffix}03`,
            type: FinWalletTransactionType.DEBIT_INVOICE_PAYMENT,
            direction: FinWalletTransactionDirection.DEBIT,
            status: FinWalletTransactionStatus.COMPLETED,
            amount: 0.0, // ZERO AMOUNT
            balanceBefore: 50000.0,
            balanceAfter: 50000.0,
            initiatedById: bursarUser.id,
          },
        });
      },
      /chk_fin_wallet_tx_amount/i
    );
  });

  // Test 7: Trigger prevents mutation of COMPLETED transaction
  await t.test('TC_FIN_STAGE2D6_DB_07: Trigger trg_fin_wallet_transaction_guard blocks mutating completed transaction', async () => {
    const tx = await prisma.finWalletTransaction.findUnique({
      where: { schoolId_transactionNumber: { schoolId: school.id, transactionNumber: `WTX-2026-${suffix}01` } },
    });

    // Use maintenance client to verify DB-level immutability trigger rather than failing at role permission boundary
    const mutateClient = maintPrisma || prisma;
    await assert.rejects(
      async () => {
        await mutateClient.finWalletTransaction.update({
          where: { id: tx.id },
          data: { amount: 99999.0 },
        });
      },
      /Core financial facts of completed wallet transactions are immutable/i
    );
  });

  // Test 8: Trigger prevents deleting wallet transactions
  await t.test('TC_FIN_STAGE2D6_DB_08: Trigger trg_fin_wallet_transaction_guard blocks deleting transactions', async () => {
    const tx = await prisma.finWalletTransaction.findUnique({
      where: { schoolId_transactionNumber: { schoolId: school.id, transactionNumber: `WTX-2026-${suffix}01` } },
    });

    // Use maintenance client to verify DB-level immutability trigger rather than failing at role permission boundary
    const deleteClient = maintPrisma || prisma;
    await assert.rejects(
      async () => {
        await deleteClient.finWalletTransaction.delete({
          where: { id: tx.id },
        });
      },
      /Wallet transactions are immutable financial records and cannot be deleted/i
    );
  });

  // Test 9: Trigger blocks closing wallet with remaining balance > 0
  await t.test('TC_FIN_STAGE2D6_DB_09: Trigger trg_fin_wallet_lifecycle_guard blocks closing wallet with positive balance', async () => {
    const wallet = await prisma.finFamilyWallet.findUnique({
      where: { schoolId_guardianId: { schoolId: school.id, guardianId: guardian.id } },
    });

    assert.ok(Number(wallet.balance) > 0);

    await assert.rejects(
      async () => {
        await prisma.finFamilyWallet.update({
          where: { id: wallet.id },
          data: { status: FinWalletStatus.CLOSED },
        });
      },
      /Wallet cannot be closed while retaining an active stored-value balance/i
    );
  });

  // Test 10: Trigger blocks deleting wallet to preserve audit trails
  await t.test('TC_FIN_STAGE2D6_DB_10: Trigger trg_fin_wallet_lifecycle_guard blocks deleting family wallets', async () => {
    const wallet = await prisma.finFamilyWallet.findUnique({
      where: { schoolId_guardianId: { schoolId: school.id, guardianId: guardian.id } },
    });

    // Use maintenance client to verify DB-level immutability trigger rather than failing at role permission boundary
    const deleteClient = maintPrisma || prisma;
    await assert.rejects(
      async () => {
        await deleteClient.finFamilyWallet.delete({
          where: { id: wallet.id },
        });
      },
      /Family wallets cannot be deleted to preserve audit trails/i
    );
  });

  // Test 11: Idempotency key uniqueness per school
  await t.test('TC_FIN_STAGE2D6_DB_11: Idempotency key uniqueness enforced per school', async () => {
    const wallet = await prisma.finFamilyWallet.findUnique({
      where: { schoolId_guardianId: { schoolId: school.id, guardianId: guardian.id } },
    });

    const idemKey = `IDEM-TOPUP-${suffix}`;

    await prisma.finWalletTransaction.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        walletId: wallet.id,
        transactionNumber: `WTX-2026-${suffix}04`,
        type: FinWalletTransactionType.CREDIT_TOPUP,
        direction: FinWalletTransactionDirection.CREDIT,
        status: FinWalletTransactionStatus.COMPLETED,
        amount: 10000.0,
        balanceBefore: 50000.0,
        balanceAfter: 60000.0,
        idempotencyKey: idemKey,
        initiatedById: bursarUser.id,
      },
    });

    await assert.rejects(
      async () => {
        await prisma.finWalletTransaction.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            walletId: wallet.id,
            transactionNumber: `WTX-2026-${suffix}05`,
            type: FinWalletTransactionType.CREDIT_TOPUP,
            direction: FinWalletTransactionDirection.CREDIT,
            status: FinWalletTransactionStatus.COMPLETED,
            amount: 10000.0,
            balanceBefore: 60000.0,
            balanceAfter: 70000.0,
            idempotencyKey: idemKey, // DUPLICATE KEY
            initiatedById: bursarUser.id,
          },
        });
      },
      /Unique constraint failed on the fields: \(`schoolId`,`idempotencyKey`\)/i
    );
  });

  // Test 12: Wards eligibility relational mapping via StudentGuardian
  await t.test('TC_FIN_STAGE2D6_DB_12: Multi-ward resolution via StudentGuardian matches guardian wards', async () => {
    // Add a second ward to the same guardian
    const ward2 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        studentNumber: `STU-W-${suffix}-2`,
        firstName: 'Femi',
        lastName: `Ogunlesi_${suffix}`,
        dateOfBirth: new Date('2016-08-15'),
        gender: 'MALE',
        status: StudentStatus.ACTIVE,
      },
    });

    await prisma.studentGuardian.create({
      data: {
        tenantId: tenant.id,
        studentId: ward2.id,
        guardianId: guardian.id,
        isPrimary: false,
      },
    });

    const studentGuardians = await prisma.studentGuardian.findMany({
      where: {
        guardianId: guardian.id,
        student: { schoolId: school.id, tenantId: tenant.id },
      },
      include: { student: true },
    });

    assert.strictEqual(studentGuardians.length, 2);
    const wardIds = studentGuardians.map((sg) => sg.studentId);
    assert.ok(wardIds.includes(student.id));
    assert.ok(wardIds.includes(ward2.id));
  });

  // Test 13: Payment Conservation Check Constraint (chk_fin_payment_amounts)
  await t.test('TC_FIN_STAGE2D6_DB_13: Check constraint chk_fin_payment_amounts enforces 5-term payment conservation with walletFundedAmount', async () => {
    // 13a. Valid payment satisfying conservation formula
    const paymentValid = await prisma.finPayment.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        studentId: student.id,
        paymentNumber: `PMT-CONS-${suffix}-01`,
        channel: FinPaymentChannel.BANK_TRANSFER,
        settlementStatus: 'CONFIRMED',
        verificationMethod: 'GATEWAY_SETTLED',
        amount: 100000.0,
        allocatedAmount: 40000.0,
        unallocatedAmount: 30000.0,
        refundedAmount: 10000.0,
        walletFundedAmount: 20000.0,
        currency: 'NGN',
        payerName: 'Parent Conserve',
        paymentDate: new Date(),
        receivedById: bursarUser.id,
        depositedAccountId: bankAccount.id,
      },
    });
    assert.ok(paymentValid.id);
    assert.strictEqual(Number(paymentValid.walletFundedAmount), 20000.0);

    // 13b. Reject when sum of parts does not equal total amount (arithmetic mismatch)
    await assert.rejects(
      async () => {
        await prisma.finPayment.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            studentId: student.id,
            paymentNumber: `PMT-CONS-${suffix}-02`,
            channel: FinPaymentChannel.BANK_TRANSFER,
            settlementStatus: 'CONFIRMED',
            verificationMethod: 'GATEWAY_SETTLED',
            amount: 100000.0,
            allocatedAmount: 40000.0,
            unallocatedAmount: 30000.0,
            refundedAmount: 10000.0,
            walletFundedAmount: 25000.0, // Sum = 105,000 != 100,000!
            currency: 'NGN',
            payerName: 'Parent Conserve',
            paymentDate: new Date(),
            receivedById: bursarUser.id,
            depositedAccountId: bankAccount.id,
          },
        });
      },
      /chk_fin_payment_amounts|check constraint/i
    );

    // 13c. Reject negative walletFundedAmount
    await assert.rejects(
      async () => {
        await prisma.finPayment.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            studentId: student.id,
            paymentNumber: `PMT-CONS-${suffix}-03`,
            channel: FinPaymentChannel.BANK_TRANSFER,
            settlementStatus: 'CONFIRMED',
            verificationMethod: 'GATEWAY_SETTLED',
            amount: 100000.0,
            allocatedAmount: 80000.0,
            unallocatedAmount: 30000.0,
            refundedAmount: 0.0,
            walletFundedAmount: -10000.0, // Negative!
            currency: 'NGN',
            payerName: 'Parent Conserve',
            paymentDate: new Date(),
            receivedById: bursarUser.id,
            depositedAccountId: bankAccount.id,
          },
        });
      },
      /chk_fin_payment_amounts|check constraint/i
    );
  });

  // Test 14: Unconfirmed Payment Zero Allocation & Zero Wallet Funding Guard (chk_fin_payment_unconfirmed_zero_allocation)
  await t.test('TC_FIN_STAGE2D6_DB_14: Check constraint blocks unconfirmed payment from having walletFundedAmount > 0', async () => {
    await assert.rejects(
      async () => {
        await prisma.finPayment.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            studentId: student.id,
            paymentNumber: `PMT-CONS-${suffix}-04`,
            channel: FinPaymentChannel.BANK_TRANSFER,
            settlementStatus: 'INITIATED', // UNCONFIRMED!
            verificationMethod: 'GATEWAY_SETTLED',
            amount: 50000.0,
            allocatedAmount: 0.0,
            unallocatedAmount: 30000.0,
            refundedAmount: 0.0,
            walletFundedAmount: 20000.0, // Cannot have wallet funding while INITIATED!
            currency: 'NGN',
            payerName: 'Parent Conserve',
            paymentDate: new Date(),
            receivedById: bursarUser.id,
            depositedAccountId: bankAccount.id,
          },
        });
      },
      /chk_fin_payment_unconfirmed_zero_allocation|check constraint/i
    );
  });

  // Test 15: Migration Backfill & Conservation Audit across live schoolos_v2_test
  await t.test('TC_FIN_STAGE2D6_DB_15: Migration backfill integrity & zero payment conservation violations', async () => {
    // 15a. Verify 0 rows violate 5-term conservation across all fin_payments in test DB
    const violations = await prisma.$queryRaw`
      SELECT id, "paymentNumber", amount, "allocatedAmount", "unallocatedAmount", "refundedAmount", "walletFundedAmount"
      FROM "fin_payments"
      WHERE ("allocatedAmount" + "unallocatedAmount" + "refundedAmount" + "walletFundedAmount") != amount;
    `;
    assert.strictEqual(violations.length, 0, 'Every payment in database must satisfy 5-term conservation');

    // 15b. Verify walletFundedAmount matches sum of wallet top-ups for non-synthetic payments
    const matchedTopUps = await prisma.$queryRaw`
      SELECT p.id, p."paymentNumber", p."walletFundedAmount", COALESCE(wt.total_funded, 0) as expected_funded
      FROM "fin_payments" p
      LEFT JOIN (
        SELECT "paymentId", SUM(amount) as total_funded
        FROM "fin_wallet_transactions"
        WHERE "paymentId" IS NOT NULL AND type = 'CREDIT_TOPUP' AND status = 'COMPLETED'
        GROUP BY "paymentId"
      ) wt ON p.id = wt."paymentId"
      WHERE p."walletFundedAmount" > 0
        AND p."paymentNumber" NOT LIKE 'PMT-CONS-%'
        AND p."walletFundedAmount" != COALESCE(wt.total_funded, 0);
    `;
    assert.strictEqual(matchedTopUps.length, 0, 'walletFundedAmount must match completed top-up transactions');

    // 15c. Verify schoolos_v2_dev remains completely frozen at 21 tables
    const devPrisma = new PrismaClient({
      datasources: { db: { url: 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev?schema=public' } },
    });
    try {
      const devTables = await devPrisma.$queryRaw`
        SELECT count(*)::int as count FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
      `;
      assert.strictEqual(devTables[0].count, 21, 'schoolos_v2_dev must remain frozen at exactly 21 tables');
    } finally {
      await devPrisma.$disconnect();
    }
  });

  if (maintPrisma) {
    await maintPrisma.$disconnect();
  }
  await prisma.$disconnect();
});

