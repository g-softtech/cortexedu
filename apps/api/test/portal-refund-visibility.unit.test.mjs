import test from "node:test";
import assert from "node:assert/strict";
import { ForbiddenException } from "@nestjs/common";
import { db } from "@schoolos/database";
import { GuardianFinanceService } from "../dist/modules/finance/services/guardian-finance.service.js";
import { PortalAccessService } from "../dist/modules/portal/services/portal-access.service.js";

test("1. Guardian getRefunds scopes strictly to tenantId, schoolId, DISBURSED status, and linkedStudentIds", async () => {
  const origFindMany = db.finRefund.findMany;
  let capturedWhere = null;

  db.finRefund.findMany = async ({ where }) => {
    capturedWhere = where;
    return [
      {
        id: "rfd-2",
        refundNumber: "RFD-2026-000002",
        disbursedAt: new Date("2026-12-04T12:36:00.000Z"),
        createdAt: new Date("2026-12-04T12:30:00.000Z"),
        amount: 10000,
        currency: "NGN",
        disbursementChannel: "BANK_TRANSFER",
        disbursementReference: "NIP-TX-883921",
        reason: "over payment",
        payment: {
          paymentNumber: "PMT-2026-000002",
          student: {
            id: "stu-greatness",
            firstName: "Greatness",
            lastName: "Itam",
            studentNumber: "SOAT/2026/0003",
          },
        },
        invoice: { id: "inv-3", invoiceNumber: "INV-2026-000003" },
      },
    ];
  };

  try {
    const svc = new GuardianFinanceService({}, {}, {}, {});
    svc.authorizeGuardian = async () => ({
      tenantId: "ten-soat",
      schoolId: "sch-soat",
      guardian: { id: "grd-1" },
      linkedStudentIds: ["stu-greatness"],
    });

    const refunds = await svc.getRefunds("usr-grd-1", "sch-soat");
    assert.equal(capturedWhere.tenantId, "ten-soat");
    assert.equal(capturedWhere.schoolId, "sch-soat");
    assert.equal(capturedWhere.status, "DISBURSED");
    assert.deepEqual(capturedWhere.payment.studentId.in, ["stu-greatness"]);
    assert.equal(refunds.length, 1);
    assert.equal(refunds[0].refundNumber, "RFD-2026-000002");
    assert.equal(refunds[0].amount, 10000);
    assert.equal(refunds[0].currency, "NGN");
    assert.equal(refunds[0].payoutReference, "NIP-TX-883921");
  } finally {
    db.finRefund.findMany = origFindMany;
  }
});

test("2. Unrelated guardian or cross-school caller is rejected by authorizeGuardian", async () => {
  const svc = new GuardianFinanceService({}, {}, {}, {});
  svc.authorizeGuardian = async () => {
    throw new ForbiddenException("Access denied: guardian does not belong to this school");
  };

  await assert.rejects(
    () => svc.getRefunds("usr-other-grd", "sch-soat"),
    ForbiddenException
  );
});

test("3. Student getStudentFinance scopes DISBURSED refunds strictly to the authenticated student", async () => {
  const origInvoiceFindMany = db.finInvoice.findMany;
  const origRefundFindMany = db.finRefund.findMany;
  let capturedRefundWhere = null;

  db.finInvoice.findMany = async () => [];
  db.finRefund.findMany = async ({ where }) => {
    capturedRefundWhere = where;
    return [
      {
        id: "rfd-2",
        refundNumber: "RFD-2026-000002",
        disbursedAt: new Date("2026-12-04T12:36:00.000Z"),
        createdAt: new Date("2026-12-04T12:30:00.000Z"),
        amount: 10000,
        currency: "NGN",
        disbursementChannel: "BANK_TRANSFER",
        disbursementReference: "NIP-TX-883921",
        reason: "over payment",
        payment: { paymentNumber: "PMT-2026-000002" },
        invoice: { id: "inv-3", invoiceNumber: "INV-2026-000003" },
      },
    ];
  };

  try {
    const portalSvc = new PortalAccessService({});
    portalSvc.authorizeStudentAccess = async () => ({
      student: {
        id: "stu-greatness",
        tenantId: "ten-soat",
        schoolId: "sch-soat",
      },
      config: {
        allowStudentFinancials: true,
      },
    });

    const data = await portalSvc.getStudentFinance("usr-stu-greatness", "sch-soat");
    assert.equal(capturedRefundWhere.tenantId, "ten-soat");
    assert.equal(capturedRefundWhere.schoolId, "sch-soat");
    assert.equal(capturedRefundWhere.status, "DISBURSED");
    assert.equal(capturedRefundWhere.payment.studentId, "stu-greatness");
    assert.equal(data.refunds.length, 1);
    assert.equal(data.refunds[0].refundNumber, "RFD-2026-000002");
    assert.equal(data.refunds[0].amount, 10000);
  } finally {
    db.finInvoice.findMany = origInvoiceFindMany;
    db.finRefund.findMany = origRefundFindMany;
  }
});
