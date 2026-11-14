/**
 * SchoolOS v2 — Finance Stage 2 Phase 2D.6
 * Demonstration & Audit Script: External Refund Scenarios A & B and 5-Term Conservation
 *
 * Target Database: schoolos_v2_test
 */

const { PrismaClient, FinPaymentChannel, FinInvoiceStatus, FinCreditNoteStatus } = require('../packages/database');

const prisma = new PrismaClient({
  datasources: { db: { url: 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test' } },
});

async function runAudit() {
  console.log('=============================================================================');
  console.log('  SCHOOLOS v2 — FINANCE STAGE 2 PHASE 2D.6 REFUND & CONSERVATION AUDIT');
  console.log('=============================================================================\n');

  // 1. Safety Check
  const [dbName] = await prisma.$queryRaw`SELECT current_database() as name;`;
  console.log(`[SAFETY CHECK] Live Target Database: ${dbName.name}`);

  const devPrisma = new PrismaClient({
    datasources: { db: { url: 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev' } },
  });
  const [devTableCount] = await devPrisma.$queryRaw`
    SELECT count(*)::int as count FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
  `;
  await devPrisma.$disconnect();
  console.log(`[SAFETY CHECK] Baseline Database (schoolos_v2_dev): ${devTableCount.count} tables (FROZEN)\n`);

  // 2. Scenario A Audit Evidence (External Refund WITH Credit Note)
  console.log('--- SCENARIO A: EXTERNAL REFUND WITH APPROVED CREDIT NOTE ---');
  const invoicesA = await prisma.finInvoice.findMany({
    where: { invoiceNumber: { startsWith: 'INV-SCEN-A-' } },
    orderBy: { createdAt: 'desc' },
    take: 1,
    include: {
      creditNotes: true,
      allocations: { include: { payment: true } },
    },
  });

  if (invoicesA.length > 0) {
    const invA = invoicesA[0];
    console.log(`Invoice Number: ${invA.invoiceNumber}`);
    console.log(`Invoice Status: ${invA.status}`);
    console.log(`Subtotal Amount: ₦${Number(invA.subtotalAmount).toFixed(2)}`);
    console.log(`Total Amount (net of credit note): ₦${Number(invA.totalAmount).toFixed(2)}`);
    console.log(`Paid Amount: ₦${Number(invA.paidAmount).toFixed(2)}`);
    console.log(`Balance Remaining: ₦${Number(invA.balanceRemaining).toFixed(2)}`);

    if (invA.creditNotes.length > 0) {
      const cn = invA.creditNotes[0];
      console.log(`Credit Note Number: ${cn.creditNoteNumber}`);
      console.log(`Credit Note Status: ${cn.status}`);
      console.log(`Credit Note Amount: ₦${Number(cn.amount).toFixed(2)}`);
      console.log(`Credit Note Reason: "${cn.reason}"`);
    }

    const rfdA = await prisma.finRefund.findFirst({
      where: { invoiceId: invA.id },
      orderBy: { createdAt: 'desc' },
    });
    if (rfdA) {
      console.log(`Refund Number: ${rfdA.refundNumber}`);
      console.log(`Refund Status: ${rfdA.status}`);
      console.log(`Refund Amount: ₦${Number(rfdA.amount).toFixed(2)}`);
      console.log(`Refund Disbursement Channel: ${rfdA.disbursementChannel}`);
    }
  } else {
    console.log('No Scenario A records found yet.');
  }

  // 3. Scenario B Audit Evidence (External Refund WITHOUT Credit Note)
  console.log('\n--- SCENARIO B: EXTERNAL REFUND WITHOUT CREDIT NOTE ---');
  const invoicesB = await prisma.finInvoice.findMany({
    where: { invoiceNumber: { startsWith: 'INV-SCEN-B-' } },
    orderBy: { createdAt: 'desc' },
    take: 1,
    include: {
      creditNotes: true,
      allocations: { include: { payment: true } },
    },
  });

  if (invoicesB.length > 0) {
    const invB = invoicesB[0];
    console.log(`Invoice Number: ${invB.invoiceNumber}`);
    console.log(`Invoice Status: ${invB.status}`);
    console.log(`Subtotal Amount: ₦${Number(invB.subtotalAmount).toFixed(2)}`);
    console.log(`Total Amount: ₦${Number(invB.totalAmount).toFixed(2)}`);
    console.log(`Paid Amount: ₦${Number(invB.paidAmount).toFixed(2)}`);
    console.log(`Balance Remaining (Re-opened): ₦${Number(invB.balanceRemaining).toFixed(2)}`);
    console.log(`Associated Credit Notes Count: ${invB.creditNotes.length} (Expected: 0)`);

    const rfdB = await prisma.finRefund.findFirst({
      where: { invoiceId: invB.id },
      orderBy: { createdAt: 'desc' },
    });
    if (rfdB) {
      console.log(`Refund Number: ${rfdB.refundNumber}`);
      console.log(`Refund Status: ${rfdB.status}`);
      console.log(`Refund Amount: ₦${Number(rfdB.amount).toFixed(2)}`);
      console.log(`Refund Disbursement Channel: ${rfdB.disbursementChannel}`);
    }
  } else {
    console.log('No Scenario B records found yet.');
  }

  // 4. Five-Term Payment Conservation Audit across ALL payments
  console.log('\n--- FIVE-TERM PAYMENT CONSERVATION AUDIT ---');
  const payments = await prisma.finPayment.findMany({
    orderBy: { createdAt: 'desc' },
    take: 10,
  });

  console.log('Sample of Recent Payments Audited for Conservation:');
  console.log('Payment Number       | Amount    | Allocated | Unallocated | Refunded | WalletFunded | Conservation Check');
  console.log('---------------------+-----------+-----------+-------------+----------+--------------+-------------------');
  for (const p of payments) {
    const amt = Number(p.amount);
    const alloc = Number(p.allocatedAmount);
    const unalloc = Number(p.unallocatedAmount);
    const ref = Number(p.refundedAmount);
    const wf = Number(p.walletFundedAmount);
    const sum = Number((alloc + unalloc + ref + wf).toFixed(2));
    const isCompliant = Math.abs(amt - sum) < 0.01;
    console.log(
      `${p.paymentNumber.padEnd(20)} | ₦${amt.toFixed(2).padStart(8)} | ₦${alloc.toFixed(2).padStart(8)} | ₦${unalloc.toFixed(2).padStart(10)} | ₦${ref.toFixed(2).padStart(7)} | ₦${wf.toFixed(2).padStart(11)} | ${isCompliant ? 'PASS (100%)' : 'FAIL'}`
    );
  }

  // Overall database check constraint query
  const violations = await prisma.$queryRaw`
    SELECT count(*)::int as count
    FROM "fin_payments"
    WHERE ("allocatedAmount" + "unallocatedAmount" + "refundedAmount" + "walletFundedAmount") != amount;
  `;
  console.log(`\nTotal Payment Conservation Violations in Database: ${violations[0].count} (Expected: 0)\n`);

  await prisma.$disconnect();
}

runAudit().catch((err) => {
  console.error('Audit script failed:', err);
  process.exit(1);
});
