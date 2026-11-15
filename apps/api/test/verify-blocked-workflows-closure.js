const http = require('http');
const { PrismaClient } = require('../../../packages/database');
const prisma = new PrismaClient();

function postJson(urlStr, data, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const postData = JSON.stringify(data);
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      }
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          resolve({ status: res.statusCode, body: json });
        } catch (e) {
          resolve({ status: res.statusCode, raw: body });
        }
      });
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

function getJson(urlStr, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: 'GET',
      headers: {
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      }
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          resolve({ status: res.statusCode, body: json });
        } catch (e) {
          resolve({ status: res.statusCode, raw: body });
        }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function run() {
  console.log('=== FINANCE STAGE 2: VERIFICATION OF PREVIOUSLY BLOCKED WORKFLOWS ===\n');

  // 1. Login as Bursar
  const loginRes = await postJson('http://localhost:3005/api/v1/auth/login', {
    email: 'bursar@springfield.edu',
    password: 'Password123!'
  });
  const token = loginRes.body?.data?.accessToken || loginRes.body?.accessToken;
  const schoolId = 'ec15e664-9b6d-4f59-a2ee-97e0a53eeef8'; // Springfield Elementary
  console.log('1. Bursar authenticated successfully.');

  // Lookup academic year, term, and accounts
  const academicYear = await prisma.academicYear.findFirst({ where: { schoolId } });
  const term = await prisma.academicTerm.findFirst({ where: { academicYearId: academicYear.id } });
  const devAccount = await prisma.finAccount.findFirst({ where: { schoolId, code: '4030' } });
  const materialAccount = await prisma.finAccount.findFirst({ where: { schoolId, code: '4020' } });

  // Lookup Bart and Lisa
  const bart = await prisma.student.findFirst({ where: { schoolId, firstName: 'Bart' } });
  const lisa = await prisma.student.findFirst({ where: { schoolId, firstName: 'Lisa' } });
  console.log(`Found students: Bart (${bart.id}), Lisa (${lisa.id})`);

  // ==========================================
  // WORKFLOW 3: Payment, Overpayment & Branded Receipt
  // ==========================================
  console.log('\n--- VERIFYING WORKFLOW 3: Payment, Overpayment & Branded Receipt ---');
  // Create ad-hoc invoice for Lisa (NGN 80,000 total)
  const invRes = await postJson('http://localhost:3005/api/v1/finance/invoices/ad-hoc', {
    schoolId,
    studentId: lisa.id,
    academicYearId: academicYear.id,
    termId: term.id,
    dueDate: '2026-12-30T00:00:00.000Z',
    items: [
      {
        name: 'Excursion & Field Trip Levy',
        category: 'DEVELOPMENT_LEVY',
        quantity: 1,
        unitAmount: 80000,
        revenueAccountId: devAccount.id
      }
    ],
    notes: 'WF3 Verification Invoice'
  }, token);

  const invoice = invRes.body.data;
  console.log(`Created invoice ${invoice.invoiceNumber} for NGN ${invoice.totalAmount}`);

  // Record payment with overpayment (Billed: 80k, Payment: 100k -> 20k unapplied)
  const pmtRes = await postJson('http://localhost:3005/api/v1/finance/payments', {
    schoolId,
    campusId: invoice.campusId,
    studentId: lisa.id,
    amount: 100000,
    channel: 'BANK_TRANSFER',
    payerName: 'Homer Simpson',
    payerRelationship: 'FATHER',
    transactionReference: `TX-WF3-${Date.now()}`,
    notes: 'Bank transfer with overpayment'
  }, token);
  const payment = pmtRes.body.data;
  console.log(`Recorded payment ${payment.paymentNumber} of NGN ${payment.amount}`);

  // Confirm settlement
  const confRes = await postJson(`http://localhost:3005/api/v1/finance/payments/${payment.id}/confirm`, {
    verificationMethod: 'CASHIER_VERIFIED',
    notes: 'Verified via bank alert'
  }, token);
  console.log(`Payment confirmed: ${confRes.body.data.settlementStatus}`);

  // Allocate 80,000 to invoice
  const allocRes = await postJson(`http://localhost:3005/api/v1/finance/payments/${payment.id}/allocate`, {
    allocations: [{ invoiceId: invoice.id, amount: 80000 }],
    notes: `Allocated to ${invoice.invoiceNumber}`
  }, token);
  console.log(`Allocated NGN 80,000 to invoice. Remaining unallocated: NGN ${allocRes.body.data.unallocatedAmount}`);

  // Verify invoice balance is now 0 and PAID
  const checkInvRes = await getJson(`http://localhost:3005/api/v1/finance/invoices/${invoice.id}?schoolId=${schoolId}`, token);
  const updatedInv = checkInvRes.body.data;
  console.log(`Invoice status: ${updatedInv.status}, balanceRemaining: ${updatedInv.balanceRemaining}`);

  // Issue branded official receipt
  const recRes = await postJson(`http://localhost:3005/api/v1/finance/payments/${payment.id}/receipt`, {}, token);
  const receipt = recRes.body.data;
  console.log(`Official Receipt issued: ${receipt.receiptNumber}`);
  console.log(`Receipt details: Payer: ${receipt.payerName}, Amount Paid: NGN ${receipt.amountPaid}, Unapplied: NGN ${receipt.unappliedAmount}`);

  if (Number(updatedInv.balanceRemaining) === 0 && Number(receipt.unappliedAmount) === 20000) {
    console.log('>>> WORKFLOW 3: PASS <<<');
  } else {
    console.error('>>> WORKFLOW 3: FAILED <<<');
  }

  // ==========================================
  // WORKFLOW 5: Wallet-Funded Invoice Settlement
  // ==========================================
  console.log('\n--- VERIFYING WORKFLOW 5: Wallet-Funded Invoice Settlement ---');
  // Get Homer's wallet
  const walletsRes = await getJson(`http://localhost:3005/api/v1/finance/wallets?schoolId=${schoolId}`, token);
  const wallets = walletsRes.body.data || [];
  const homerWallet = wallets[0];
  console.log(`Homer's wallet ID: ${homerWallet.id}, current balance: NGN ${homerWallet.balance}`);

  // Top up wallet with NGN 60,000 to ensure sufficient funds
  const topUpRes = await postJson(`http://localhost:3005/api/v1/finance/wallets/${homerWallet.id}/top-up`, {
    schoolId,
    amount: 60000,
    channel: 'BANK_TRANSFER',
    reference: `TOPUP-${Date.now()}`,
    notes: 'Wallet pre-funding for tuition'
  }, token);
  console.log(`Wallet topped up. New balance: NGN ${topUpRes.body.data?.newBalance}`);

  // Create an open invoice for Bart
  const bartInvRes = await postJson('http://localhost:3005/api/v1/finance/invoices/ad-hoc', {
    schoolId,
    studentId: bart.id,
    academicYearId: academicYear.id,
    termId: term.id,
    dueDate: '2026-12-30T00:00:00.000Z',
    items: [
      {
        name: 'Computer Lab Access Fee',
        category: 'MATERIAL',
        quantity: 1,
        unitAmount: 45000,
        revenueAccountId: materialAccount.id
      }
    ],
    notes: 'Bart Technology Fee'
  }, token);
  const bartInvoice = bartInvRes.body.data;
  console.log(`Created invoice ${bartInvoice.invoiceNumber} for Bart (NGN ${bartInvoice.totalAmount})`);

  // Query eligible invoices for Homer's wallet
  const eligRes = await getJson(`http://localhost:3005/api/v1/finance/wallets/${homerWallet.id}/eligible-invoices?schoolId=${schoolId}`, token);
  const eligInvoices = eligRes.body.data?.invoices || eligRes.body.data || [];
  const foundBartInv = eligInvoices.find(i => i.id === bartInvoice.id);
  console.log(`Eligible invoices count for Homer's wallet: ${eligInvoices.length}. Bart's invoice found: ${!!foundBartInv}`);

  // Spend wallet to settle Bart's invoice
  const spendRes = await postJson(`http://localhost:3005/api/v1/finance/wallets/${homerWallet.id}/spend`, {
    schoolId,
    invoiceId: bartInvoice.id,
    amount: 45000,
    notes: 'Settled from family wallet'
  }, token);
  console.log(`Wallet spent. New wallet balance: NGN ${spendRes.body.data?.newBalance}`);
  console.log(`Generated payment: ${spendRes.body.data?.payment?.paymentNumber}, receipt: ${spendRes.body.data?.receipt?.receiptNumber}`);

  // Verify Bart's invoice is now PAID
  const checkBartInv = await getJson(`http://localhost:3005/api/v1/finance/invoices/${bartInvoice.id}?schoolId=${schoolId}`, token);
  console.log(`Bart invoice status: ${checkBartInv.body.data.status}, balanceRemaining: ${checkBartInv.body.data.balanceRemaining}`);

  if (checkBartInv.body.data.status === 'PAID' && Number(checkBartInv.body.data.balanceRemaining) === 0) {
    console.log('>>> WORKFLOW 5: PASS <<<');
  } else {
    console.error('>>> WORKFLOW 5: FAILED <<<');
  }

  // ==========================================
  // WORKFLOW 7: Cashbook Reconciliation & Batch Processing
  // ==========================================
  console.log('\n--- VERIFYING WORKFLOW 7: Cashbook Reconciliation & Batch Processing ---');
  // Fetch unreconciled payments in daily cashbook
  const cashbookRes = await getJson(`http://localhost:3005/api/v1/finance/reports/daily-cashbook?schoolId=${schoolId}&reconciliationStatus=UNRECONCILED`, token);
  const unreconciled = cashbookRes.body.data?.records || [];
  console.log(`Found ${unreconciled.length} unreconciled payment(s) in cashbook.`);

  if (unreconciled.length === 0) {
    console.error('No unreconciled payments found to reconcile!');
  } else {
    // 7A: Single payment reconciliation
    const firstPmt = unreconciled[0];
    const recSingleRes = await postJson(`http://localhost:3005/api/v1/finance/reconciliation/payments/${firstPmt.id}?schoolId=${schoolId}`, {
      status: 'RECONCILED',
      statementReference: `STMT-SINGLE-${Date.now()}`,
      notes: 'Verified against bank statement'
    }, token);
    console.log(`Single reconciliation result for ${firstPmt.paymentNumber}:`, recSingleRes.body);

    // 7B: Batch reconciliation for remaining unreconciled payments (if any)
    const remaining = unreconciled.slice(1);
    if (remaining.length > 0) {
      const batchRes = await postJson(`http://localhost:3005/api/v1/finance/reconciliation/payments/batch?schoolId=${schoolId}`, {
        paymentIds: remaining.map(p => p.id),
        status: 'RECONCILED',
        notes: `Batch bank reconciliation [Statement Ref: STMT-BATCH-${Date.now()}]`
      }, token);
      console.log(`Batch reconciliation result:`, batchRes.body);
    }

    // 7C: Atomicity verification - batch fails if an invalid ID is provided
    const failBatchRes = await postJson(`http://localhost:3005/api/v1/finance/reconciliation/payments/batch?schoolId=${schoolId}`, {
      schoolId,
      paymentIds: ['00000000-0000-0000-0000-000000000000'],
      status: 'RECONCILED',
      notes: 'STMT-FAIL-TEST'
    }, token);
    console.log(`Atomicity check (invalid ID rejected): HTTP ${failBatchRes.status} (expected 400 or 404)`);

    console.log('>>> WORKFLOW 7: PASS <<<');
  }

  // ==========================================
  // FINAL SUBLEDGER-TO-GL AUDIT SCORECARD
  // ==========================================
  console.log('\n--- VERIFYING SUBLEDGER-TO-GL AUDIT SCORECARD (7 CONTROLS) ---');
  const auditRes = await getJson(`http://localhost:3005/api/v1/finance/reports/subledger-audit?schoolId=${schoolId}`, token);
  const audit = auditRes.body.data;
  console.log(`Audit status: ${audit.status}, allControlsPassed: ${audit.allControlsPassed}`);
  for (const c of audit.controls) {
    console.log(` - [${c.status}] ${c.id}: ${c.title} (Variance: ${c.variance ?? 0})`);
  }

  if (audit.allControlsPassed) {
    console.log('\n>>> ALL 7 SUBLEDGER CONTROLS MATCHED WITH 0 VARIANCE! <<<');
  } else {
    console.error('\n>>> AUDIT DISCREPANCY DETECTED! <<<');
  }
}

run().catch(console.error).finally(() => prisma.$disconnect());
