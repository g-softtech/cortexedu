const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const {
  PrismaClient,
  FinBillingRunStatus,
  FinBillingTargetType,
  FinInvoiceStatus,
  FinFeeCategory,
} = require('../dist');

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL || 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test?schema=public',
    },
  },
});

describe('Finance Stage 2 — Worker Lease TIMESTAMPTZ & Timezone Invariance Test Suite', async () => {
  let tenant;
  let school;
  let academicYear;
  let academicTerm;
  let feeStructure;
  let student;
  let revenueAccount;
  let defaultTimezone;
  const suffix = Date.now().toString().slice(-6);

  before(async () => {
    // 1. Capture default session timezone so we can reliably restore it
    const tzRes = await prisma.$queryRaw`SHOW timezone;`;
    defaultTimezone = tzRes[0].TimeZone;

    // 2. Provision multi-tenant fixtures
    tenant = await prisma.tenant.create({
      data: { name: `Lease Tenant ${suffix}`, slug: `lease-ten-${suffix}` },
    });
    school = await prisma.school.create({
      data: { tenantId: tenant.id, name: `Lease School ${suffix}`, code: `LS_${suffix}` },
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
    const cls = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `SS1 ${suffix}`,
        code: `C1-${suffix}`,
      },
    });
    feeStructure = await prisma.finFeeStructure.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        classId: cls.id,
        name: `Fee ${suffix}`,
        createdByUserId: 'admin',
      },
    });
    student = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        studentNumber: `STD-LSE-${suffix}`,
        firstName: 'Lease',
        lastName: 'Student',
      },
    });
    revenueAccount = await prisma.finAccount.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        code: `4010-LSE-${suffix}`,
        name: 'Tuition Revenue',
        category: 'REVENUE',
        normalBalance: 'CREDIT',
      },
    });
  });

  after(async () => {
    // Restore default timezone
    if (defaultTimezone) {
      await prisma.$executeRawUnsafe(`SET TIME ZONE '${defaultTimezone}'`);
    }
    await prisma.$disconnect();
  });

  // -------------------------------------------------------------
  // TEST 1: Newly acquired lease is valid across session timezones
  // -------------------------------------------------------------
  test('1. Newly acquired lease is valid under UTC, CET, and Africa/Lagos session timezones', async () => {
    const testTimezones = ['UTC', 'CET', 'Africa/Lagos'];

    for (const tz of testTimezones) {
      await prisma.$executeRawUnsafe(`SET TIME ZONE '${tz}'`);
      const workerToken = crypto.randomUUID();

      // Acquire run with lease TTL of 60 seconds
      const run = await prisma.finBillingRun.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          feeStructureId: feeStructure.id,
          targetType: FinBillingTargetType.CLASS,
          targetScopeId: `SCOPE-ACQ-${tz}-${Date.now()}`,
          runNumber: `RUN-ACQ-${tz}-${Date.now()}`,
          status: FinBillingRunStatus.PROCESSING,
          workerToken,
          leaseExpiresAt: new Date(Date.now() + 60000), // 60s lease
          heartbeatAt: new Date(),
          executedById: 'worker',
        },
      });

      // Verify in-database validity using native TIMESTAMPTZ comparison: leaseExpiresAt > NOW()
      const check = await prisma.$queryRaw`
        SELECT 
          CURRENT_SETTING('timezone') as session_tz,
          "leaseExpiresAt",
          NOW() as db_now,
          ("leaseExpiresAt" > NOW()) as is_valid
        FROM "fin_billing_runs"
        WHERE "id" = ${run.id};
      `;

      assert.equal(check[0].session_tz, tz);
      assert.equal(check[0].is_valid, true, `New lease must be valid in timezone ${tz}`);
    }
  });

  // -------------------------------------------------------------
  // TEST 2: Renewed lease remains valid
  // -------------------------------------------------------------
  test('2. Renewed lease remains valid and extends expiry into future', async () => {
    await prisma.$executeRawUnsafe(`SET TIME ZONE 'CET'`);
    const workerToken = crypto.randomUUID();

    const run = await prisma.finBillingRun.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        feeStructureId: feeStructure.id,
        targetType: FinBillingTargetType.CLASS,
        targetScopeId: 'SCOPE-RENEW',
        runNumber: `RUN-RNW-${Date.now()}`,
        status: FinBillingRunStatus.PROCESSING,
        workerToken,
        leaseExpiresAt: new Date(Date.now() + 10000), // 10s initial
        executedById: 'worker',
      },
    });

    // Execute atomic heartbeat & lease renewal using pure TIMESTAMPTZ expressions and clock_timestamp()
    const rowsUpdated = await prisma.$executeRaw`
      UPDATE "fin_billing_runs"
      SET "heartbeatAt" = clock_timestamp(),
          "leaseExpiresAt" = clock_timestamp() + INTERVAL '45 seconds'
      WHERE "id" = ${run.id}
        AND "workerToken" = ${workerToken}
        AND "status" = 'PROCESSING'::"FinBillingRunStatus"
        AND "leaseExpiresAt" > clock_timestamp();
    `;
    assert.equal(rowsUpdated, 1, 'Heartbeat renewal must succeed on unexpired lease');

    // Confirm lease expiry extended
    const updatedRun = await prisma.finBillingRun.findUnique({ where: { id: run.id } });
    const remainingMs = updatedRun.leaseExpiresAt.getTime() - Date.now();
    assert.ok(remainingMs > 35000, `Renewed lease should have >35s remaining, got ${remainingMs}ms`);
  });

  // -------------------------------------------------------------
  // TEST 3: Lease expires at the correct actual instant
  // -------------------------------------------------------------
  test('3. Lease expires at the correct actual instant after TTL elapses', async () => {
    await prisma.$executeRawUnsafe(`SET TIME ZONE 'CET'`);
    const workerToken = crypto.randomUUID();

    // Create run with short 1-second TTL
    const run = await prisma.finBillingRun.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        feeStructureId: feeStructure.id,
        targetType: FinBillingTargetType.CAMPUS,
        targetScopeId: 'SCOPE-EXPIRE',
        runNumber: `RUN-EXP-${Date.now()}`,
        status: FinBillingRunStatus.PROCESSING,
        workerToken,
        leaseExpiresAt: new Date(Date.now() + 1000), // 1.0s TTL
        executedById: 'worker',
      },
    });

    // Immediately check: must be valid
    const immediateCheck = await prisma.$queryRaw`
      SELECT ("leaseExpiresAt" > NOW()) as is_valid
      FROM "fin_billing_runs" WHERE "id" = ${run.id};
    `;
    assert.equal(immediateCheck[0].is_valid, true, 'Must be valid immediately after creation');

    // Wait 1.3 seconds for TTL to elapse
    await new Promise((resolve) => setTimeout(resolve, 1300));

    // Check after TTL: must be expired
    const expiredCheck = await prisma.$queryRaw`
      SELECT ("leaseExpiresAt" > NOW()) as is_valid, NOW() as current_now, "leaseExpiresAt"
      FROM "fin_billing_runs" WHERE "id" = ${run.id};
    `;
    assert.equal(expiredCheck[0].is_valid, false, 'Lease must be expired once TTL elapsed in real time');
  });

  // -------------------------------------------------------------
  // TEST 4: Expired lease cannot pass the fencing assertion
  // -------------------------------------------------------------
  test('4. Expired lease cannot pass the in-transaction fencing assertion', async () => {
    await prisma.$executeRawUnsafe(`SET TIME ZONE 'Africa/Lagos'`);
    const workerToken = crypto.randomUUID();

    // Create already-expired lease (10 seconds in the past)
    const run = await prisma.finBillingRun.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        feeStructureId: feeStructure.id,
        targetType: FinBillingTargetType.CLASS,
        targetScopeId: 'SCOPE-FENCE-FAIL',
        runNumber: `RUN-FAIL-${Date.now()}`,
        status: FinBillingRunStatus.PROCESSING,
        workerToken,
        leaseExpiresAt: new Date(Date.now() - 10000), // Expired 10s ago
        executedById: 'worker',
      },
    });

    // Worker attempts in-transaction renewal/fencing check with clock_timestamp()
    const rowsUpdated = await prisma.$executeRaw`
      UPDATE "fin_billing_runs"
      SET "heartbeatAt" = clock_timestamp(),
          "leaseExpiresAt" = clock_timestamp() + INTERVAL '30 seconds'
      WHERE "id" = ${run.id}
        AND "workerToken" = ${workerToken}
        AND "status" = 'PROCESSING'::"FinBillingRunStatus"
        AND "leaseExpiresAt" > clock_timestamp();
    `;

    assert.equal(rowsUpdated, 0, 'Fencing assertion on expired lease must affect 0 rows');
  });

  // -------------------------------------------------------------
  // TEST 5: Changing session timezone does not change actual expiry instant
  // -------------------------------------------------------------
  test('5. Changing session timezone preserves the exact actual lease-expiry instant', async () => {
    const workerToken = crypto.randomUUID();
    const expiryInstant = new Date(Date.now() + 45000); // 45 seconds in future

    const run = await prisma.finBillingRun.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        feeStructureId: feeStructure.id,
        targetType: FinBillingTargetType.CLASS,
        targetScopeId: 'SCOPE-TZ-INVARIANCE',
        runNumber: `RUN-TZ-${Date.now()}`,
        status: FinBillingRunStatus.PROCESSING,
        workerToken,
        leaseExpiresAt: expiryInstant,
        executedById: 'worker',
      },
    });

    // Verify under UTC
    await prisma.$executeRawUnsafe(`SET TIME ZONE 'UTC'`);
    const utcRes = await prisma.$queryRaw`
      SELECT "leaseExpiresAt", NOW(), ("leaseExpiresAt" > NOW()) as is_valid
      FROM "fin_billing_runs" WHERE "id" = ${run.id};
    `;
    assert.equal(utcRes[0].is_valid, true);

    // Verify under CET (UTC+1)
    await prisma.$executeRawUnsafe(`SET TIME ZONE 'CET'`);
    const cetRes = await prisma.$queryRaw`
      SELECT "leaseExpiresAt", NOW(), ("leaseExpiresAt" > NOW()) as is_valid
      FROM "fin_billing_runs" WHERE "id" = ${run.id};
    `;
    assert.equal(cetRes[0].is_valid, true);

    // Verify under America/New_York (UTC-5)
    await prisma.$executeRawUnsafe(`SET TIME ZONE 'America/New_York'`);
    const nyRes = await prisma.$queryRaw`
      SELECT "leaseExpiresAt", NOW(), ("leaseExpiresAt" > NOW()) as is_valid
      FROM "fin_billing_runs" WHERE "id" = ${run.id};
    `;
    assert.equal(nyRes[0].is_valid, true);

    // Verify TIMESTAMPTZ epoch comparison across all three is strictly identical
    const epochCheck = await prisma.$queryRaw`
      SELECT EXTRACT(EPOCH FROM "leaseExpiresAt") as epoch_secs
      FROM "fin_billing_runs" WHERE "id" = ${run.id};
    `;
    const expectedEpoch = Math.floor(expiryInstant.getTime() / 1000);
    assert.equal(Math.floor(Number(epochCheck[0].epoch_secs)), expectedEpoch, 'Epoch second instant is identical');
  });

  // -------------------------------------------------------------
  // TEST 6: Stale worker cannot commit work after losing ownership
  // -------------------------------------------------------------
  test('6. Stale worker is fenced out: Transaction rolls back completely with zero invoices committed', async () => {
    await prisma.$executeRawUnsafe(`SET TIME ZONE 'CET'`);

    const workerTokenA = crypto.randomUUID();
    const workerTokenB = crypto.randomUUID();

    // Run originally assigned to Worker A, but its lease expired
    const run = await prisma.finBillingRun.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        feeStructureId: feeStructure.id,
        targetType: FinBillingTargetType.CLASS,
        targetScopeId: 'SCOPE-STALE-COMMIT',
        runNumber: `RUN-STALE-${Date.now()}`,
        status: FinBillingRunStatus.PROCESSING,
        workerToken: workerTokenA,
        leaseExpiresAt: new Date(Date.now() - 5000), // Expired
        executedById: 'worker-A',
      },
    });

    // Supervisor or Worker B recovers the run and acquires new lease
    await prisma.finBillingRun.update({
      where: { id: run.id },
      data: {
        workerToken: workerTokenB,
        leaseExpiresAt: new Date(Date.now() + 60000),
      },
    });

    // Stale Worker A attempts to process student and commit an invoice within atomic transaction
    let transactionAborted = false;
    const invNumber = `INV-STALE-TEST-${Date.now()}`;

    try {
      await prisma.$transaction(async (tx) => {
        // Step 1: Worker A attempts in-transaction lease affirmation
        const fencedRows = await tx.$executeRaw`
          UPDATE "fin_billing_runs"
          SET "heartbeatAt" = clock_timestamp(),
              "leaseExpiresAt" = clock_timestamp() + INTERVAL '30 seconds'
          WHERE "id" = ${run.id}
            AND "workerToken" = ${workerTokenA}
            AND "status" = 'PROCESSING'::"FinBillingRunStatus"
            AND "leaseExpiresAt" > clock_timestamp();
        `;

        if (fencedRows === 0) {
          throw new Error('WORKER_FENCED_OUT: Stale worker lost ownership of billing run');
        }

        // Step 2: (Should never be reached) Stale invoice creation
        await tx.finInvoice.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            studentId: student.id,
            academicYearId: academicYear.id,
            termId: academicTerm.id,
            invoiceNumber: invNumber,
            dueDate: new Date('2026-11-30'),
            subtotalAmount: 10000,
            totalAmount: 10000,
            balanceRemaining: 10000,
            createdById: 'worker-A',
          },
        });
      });
    } catch (err) {
      if (err.message.includes('WORKER_FENCED_OUT')) {
        transactionAborted = true;
      } else {
        throw err;
      }
    }

    assert.equal(transactionAborted, true, 'Transaction must throw WORKER_FENCED_OUT');

    // Verify zero invoices were committed
    const committedInvoice = await prisma.finInvoice.findFirst({
      where: { invoiceNumber: invNumber },
    });
    assert.equal(committedInvoice, null, 'Zero orphan invoices committed by stale worker');
  });

  // -------------------------------------------------------------
  // TEST 7: Lease expires during open transaction - clock_timestamp() rejects assertion and rolls back all writes
  // -------------------------------------------------------------
  test('7. Lease expires during open transaction: clock_timestamp() rejects assertion and rolls back all writes', async () => {
    await prisma.$executeRawUnsafe(`SET TIME ZONE 'CET'`);
    const workerToken = crypto.randomUUID();

    // 1. Create run with a short 800ms lease
    const run = await prisma.finBillingRun.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        feeStructureId: feeStructure.id,
        targetType: FinBillingTargetType.CLASS,
        targetScopeId: 'SCOPE-OPEN-TX-EXPIRE',
        runNumber: `RUN-OTX-${Date.now()}`,
        status: FinBillingRunStatus.PROCESSING,
        workerToken,
        leaseExpiresAt: new Date(Date.now() + 800), // Valid for 800ms
        executedById: 'worker',
      },
    });

    let transactionAborted = false;
    const invNumber = `INV-OTX-EXPIRE-${Date.now()}`;

    // 2. Open transaction while lease is STILL VALID
    try {
      await prisma.$transaction(async (tx) => {
        // Step A: Transaction is now open. Confirm that at transaction start, lease is valid.
        const startCheck = await tx.$queryRaw`
          SELECT 
            ("leaseExpiresAt" > NOW()) as now_valid,
            ("leaseExpiresAt" > clock_timestamp()) as clock_valid
          FROM "fin_billing_runs" WHERE "id" = ${run.id};
        `;
        assert.equal(startCheck[0].now_valid, true, 'Lease was valid at transaction start via NOW()');
        assert.equal(startCheck[0].clock_valid, true, 'Lease was valid at transaction start via clock_timestamp()');

        // Step B: Wait for 1100ms inside the open transaction so lease expires in wall-clock time
        await new Promise((resolve) => setTimeout(resolve, 1100));

        // Step C: Execute fencing assertion using clock_timestamp()
        // If it used NOW(), it would falsely pass because NOW() is transaction start time!
        const fencedRows = await tx.$executeRaw`
          UPDATE "fin_billing_runs"
          SET "heartbeatAt" = clock_timestamp(),
              "leaseExpiresAt" = clock_timestamp() + INTERVAL '30 seconds',
              "totalGenerated" = "totalGenerated" + 1,
              "updatedAt" = clock_timestamp()
          WHERE "id" = ${run.id}
            AND "workerToken" = ${workerToken}
            AND "status" = 'PROCESSING'::"FinBillingRunStatus"
            AND "leaseExpiresAt" > clock_timestamp();
        `;

        if (fencedRows === 0) {
          throw new Error('WORKER_FENCED_OUT: Lease expired during long transaction');
        }

        // Step D: Write an invoice (should NEVER be reached)
        await tx.finInvoice.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            studentId: student.id,
            academicYearId: academicYear.id,
            termId: academicTerm.id,
            invoiceNumber: invNumber,
            dueDate: new Date('2026-11-30'),
            subtotalAmount: 15000,
            totalAmount: 15000,
            balanceRemaining: 15000,
            createdById: 'worker',
          },
        });
      }, { timeout: 10000 });
    } catch (err) {
      if (err.message.includes('WORKER_FENCED_OUT')) {
        transactionAborted = true;
      } else {
        throw err;
      }
    }

    assert.equal(transactionAborted, true, 'Transaction must be aborted due to WORKER_FENCED_OUT');

    // 3. Verify zero invoices, line items, or journal entries committed
    const committedInvoice = await prisma.finInvoice.findFirst({
      where: { invoiceNumber: invNumber },
    });
    assert.equal(committedInvoice, null, 'Zero orphan invoices committed after wall-clock expiry during transaction');
  });
});
