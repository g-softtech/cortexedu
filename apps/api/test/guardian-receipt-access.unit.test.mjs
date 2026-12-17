import test from "node:test";
import assert from "node:assert/strict";
import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { db } from "@schoolos/database";
import { GuardianFinanceService } from "../dist/modules/finance/services/guardian-finance.service.js";
import { FinancePdfEngineService } from "../dist/modules/finance/services/finance-pdf-engine.service.js";

function makeGuardianService() {
  const pdfEngine = new FinancePdfEngineService();
  const svc = new GuardianFinanceService({}, {}, {}, pdfEngine);
  svc.authorizeGuardian = async () => ({
    tenantId: "ten-1",
    schoolId: "sch-1",
    guardian: { id: "grd-1", firstName: "Bimbo", lastName: "Itam" },
    linkedStudentIds: ["stu-1", "stu-2"],
  });
  return { svc, pdfEngine };
}

test("1. Rejects Guardian access to receipts belonging to unlinked students (IDOR protection)", async () => {
  const origFindFirst = db.finPaymentReceipt.findFirst;
  db.finPaymentReceipt.findFirst = async () => ({
    id: "rct-other",
    receiptNumber: "REC-OTHER",
    receiptDate: new Date(),
    totalAmount: 50000,
    currency: "NGN",
    payerName: "Other Parent",
    payment: {
      id: "pmt-other",
      studentId: "stu-unrelated",
      settlementStatus: "CONFIRMED",
      student: { id: "stu-unrelated", firstName: "Other", lastName: "Child", studentNumber: "S-99" },
      allocations: [],
      walletTransactions: [],
    },
  });

  try {
    const { svc } = makeGuardianService();
    await assert.rejects(
      () => svc.getReceiptDetails("usr-grd-1", "sch-1", "rct-other"),
      (err) => err instanceof ForbiddenException
    );
  } finally {
    db.finPaymentReceipt.findFirst = origFindFirst;
  }
});

test("2. Rejects receipt access for non-confirmed (pending, failed, cancelled) payments", async () => {
  const { svc } = makeGuardianService();

  for (const status of ["INITIATED", "PENDING_CLEARANCE", "FAILED", "CANCELLED"]) {
    assert.throws(
      () =>
        svc.formatGuardianReceiptDetails({
          id: "rct-pending",
          receiptNumber: "REC-PENDING",
          receiptDate: new Date(),
          totalAmount: 50000,
          currency: "NGN",
          payerName: "Bimbo Itam",
          payment: {
            id: "pmt-pending",
            studentId: "stu-1",
            settlementStatus: status,
            student: { id: "stu-1", firstName: "Greatness", lastName: "Itam", studentNumber: "SOAT/2026/0003" },
            allocations: [],
            walletTransactions: [],
          },
        }),
      (err) => err instanceof BadRequestException
    );
  }
});

test("3. Classifies Guardian wallet top-up receipt as WALLET_TOPUP (GL 2050) and generates PDF", async () => {
  const { svc, pdfEngine } = makeGuardianService();
  const details = svc.formatGuardianReceiptDetails({
    id: "rct-wlt-1",
    receiptNumber: "REC-2026-000003",
    receiptDate: new Date("2026-12-03T10:12:41.000Z"),
    totalAmount: 100000,
    currency: "NGN",
    payerName: "Bimbo Itam",
    notes: "Family Wallet Top-Up",
    payment: {
      id: "pmt-wlt-1",
      paymentNumber: "PMT-2026-000003",
      channel: "ONLINE_GATEWAY",
      transactionReference: "PST-2026-000001",
      amount: 100000,
      allocatedAmount: 0,
      unallocatedAmount: 100000,
      paymentDate: new Date("2026-12-03T10:12:41.000Z"),
      settlementStatus: "CONFIRMED",
      studentId: "stu-2",
      student: { id: "stu-2", firstName: "Racheal", lastName: "Itam", studentNumber: "SOAT/2026/0002" },
      allocations: [],
      walletTransactions: [
        {
          type: "CREDIT_TOPUP",
          status: "COMPLETED",
          transactionNumber: "WTX-2026-000001",
          reference: "PST-2026-000001",
          amount: 100000,
          wallet: { id: "wal-1", walletNumber: "WAL-2026-000001" },
        },
      ],
    },
  });

  assert.equal(details.receiptCategory, "WALLET_TOPUP");
  assert.equal(details.walletTopup?.walletNumber, "WAL-2026-000001");
  assert.equal(details.walletTopup?.transactionNumber, "WTX-2026-000001");

  const pdfBuffer = await pdfEngine.generateReceiptPdf({
    ...details,
    school: { id: "sch-1", name: "SchoolOS Access Test Academy", code: "SOAT" },
  });
  assert.equal(pdfBuffer.subarray(0, 4).toString("utf8"), "%PDF");
});

