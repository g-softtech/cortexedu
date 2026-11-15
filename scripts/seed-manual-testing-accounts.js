const argon2 = require('../apps/api/node_modules/argon2');
const {
  PrismaClient,
  FinAccountCategory,
  FinNormalBalance,
  FinAccountingPeriodStatus,
  FinPaymentChannel,
  FinWalletStatus,
  FinWalletTransactionType,
  FinWalletTransactionDirection,
  FinWalletTransactionStatus,
  FinJournalSourceType,
  FinInvoiceStatus,
  FinFeeCategory,
} = require('../packages/database');

const prisma = new PrismaClient({
  datasources: { db: { url: 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test' } },
});

async function main() {
  console.log('=== SEEDING SPRINGFIELD MANUAL TEST ACCOUNTS & WORKSPACE ===\n');

  const passwordHash = await argon2.hash('Password123!');

  // Roles lookup / creation
  let roleBursar = await prisma.role.findFirst({ where: { code: 'BURSAR' } });
  if (!roleBursar) roleBursar = await prisma.role.create({ data: { name: 'Bursar', code: 'BURSAR', description: 'Bursar' } });

  let roleAdmin = await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } });
  if (!roleAdmin) roleAdmin = await prisma.role.create({ data: { name: 'School Admin', code: 'SCHOOL_ADMIN', description: 'School Administrator' } });

  let roleTeacher = await prisma.role.findFirst({ where: { code: 'TEACHER' } });
  if (!roleTeacher) roleTeacher = await prisma.role.create({ data: { name: 'Teacher', code: 'TEACHER', description: 'Classroom Teacher' } });

  // Organization & School
  let tenant = await prisma.tenant.findFirst({ where: { slug: 'springfield-foundation' } });
  if (!tenant) {
    tenant = await prisma.tenant.create({
      data: { name: 'Springfield Educational Foundation', slug: 'springfield-foundation', status: 'ACTIVE' },
    });
  }

  let school = await prisma.school.findFirst({ where: { code: 'SPFD-HIGH', tenantId: tenant.id } });
  if (!school) {
    school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: 'Springfield High School',
        code: 'SPFD-HIGH',
        status: 'ACTIVE',
      },
    });
  }

  let campus = await prisma.campus.findFirst({ where: { code: 'SPFD-MAIN', schoolId: school.id } });
  if (!campus) {
    campus = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Main Campus',
        code: 'SPFD-MAIN',
        status: 'ACTIVE',
      },
    });
  }

  // Academic Structure
  const currentYear = new Date().getFullYear();
  let academicYear = await prisma.academicYear.findFirst({ where: { schoolId: school.id, isCurrent: true } });
  if (!academicYear) {
    academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `${currentYear}/${currentYear + 1} Academic Session`,
        code: `AY-${currentYear}`,
        startDate: new Date(`${currentYear}-09-01`),
        endDate: new Date(`${currentYear + 1}-07-31`),
        isCurrent: true,
      },
    });
  }

  let academicTerm = await prisma.academicTerm.findFirst({ where: { schoolId: school.id, isCurrent: true } });
  if (!academicTerm) {
    academicTerm = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        name: 'First Term',
        code: `TERM1-${currentYear}`,
        startDate: new Date(`${currentYear}-09-01`),
        endDate: new Date(`${currentYear}-12-15`),
        isCurrent: true,
      },
    });
  }

  let period = await prisma.finAccountingPeriod.findFirst({ where: { schoolId: school.id, status: FinAccountingPeriodStatus.OPEN } });
  if (!period) {
    period = await prisma.finAccountingPeriod.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        name: `Period 1 - ${currentYear}`,
        startDate: new Date(`${currentYear}-01-01`),
        endDate: new Date(`${currentYear}-12-31`),
        status: FinAccountingPeriodStatus.OPEN,
      },
    });
  }

  // Chart of Accounts Seed
  const coaDefs = [
    { code: '1010', name: 'School Operating Bank Account', category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT },
    { code: '1020', name: 'Cash-in-Hand / Cashier Till', category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT },
    { code: '1200', name: 'Accounts Receivable', category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT },
    { code: '2020', name: 'Unapplied Payments Clearing', category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT },
    { code: '2040', name: 'Refund Payable / Clearing', category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT },
    { code: '2050', name: 'Family Wallet Stored-Value Liability', category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT },
    { code: '4010', name: 'Tuition Fee Revenue', category: FinAccountCategory.REVENUE, normalBalance: FinNormalBalance.CREDIT },
    { code: '4020', name: 'Uniform & Materials Revenue', category: FinAccountCategory.REVENUE, normalBalance: FinNormalBalance.CREDIT },
  ];

  const coaMap = {};
  for (const def of coaDefs) {
    let acc = await prisma.finAccount.findFirst({ where: { schoolId: school.id, code: def.code } });
    if (!acc) {
      acc = await prisma.finAccount.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          code: def.code,
          name: def.name,
          category: def.category,
          normalBalance: def.normalBalance,
          isActive: true,
        },
      });
    }
    coaMap[def.code] = acc;
  }

  // Users creation / upsert
  async function setupUser(email, firstName, lastName, role) {
    let user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          email,
          passwordHash,
          firstName,
          lastName,
          isActive: true,
        },
      });
    } else {
      user = await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash, isActive: true, isSuspended: false, failedLoginAttempts: 0, lockoutUntil: null },
      });
    }

    let membership = await prisma.tenantMembership.findFirst({ where: { tenantId: tenant.id, userId: user.id } });
    if (!membership) {
      membership = await prisma.tenantMembership.create({
        data: { tenantId: tenant.id, userId: user.id },
      });
    }

    let roleAssign = await prisma.memberRoleAssignment.findFirst({
      where: { membershipId: membership.id, roleId: role.id },
    });
    if (!roleAssign) {
      await prisma.memberRoleAssignment.create({
        data: { membershipId: membership.id, roleId: role.id },
      });
    }

    let schoolAccess = await prisma.userSchoolAccess.findFirst({
      where: { schoolId: school.id, userId: user.id },
    });
    if (!schoolAccess) {
      await prisma.userSchoolAccess.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          campusId: campus.id,
          userId: user.id,
        },
      });
    }

    return user;
  }

  const bursarUser = await setupUser('bursar@springfield.edu', 'Charles', 'Bursar', roleBursar);
  const adminUser = await setupUser('admin@springfield.edu', 'Seymour', 'Skinner', roleAdmin);
  const teacherUser = await setupUser('teacher@springfield.edu', 'Edna', 'Krabappel', roleTeacher);

  console.log('Users configured:');
  console.log(`- Bursar: ${bursarUser.email}`);
  console.log(`- Admin: ${adminUser.email}`);
  console.log(`- Teacher: ${teacherUser.email}`);

  // Class, Guardian & Students
  let cls = await prisma.class.findFirst({ where: { schoolId: school.id, code: 'JSS-1' } });
  if (!cls) {
    cls = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Junior Secondary 1',
        code: 'JSS-1',
      },
    });
  }

  let guardian = await prisma.guardian.findFirst({ where: { tenantId: tenant.id, email: 'homer.simpson@family.test' } });
  if (!guardian) {
    guardian = await prisma.guardian.create({
      data: {
        tenantId: tenant.id,
        firstName: 'Homer',
        lastName: 'Simpson',
        phone: '08023456789',
        email: 'homer.simpson@family.test',
      },
    });
  }

  async function setupStudent(firstName, lastName, regNumber) {
    let student = await prisma.student.findFirst({ where: { schoolId: school.id, studentNumber: regNumber } });
    if (!student) {
      student = await prisma.student.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          currentCampusId: campus.id,
          firstName,
          lastName,
          studentNumber: regNumber,
          gender: 'MALE',
          dateOfBirth: new Date('2012-05-15'),
          status: 'ACTIVE',
        },
      });
    }
    let link = await prisma.studentGuardian.findFirst({ where: { studentId: student.id, guardianId: guardian.id } });
    if (!link) {
      await prisma.studentGuardian.create({
        data: {
          tenantId: tenant.id,
          studentId: student.id,
          guardianId: guardian.id,
          relationship: 'FATHER',
          isEmergencyContact: true,
        },
      });
    }
    return student;
  }

  const bart = await setupStudent('Bart', 'Simpson', 'SPFD-2026-001');
  const lisa = await setupStudent('Lisa', 'Simpson', 'SPFD-2026-002');
  console.log(`Wards linked: ${bart.firstName} (${bart.studentNumber}), ${lisa.firstName} (${lisa.studentNumber})`);

  // Family Wallet for Guardian with ₦150,000.00 initial balance
  let wallet = await prisma.finFamilyWallet.findFirst({ where: { guardianId: guardian.id, schoolId: school.id } });
  if (!wallet) {
    wallet = await prisma.finFamilyWallet.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        guardianId: guardian.id,
        createdById: bursarUser.id,
        walletNumber: `WAL-${currentYear}-0001`,
        status: FinWalletStatus.ACTIVE,
        balance: 150000.0,
        currency: 'NGN',
      },
    });

    const topUpTx = await prisma.finWalletTransaction.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        walletId: wallet.id,
        initiatedById: bursarUser.id,
        transactionNumber: `WTX-${currentYear}-0001`,
        type: FinWalletTransactionType.CREDIT_TOPUP,
        direction: FinWalletTransactionDirection.CREDIT,
        amount: 150000.0,
        balanceBefore: 0.0,
        balanceAfter: 150000.0,
        channel: FinPaymentChannel.BANK_TRANSFER,
        reference: `GTB/INITIAL/SPFD/${Date.now()}`,
        status: FinWalletTransactionStatus.COMPLETED,
      },
    });

    // Journal Entry for top-up
    await prisma.finJournalEntry.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        campusId: campus.id,
        periodId: period.id,
        entryNumber: `JRN-${currentYear}-000001`,
        entryDate: new Date(),
        sourceType: FinJournalSourceType.WALLET_TRANSACTION,
        sourceId: topUpTx.id,
        description: `Initial Deposit for Family Wallet [${wallet.walletNumber}]`,
        isPosted: true,
        postedAt: new Date(),
        postedByUserId: bursarUser.id,
        lines: {
          create: [
            { tenantId: tenant.id, schoolId: school.id, accountId: coaMap['1010'].id, debit: 150000.0, credit: 0.0, description: 'Bank Account' },
            { tenantId: tenant.id, schoolId: school.id, accountId: coaMap['2050'].id, debit: 0.0, credit: 150000.0, description: 'Wallet Liability' },
          ],
        },
      },
    });
    console.log(`Created Family Wallet: ${wallet.walletNumber} with ₦150,000.00 balance.`);
  }

  // Sample Open Invoice for Bart
  let inv = await prisma.finInvoice.findFirst({ where: { schoolId: school.id, studentId: bart.id } });
  if (!inv) {
    // Delete partial invoice if exists from previous failed attempt
    await prisma.finInvoice.deleteMany({ where: { schoolId: school.id, invoiceNumber: `INV-${currentYear}-000001` } });

    inv = await prisma.finInvoice.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        campusId: campus.id,
        studentId: bart.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        createdById: bursarUser.id,
        invoiceNumber: `INV-${currentYear}-000001`,
        issueDate: new Date(),
        dueDate: new Date(Date.now() + 30 * 86400000),
        status: FinInvoiceStatus.DRAFT,
        subtotalAmount: 120000.0,
        discountAmount: 0.0,
        totalAmount: 120000.0,
        paidAmount: 0.0,
        balanceRemaining: 120000.0,
        currency: 'NGN',
      },
    });

    await prisma.finInvoiceItem.createMany({
      data: [
        { tenantId: tenant.id, schoolId: school.id, invoiceId: inv.id, revenueAccountId: coaMap['4010'].id, revenueAccountCode: '4010', name: 'First Term Tuition', category: FinFeeCategory.TUITION, quantity: 1, unitAmount: 100000.0, subtotalAmount: 100000.0 },
        { tenantId: tenant.id, schoolId: school.id, invoiceId: inv.id, revenueAccountId: coaMap['4020'].id, revenueAccountCode: '4020', name: 'Learning Materials & Uniform', category: FinFeeCategory.MATERIAL, quantity: 1, unitAmount: 20000.0, subtotalAmount: 20000.0 },
      ],
    });

    inv = await prisma.finInvoice.update({
      where: { id: inv.id },
      data: { status: FinInvoiceStatus.ISSUED },
    });

    await prisma.finJournalEntry.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        campusId: campus.id,
        periodId: period.id,
        entryNumber: `JRN-${currentYear}-000002`,
        entryDate: new Date(),
        sourceType: FinJournalSourceType.INVOICE,
        sourceId: inv.id,
        description: `Invoice Issuance [${inv.invoiceNumber}]`,
        isPosted: true,
        postedAt: new Date(),
        postedByUserId: bursarUser.id,
        lines: {
          create: [
            { tenantId: tenant.id, schoolId: school.id, accountId: coaMap['1200'].id, debit: 120000.0, credit: 0.0, description: 'AR Recognition' },
            { tenantId: tenant.id, schoolId: school.id, accountId: coaMap['4010'].id, debit: 0.0, credit: 100000.0, description: 'Tuition Fee Revenue' },
            { tenantId: tenant.id, schoolId: school.id, accountId: coaMap['4020'].id, debit: 0.0, credit: 20000.0, description: 'Materials Revenue' },
          ],
        },
      },
    });
    console.log(`Created Open Invoice: ${inv.invoiceNumber} for Bart Simpson (₦120,000.00).`);
  }

  // Ensure school_sequences matches existing seed counts
  await prisma.schoolSequence.upsert({
    where: { schoolId_prefix_year: { schoolId: school.id, prefix: 'INV', year: currentYear } },
    update: { currentValue: { increment: 0 } },
    create: { tenantId: tenant.id, schoolId: school.id, prefix: 'INV', year: currentYear, currentValue: 1 },
  });
  await prisma.schoolSequence.upsert({
    where: { schoolId_prefix_year: { schoolId: school.id, prefix: 'JRN', year: currentYear } },
    update: { currentValue: { increment: 0 } },
    create: { tenantId: tenant.id, schoolId: school.id, prefix: 'JRN', year: currentYear, currentValue: 2 },
  });
  console.log('Synchronized school_sequences for INV and JRN.');

  console.log('\n=== SEEDING COMPLETED SUCCESSFULLY ===');
}

main().catch(console.error).finally(() => prisma.$disconnect());
