import test from "node:test";
import assert from "node:assert/strict";
import {
  PaymentsService,
  extractWalletTopupInfo,
  classifyReceipt,
} from "../dist/modules/finance/services/payments.service.js";
import { FinancePdfEngineService } from "../dist/modules/finance/services/finance-pdf-engine.service.js";

function makeBaseReceipt({ allocations = [], walletTransactions = [], unallocatedAmount = 0 } = {}) {
  return {
    id: "rct-1",
    receiptNumber: "REC-2026-000003",
    receiptDate: new Date("2026-12-03T10:00:00.000Z"),
    totalAmount: 100000,
    currency: "NGN",
    payerName: "Bimbo Itam",
    notes: "Payment receipt",
    issuedById: "usr-1",
    createdAt: new Date("2026-12-03T10:00:00.000Z"),
    school: { id: "sch-1", name: "SchoolOS Access Test Academy", code: "SOAT" },
    campus: { id: "camp-1", name: "Main Campus", code: "MAIN" },
    payment: {
      id: "pmt-1",
      paymentNumber: "PMT-2026-000003",
      paymentDate: new Date("2026-12-03T10:00:00.000Z"),
      amount: 100000,
      allocatedAmount: allocations.reduce((s, a) => s + Number(a.allocatedAmount || 0), 0),
      unallocatedAmount,
      channel: "ONLINE_GATEWAY",
      transactionReference: "PST-2026-000001",
      settlementStatus: "CONFIRMED",
      payerRelationship: "PARENT",
      student: {
        id: "stu-1",
        studentNumber: "SOAT/2026/0002",
        firstName: "Racheal",
        lastName: "Itam",
      },
      allocations,
      walletTransactions,
    },
  };
}

test("1. Verified CREDIT_TOPUP with zero invoice allocations classifies as WALLET_TOPUP and renders PDF", async () => {
  const svc = new PaymentsService({}, {}, {}, {}, {}, {});
  const formatted = svc.formatReceiptResponse(
    makeBaseReceipt({
      allocations: [],
      unallocatedAmount: 100000,
      walletTransactions: [
        {
          id: "wtx-1",
          transactionNumber: "WTX-2026-000001",
          type: "CREDIT_TOPUP",
          status: "COMPLETED",
          amount: 100000,
          reference: "PST-2026-000001",
          wallet: { id: "wal-1", walletNumber: "WAL-2026-000001" },
        },
      ],
    })
  );

  assert.equal(formatted.receiptCategory, "WALLET_TOPUP");
  assert.deepEqual(formatted.walletTopup, {
    isWalletTopup: true,
    walletNumber: "WAL-2026-000001",
    transactionNumber: "WTX-2026-000001",
    reference: "PST-2026-000001",
    amount: 100000,
    purpose: "Family Wallet Stored-Value Top-Up (GL 2050)",
  });

  const pdfEngine = new FinancePdfEngineService();
  const pdfBuffer = await pdfEngine.generateReceiptPdf(formatted);
  assert.ok(Buffer.isBuffer(pdfBuffer) && pdfBuffer.length > 500);
  assert.equal(pdfBuffer.subarray(0, 4).toString("utf8"), "%PDF");
});

test("2. Genuine unapplied invoice payment with zero allocations stays UNAPPLIED_PAYMENT (GL 2020)", () => {
  const svc = new PaymentsService({}, {}, {}, {}, {}, {});
  const formatted = svc.formatReceiptResponse(
    makeBaseReceipt({
      allocations: [],
      unallocatedAmount: 100000,
      walletTransactions: [],
    })
  );

  assert.equal(formatted.receiptCategory, "UNAPPLIED_PAYMENT");
  assert.equal(formatted.walletTopup, null);
  assert.equal(formatted.unappliedAmount, 100000);
});

test("3. Receipt with invoice allocations classifies as INVOICE_SETTLEMENT", () => {
  const svc = new PaymentsService({}, {}, {}, {}, {}, {});
  const formatted = svc.formatReceiptResponse(
    makeBaseReceipt({
      allocations: [
        {
          id: "alloc-1",
          invoiceId: "inv-1",
          allocatedAmount: 90000,
          invoice: {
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
      unallocatedAmount: 0,
      walletTransactions: [],
    })
  );

  assert.equal(formatted.receiptCategory, "INVOICE_SETTLEMENT");
  assert.equal(formatted.walletTopup, null);
  assert.equal(formatted.allocations.length, 1);
});

test("4. Missing or invalid wallet transaction linkage is never classified as WALLET_TOPUP", () => {
  // Wrong type (DEBIT_SPEND)
  assert.equal(
    extractWalletTopupInfo({
      walletTransactions: [
        {
          type: "DEBIT_SPEND",
          status: "COMPLETED",
          transactionNumber: "WTX-1",
          wallet: { walletNumber: "WAL-1" },
        },
      ],
    }),
    null
  );

  // Non-completed status
  assert.equal(
    extractWalletTopupInfo({
      walletTransactions: [
        {
          type: "CREDIT_TOPUP",
          status: "PENDING_CONFIRMATION",
          transactionNumber: "WTX-2",
          wallet: { walletNumber: "WAL-1" },
        },
      ],
    }),
    null
  );

  // Missing walletNumber
  const missingWallet = extractWalletTopupInfo({
    walletTransactions: [
      {
        type: "CREDIT_TOPUP",
        status: "COMPLETED",
        transactionNumber: "WTX-3",
        wallet: null,
      },
    ],
  });
  assert.equal(missingWallet, null);
  assert.equal(classifyReceipt([], missingWallet), "UNAPPLIED_PAYMENT");
});