test("4. Preserves partial-payment remaining invoice balance on Guardian receipt and PDF", async () => {
  const { svc, pdfEngine } = makeGuardianService();
  const details = svc.formatGuardianReceiptDetails({
    id: "rct-inv-1",
    receiptNumber: "REC-2026-000001",
    receiptDate: new Date("2026-12-03T09:35:00.000Z"),
    totalAmount: 90000,
    currency: "NGN",
    payerName: "Bimbo Itam",
    payment: {
      id: "pmt-inv-1",
      paymentNumber: "PMT-2026-000001",
      channel: "CASH",
      amount: 90000,
      allocatedAmount: 90000,
      unallocatedAmount: 0,
      paymentDate: new Date("2026-12-03T09:35:00.000Z"),
      settlementStatus: "CONFIRMED",
      studentId: "stu-1",
      student: { id: "stu-1", firstName: "Greatness", lastName: "Itam", studentNumber: "SOAT/2026/0003" },
      walletTransactions: [],
      allocations: [
        {
          id: "alloc-1",
          allocatedAmount: 90000,
          invoice: {
            id: "inv-1",
            invoiceNumber: "INV-2026-000003",
            totalAmount: 105000,
            paidAmount: 90000,
            balanceRemaining: 15000,
            status: "PARTIALLY_PAID",
            term: { name: "First Term" },
            items: [],
          },
        },
      ],
    },
  });

  assert.equal(details.receiptCategory, "INVOICE_SETTLEMENT");
  assert.equal(details.allocations[0].invoiceBalanceRemaining, 15000);
  assert.equal(details.payment.invoices[0].invoiceBalanceRemaining, 15000);

  const pdfBuffer = await pdfEngine.generateReceiptPdf({
    ...details,
    school: { id: "sch-1", name: "SchoolOS Access Test Academy", code: "SOAT" },
  });
  assert.equal(pdfBuffer.subarray(0, 4).toString("utf8"), "%PDF");
});

test("5. Wallet transaction history exposes receiptId only for COMPLETED + CONFIRMED transactions", async () => {
  const origFindWallet = db.finFamilyWallet.findUnique;
  const origCount = db.finWalletTransaction.count;
  const origFindMany = db.finWalletTransaction.findMany;

  db.finFamilyWallet.findUnique = async () => ({ id: "wal-1" });
  db.finWalletTransaction.count = async () => 2;
  db.finWalletTransaction.findMany = async () => [
    {
      id: "wtx-ok",
      transactionNumber: "WTX-2026-000001",
      type: "CREDIT_TOPUP",
      direction: "CREDIT",
      status: "COMPLETED",
      amount: 100000,
      balanceBefore: 0,
      balanceAfter: 100000,
      channel: "ONLINE_GATEWAY",
      reference: "PST-2026-000001",
      notes: null,
      createdAt: new Date(),
      payment: {
        id: "pmt-1",
        settlementStatus: "CONFIRMED",
        receipts: [{ id: "rct-1", receiptNumber: "REC-2026-000003" }],
      },
    },
    {
      id: "wtx-pending",
      transactionNumber: "WTX-2026-000002",
      type: "CREDIT_TOPUP",
      direction: "CREDIT",
      status: "PENDING_CONFIRMATION",
      amount: 50000,
      balanceBefore: 100000,
      balanceAfter: 100000,
      channel: "ONLINE_GATEWAY",
      reference: "PST-PENDING",
      notes: null,
      createdAt: new Date(),
      payment: {
        id: "pmt-2",
        settlementStatus: "PENDING_CLEARANCE",
        receipts: [{ id: "rct-2", receiptNumber: "REC-PENDING" }],
      },
    },
  ];

  try {
    const { svc } = makeGuardianService();
    const res = await svc.getWalletTransactions("usr-grd-1", { schoolId: "sch-1" });
    assert.equal(res.data[0].receiptId, "rct-1");
    assert.equal(res.data[0].receiptNumber, "REC-2026-000003");
    assert.equal(res.data[1].receiptId, null);
    assert.equal(res.data[1].receiptNumber, null);
  } finally {
    db.finFamilyWallet.findUnique = origFindWallet;
    db.finWalletTransaction.count = origCount;
    db.finWalletTransaction.findMany = origFindMany;
  }
});
