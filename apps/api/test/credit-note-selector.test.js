const { PrismaClient } = require('@schoolos/database');

const prisma = new PrismaClient();
const API_URL = 'http://localhost:3005';

async function main() {
  console.log('--- TESTING SEARCHABLE INVOICE SELECTOR & CREDIT NOTE LIFECYCLE ---');

  // 1. Authenticate as Bursar
  const loginRes = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'bursar@springfield.edu',
      password: 'Password123!',
    }),
  });
  const loginData = await loginRes.json();
  const token = loginData.data.accessToken;
  const user = loginData.data.user;

  const bursarDb = await prisma.user.findUnique({
    where: { email: 'bursar@springfield.edu' },
    include: { schoolAccess: true },
  });
  const schoolId = bursarDb.schoolAccess[0]?.schoolId || user.schoolId;
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  console.log(`Authenticated as ${user.firstName} ${user.lastName} (${user.email}) for school ${schoolId}`);

  // 2. Ensure we have an eligible invoice with outstanding balance (e.g. for Lisa Simpson)
  let eligibleInvoice = await prisma.finInvoice.findFirst({
    where: {
      schoolId,
      status: 'ISSUED',
      balanceRemaining: { gt: 0 },
    },
    include: { student: true },
  });

  if (!eligibleInvoice) {
    console.log('No existing ISSUED invoice with positive balance found. Creating an ad-hoc invoice for Lisa Simpson...');
    const lisa = await prisma.student.findFirst({
      where: { schoolId, firstName: 'Lisa' },
    });
    const academicYear = await prisma.academicYear.findFirst({ where: { schoolId } });
    const term = await prisma.academicTerm.findFirst({ where: { academicYearId: academicYear.id } });
    const revenueAccount = await prisma.finAccount.findFirst({
      where: { schoolId, category: 'REVENUE' },
    });

    const createInvRes = await fetch(`${API_URL}/api/v1/finance/invoices/ad-hoc`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        schoolId,
        studentId: lisa.id,
        academicYearId: academicYear.id,
        termId: term.id,
        dueDate: '2026-12-15T00:00:00.000Z',
        items: [
          {
            name: 'Music & Saxophone Laboratory Levy',
            category: 'ELECTIVE_ACTIVITY',
            quantity: 1,
            unitAmount: 8500,
            revenueAccountId: revenueAccount.id,
          },
        ],
        notes: 'Ad-hoc invoice for testing credit note issuance',
      }),
    });
    const createInvData = await createInvRes.json();
    if (!createInvRes.ok) {
      throw new Error(`Failed to create ad-hoc invoice: ${JSON.stringify(createInvData)}`);
    }
    console.log(`Created ad-hoc invoice: ${createInvData.data.invoiceNumber}`);
    eligibleInvoice = await prisma.finInvoice.findUnique({
      where: { id: createInvData.data.id },
      include: { student: true },
    });
  }

  console.log(`Eligible invoice for testing: ${eligibleInvoice.invoiceNumber} (${eligibleInvoice.student.firstName} ${eligibleInvoice.student.lastName}) - Balance: ₦${eligibleInvoice.balanceRemaining}`);

  // 3. Test Search by Invoice Number
  console.log(`\n[TEST 1] Search by Invoice Number: ${eligibleInvoice.invoiceNumber}`);
  const searchByNumberRes = await fetch(
    `${API_URL}/api/v1/finance/invoices?schoolId=${schoolId}&search=${encodeURIComponent(eligibleInvoice.invoiceNumber)}`,
    { headers }
  );
  const searchByNumberData = await searchByNumberRes.json();
  const invsByNumber = searchByNumberData.data.invoices;
  console.log(`Found ${invsByNumber.length} invoices matching number:`, invsByNumber.map(i => ({
    id: i.id,
    invoiceNumber: i.invoiceNumber,
    student: `${i.student?.firstName} ${i.student?.lastName} (${i.student?.studentNumber})`,
    balanceRemaining: i.balanceRemaining,
    status: i.status
  })));
  if (invsByNumber.length === 0 || !invsByNumber.some(i => i.invoiceNumber === eligibleInvoice.invoiceNumber)) {
    throw new Error('Failed to find invoice by invoice number');
  }

  // 4. Test Search by Student First Name (Lisa)
  console.log(`\n[TEST 2] Search by Student Name: ${eligibleInvoice.student.firstName}`);
  const searchByStudentRes = await fetch(
    `${API_URL}/api/v1/finance/invoices?schoolId=${schoolId}&search=${encodeURIComponent(eligibleInvoice.student.firstName)}`,
    { headers }
  );
  const searchByStudentData = await searchByStudentRes.json();
  const invsByStudent = searchByStudentData.data.invoices;
  console.log(`Found ${invsByStudent.length} invoices for ${eligibleInvoice.student.firstName}:`, invsByStudent.map(i => ({
    invoiceNumber: i.invoiceNumber,
    student: `${i.student?.firstName} ${i.student?.lastName}`,
    balanceRemaining: i.balanceRemaining,
    status: i.status
  })));
  if (invsByStudent.length === 0) {
    throw new Error('Failed to find invoices by student name');
  }

  // 5. Test Search with Empty Result Query
  console.log('\n[TEST 3] Search with non-existent query: NONEXISTENT_QUERY_XYZ');
  const searchEmptyRes = await fetch(
    `${API_URL}/api/v1/finance/invoices?schoolId=${schoolId}&search=NONEXISTENT_QUERY_XYZ`,
    { headers }
  );
  const searchEmptyData = await searchEmptyRes.json();
  console.log(`Found ${searchEmptyData.data.invoices.length} invoices (expected 0)`);
  if (searchEmptyData.data.invoices.length !== 0) {
    throw new Error('Expected 0 invoices for non-existent query');
  }

  // 6. Test Backend Rejection: Amount exceeds balance remaining
  console.log('\n[TEST 4] Test credit amount exceeding invoice balance');
  const remaining = Number(eligibleInvoice.balanceRemaining);
  const excessiveRes = await fetch(`${API_URL}/api/v1/finance/credit-notes`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      schoolId,
      invoiceId: eligibleInvoice.id,
      amount: remaining + 5000,
      reason: 'Attempting excessive credit test',
    }),
  });
  if (excessiveRes.status === 400) {
    const errData = await excessiveRes.json();
    console.log(`Correctly rejected by backend with 400: ${errData.message}`);
  } else {
    throw new Error(`Expected status 400, got ${excessiveRes.status}`);
  }

  // 7. Test Backend Rejection: Non-existent / invalid invoice UUID
  console.log('\n[TEST 5] Test invalid / non-existent invoice UUID');
  const invalidUuidRes = await fetch(`${API_URL}/api/v1/finance/credit-notes`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      schoolId,
      invoiceId: '00000000-0000-0000-0000-000000000000',
      amount: 100,
      reason: 'Invalid invoice UUID test',
    }),
  });
  if (invalidUuidRes.status === 404 || invalidUuidRes.status === 400) {
    const errData = await invalidUuidRes.json();
    console.log(`Correctly rejected by backend with ${invalidUuidRes.status}: ${errData.message}`);
  } else {
    throw new Error(`Expected status 404 or 400, got ${invalidUuidRes.status}`);
  }

  // 8. Test Successful Credit Note Issuance
  console.log(`\n[TEST 6] Issue partial credit note of ₦1,500 against ${eligibleInvoice.invoiceNumber}`);
  const creditAmount = 1500;
  const issueRes = await fetch(`${API_URL}/api/v1/finance/credit-notes`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      schoolId,
      invoiceId: eligibleInvoice.id,
      amount: creditAmount,
      reason: 'Music scholarship concession per governing board',
      notes: 'Bursary Minute BM-2026-044',
    }),
  });

  if (!issueRes.ok) {
    const errData = await issueRes.json();
    throw new Error(`Failed to issue credit note: ${JSON.stringify(errData)}`);
  }
  const issueData = await issueRes.json();
  const creditNote = issueData.data;
  console.log(`Credit Note issued successfully: ${creditNote.creditNoteNumber}`);

  // 9. Verify General Ledger Posting and Balance Reduction in Database
  const updatedInvoice = await prisma.finInvoice.findUnique({
    where: { id: eligibleInvoice.id },
  });
  console.log(`Updated invoice balance: ₦${updatedInvoice.balanceRemaining} (was ₦${remaining})`);
  if (Number(updatedInvoice.balanceRemaining) !== remaining - creditAmount) {
    throw new Error(`Expected balance remaining ${remaining - creditAmount}, got ${updatedInvoice.balanceRemaining}`);
  }

  const dbCreditNote = await prisma.finCreditNote.findUnique({
    where: { id: creditNote.id },
    include: { journalEntry: { include: { lines: { include: { account: true } } } } },
  });
  console.log(`Credit Note Record in DB: ${dbCreditNote.creditNoteNumber}, Status: ${dbCreditNote.status}`);
  console.log(`GL Journal Entry: ${dbCreditNote.journalEntry?.entryNumber}`);
  dbCreditNote.journalEntry?.lines.forEach(l => {
    console.log(`  Line: ${l.account.code} (${l.account.name}) | Debit: ₦${l.debitAmount} | Credit: ₦${l.creditAmount}`);
  });

  // Verify printable credit note endpoint
  console.log(`\n[TEST 7] Fetch printable credit note record`);
  const getCrnRes = await fetch(`${API_URL}/api/v1/finance/credit-notes/${creditNote.id}?schoolId=${schoolId}`, { headers });
  if (!getCrnRes.ok) {
    throw new Error(`Failed to fetch credit note by ID: ${getCrnRes.status}`);
  }
  const getCrnData = await getCrnRes.json();
  console.log(`Verified printable credit note record: ${getCrnData.data.creditNoteNumber} for ${getCrnData.data.invoice?.student?.firstName} ${getCrnData.data.invoice?.student?.lastName}`);

  console.log('\n=========================================');
  console.log('   ALL 7 TESTS PASSED SUCCESSFULLY!');
  console.log('=========================================');
}

main()
  .catch(e => {
    console.error('Test execution failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
