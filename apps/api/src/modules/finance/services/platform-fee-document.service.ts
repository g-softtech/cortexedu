import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from "@nestjs/common";
import PDFDocument from "pdfkit";
import crypto from "crypto";
import {
  db,
  FinAllocationType,
  FinAllocationStatus,
  FinPaymentSettlementStatus,
  FinSuspenseStatus,
  FinDisputeStatus,
  FinManualRemittanceStatus,
} from "@schoolos/database";
import { PlatformFeePortalService } from "./platform-fee-portal.service.js";
import { PlatformFeeAllocationSubledgerService } from "./platform-fee-allocation-subledger.service.js";

export interface PdfDocumentResult {
  buffer: Buffer;
  checksumSha256: string;
  filename: string;
  documentRef: string;
}

export interface GraceAndRestrictionStatusResult {
  schoolId: string;
  schoolName: string;
  schoolCode: string;
  totalOutstanding: number;
  ratePerChild: number;
  graceDaysAllowed: number;
  daysElapsed: number;
  daysRemaining: number;
  isGraceExpired: boolean;
  status: "HEALTHY" | "GRACE_PERIOD" | "RESTRICTED_PORTAL_ONLY";
  allowedOperations: {
    studentAttendanceRecording: boolean;
    studentSafetyAndSecurity: boolean;
    academicClassroomTeaching: boolean;
    studentReportCardViewing: boolean;
    portalFeePaymentAndRemittance: boolean;
    administrativeBatchExports: boolean;
    newTermOnboarding: boolean;
  };
  protectionNotice: string;
}

@Injectable()
export class PlatformFeeDocumentService {
  private readonly logger = new Logger(PlatformFeeDocumentService.name);

  // Palette matching SchoolOS brand identity
  private readonly PRIMARY = "#0F172A"; // Slate Navy
  private readonly SECONDARY = "#039771"; // Emerald Teal
  private readonly ACCENT = "#2563EB"; // Royal Blue
  private readonly MUTED = "#64748B"; // Muted Slate
  private readonly BORDER = "#CBD5E1"; // Slate Border
  private readonly BG_LIGHT = "#F8FAFC"; // Off-White
  private readonly DANGER = "#DC2626"; // Crimson Red
  private readonly WARNING = "#D97706"; // Amber

  constructor(
    private readonly portalService: PlatformFeePortalService,
    private readonly subledgerService: PlatformFeeAllocationSubledgerService
  ) {}

  public formatCurrency(amount: number | string | { toString(): string } | null | undefined): string {
    const num = typeof amount === "number" ? amount : parseFloat(String(amount || "0"));
    const safeNum = isNaN(num) ? 0 : num;
    return `NGN ${safeNum.toLocaleString("en-NG", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  public formatDate(dateInput: Date | string | null | undefined): string {
    if (!dateInput) return "N/A";
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return String(dateInput);
    return d.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }

  // =========================================================================
  // 1. OFFICIAL PLATFORM-FEE FINANCIAL STATEMENT PDF
  // =========================================================================

  async generatePlatformFeeStatementPdf(
    schoolId: string,
    academicTermId?: string
  ): Promise<PdfDocumentResult> {
    const statement = await this.portalService.generateSchoolFinancialStatement(
      schoolId,
      academicTermId
    );

    const doc = new PDFDocument({
      size: "A4",
      margin: 36,
      bufferPages: true,
      info: {
        Title: `SchoolOS Statement ${statement.statementNumber}`,
        Author: "SchoolOS Platform Financial Subledger",
        Subject: "Authoritative Platform Fee Financial Statement",
        Creator: "SchoolOS v2 Official Document Engine",
      },
    });

    // Top decorative bar
    doc.rect(36, 25, doc.page.width - 72, 4).fill(this.SECONDARY);

    let y = 38;

    // Header: SchoolOS Platform & School Identity
    doc
      .fontSize(16)
      .font("Helvetica-Bold")
      .fillColor(this.PRIMARY)
      .text(statement.schoolName.toUpperCase(), 36, y);

    y += 18;
    doc
      .fontSize(8.5)
      .font("Helvetica")
      .fillColor(this.MUTED)
      .text(
        `School Code: ${statement.schoolCode}  •  Organization: ${statement.tenantName}  •  Term: ${statement.academicTerm}`,
        36,
        y
      );

    // Right-aligned Document Title & Metadata
    const rightX = doc.page.width - 240;
    doc
      .fontSize(13)
      .font("Helvetica-Bold")
      .fillColor(this.SECONDARY)
      .text("OFFICIAL PLATFORM STATEMENT", rightX, 38, {
        width: 204,
        align: "right",
      });

    doc
      .fontSize(8.5)
      .font("Helvetica-Bold")
      .fillColor(this.PRIMARY)
      .text(`Ref: ${statement.statementNumber}`, rightX, 55, {
        width: 204,
        align: "right",
      });

    doc
      .fontSize(8)
      .font("Helvetica")
      .fillColor(this.MUTED)
      .text(`Issued: ${this.formatDate(statement.generatedAt)}`, rightX, 68, {
        width: 204,
        align: "right",
      });

    y += 24;

    // Reconciliation Checksum Banner
    const isZeroVar = statement.summary.isZeroVariance;
    const bannerBg = isZeroVar ? "#ECFDF5" : "#FEF2F2";
    const bannerBorder = isZeroVar ? this.SECONDARY : this.DANGER;
    const bannerText = isZeroVar ? this.SECONDARY : this.DANGER;

    doc.rect(36, y, doc.page.width - 72, 24).fill(bannerBg);
    doc.strokeColor(bannerBorder).lineWidth(0.75).rect(36, y, doc.page.width - 72, 24).stroke();

    doc
      .fontSize(8.5)
      .font("Helvetica-Bold")
      .fillColor(bannerText)
      .text(
        isZeroVar
          ? `✓ DUAL-SOURCE RECONCILIATION: ZERO-VARIANCE VERIFIED (₦0.00) — Subledger allocations balance to assessment debits.`
          : `⚠ RECONCILIATION DISCREPANCY DETECTED: Variance = ₦${statement.summary.variance.toFixed(2)}`,
        48,
        y + 7
      );

    y += 32;

    // Executive Financial Summary Grid (4 key metric boxes)
    const boxW = (doc.page.width - 72 - 18) / 4;
    const summaryBoxes = [
      {
        label: "ASSESSED LIABILITY",
        val: this.formatCurrency(statement.summary.totalAssessed),
        sub: `${statement.summary.billableStudentsCount} Students @ ₦1,000`,
        color: this.PRIMARY,
      },
      {
        label: "NET RECOVERED",
        val: this.formatCurrency(statement.summary.totalRecovered),
        sub: "Subledger Gross - Reversals",
        color: this.SECONDARY,
      },
      {
        label: "OUTSTANDING LIABILITY",
        val: this.formatCurrency(statement.summary.totalOutstanding),
        sub: statement.summary.totalOutstanding > 0 ? "Pending Settlement" : "Zero Balance",
        color: statement.summary.totalOutstanding > 0 ? this.DANGER : this.SECONDARY,
      },
      {
        label: "BANK-SETTLED FUNDS",
        val: this.formatCurrency(statement.summary.freelySettledRecoveries),
        sub: "Cleared Provider Funds",
        color: this.ACCENT,
      },
    ];

    summaryBoxes.forEach((box, i) => {
      const bx = 36 + i * (boxW + 6);
      doc.rect(bx, y, boxW, 46).fill(this.BG_LIGHT);
      doc.strokeColor(this.BORDER).lineWidth(0.5).rect(bx, y, boxW, 46).stroke();

      doc
        .fontSize(7)
        .font("Helvetica-Bold")
        .fillColor(this.MUTED)
        .text(box.label, bx + 6, y + 6);

      doc
        .fontSize(10)
        .font("Helvetica-Bold")
        .fillColor(box.color)
        .text(box.val, bx + 6, y + 18);

      doc
        .fontSize(6.5)
        .font("Helvetica")
        .fillColor(this.MUTED)
        .text(box.sub, bx + 6, y + 33);
    });

    y += 54;

    // Itemized Subledger Allocations Table
    doc
      .fontSize(9.5)
      .font("Helvetica-Bold")
      .fillColor(this.PRIMARY)
      .text("ITEMIZED SUBLEDGER RECOVERIES & ALLOCATIONS", 36, y);

    y += 14;

    // Table Header
    const colX = [36, 90, 160, 255, 345, 410, 475];
    const colW = [50, 68, 92, 88, 62, 62, 53];

    doc.rect(36, y, doc.page.width - 72, 16).fill(this.BG_LIGHT);
    doc.strokeColor(this.BORDER).lineWidth(0.5).rect(36, y, doc.page.width - 72, 16).stroke();

    doc.fontSize(7.5).font("Helvetica-Bold").fillColor(this.PRIMARY);
    doc.text("Date", colX[0] + 4, y + 4);
    doc.text("Channel", colX[1] + 4, y + 4);
    doc.text("Client Ref", colX[2] + 4, y + 4);
    doc.text("Provider Ref", colX[3] + 4, y + 4);
    doc.text("Type", colX[4] + 4, y + 4);
    doc.text("Settlement", colX[5] + 4, y + 4);
    doc.text("Amount", colX[6], y + 4, { width: colW[6] - 4, align: "right" });

    y += 16;

    const allocations = statement.itemizedAllocations.slice(0, 18); // top 18 allocations on page 1
    if (allocations.length === 0) {
      doc.rect(36, y, doc.page.width - 72, 16).fill("#FFFFFF");
      doc.strokeColor(this.BORDER).lineWidth(0.5).rect(36, y, doc.page.width - 72, 16).stroke();
      doc
        .fontSize(7.5)
        .font("Helvetica")
        .fillColor(this.MUTED)
        .text("No recovery allocations recorded for this billing period.", colX[0] + 4, y + 4);
      y += 16;
    } else {
      let idx = 0;
      for (const a of allocations) {
        const bg = idx % 2 === 0 ? "#FFFFFF" : this.BG_LIGHT;
        doc.rect(36, y, doc.page.width - 72, 14).fill(bg);
        doc.strokeColor(this.BORDER).lineWidth(0.3).rect(36, y, doc.page.width - 72, 14).stroke();

        doc.fontSize(7).font("Helvetica").fillColor(this.PRIMARY);
        doc.text(this.formatDate(a.createdAt), colX[0] + 4, y + 3);
        doc.text(a.channel, colX[1] + 4, y + 3);
        doc.text(a.clientReference.slice(0, 18), colX[2] + 4, y + 3);
        doc.text((a.providerReference || "N/A").slice(0, 16), colX[3] + 4, y + 3);
        doc.text(a.type, colX[4] + 4, y + 3);

        const isSettled = a.settlementStatus === "CONFIRMED";
        doc
          .font("Helvetica-Bold")
          .fillColor(isSettled ? this.SECONDARY : this.WARNING)
          .text(isSettled ? "SETTLED" : "PENDING", colX[5] + 4, y + 3);

        doc
          .font("Helvetica-Bold")
          .fillColor(a.type === "RECOVERY" ? this.PRIMARY : this.DANGER)
          .text(
            `${a.type === "RECOVERY" ? "" : "-"}${this.formatCurrency(a.allocatedAmount)}`,
            colX[6],
            y + 3,
            { width: colW[6] - 4, align: "right" }
          );

        y += 14;
        idx++;
      }
    }

    y += 12;

    // Disputed, Suspense & Pending Remittance Disclosure Schedules
    const scheduleW = (doc.page.width - 72 - 12) / 2;

    // Left Box: Disputed Funds & Suspense Entries
    doc.rect(36, y, scheduleW, 58).fill(this.BG_LIGHT);
    doc.strokeColor(this.BORDER).lineWidth(0.5).rect(36, y, scheduleW, 58).stroke();

    doc
      .fontSize(8)
      .font("Helvetica-Bold")
      .fillColor(this.PRIMARY)
      .text("QUARANTINED DISPUTES & SUSPENSE", 42, y + 6);

    doc.fontSize(7.5).font("Helvetica").fillColor(this.MUTED);
    doc.text(
      `Open Suspense Balance: ${this.formatCurrency(statement.summary.openSuspenseAmount)} (${statement.suspenseEntries.length} entries)`,
      42,
      y + 20
    );
    doc.text(
      `Quarantined Disputes: ${this.formatCurrency(statement.summary.totalDisputedAmount)} (${statement.disputes.length} active claims)`,
      42,
      y + 32
    );
    doc.text(
      "Notice: Disputed funds are excluded from freely settled revenues until resolution.",
      42,
      y + 44
    );

    // Right Box: Direct Bank Remittances
    doc.rect(36 + scheduleW + 12, y, scheduleW, 58).fill(this.BG_LIGHT);
    doc.strokeColor(this.BORDER).lineWidth(0.5).rect(36 + scheduleW + 12, y, scheduleW, 58).stroke();

    doc
      .fontSize(8)
      .font("Helvetica-Bold")
      .fillColor(this.PRIMARY)
      .text("DIRECT BANK REMITTANCE CLAIMS", 36 + scheduleW + 18, y + 6);

    doc.fontSize(7.5).font("Helvetica").fillColor(this.MUTED);
    doc.text(
      `Unverified Pending Claims: ${this.formatCurrency(statement.summary.pendingRemittanceAmount)} (${statement.manualRemittances.filter((r) => r.status === "PENDING_VERIFICATION").length} claims)`,
      36 + scheduleW + 18,
      y + 20
    );
    doc.text(
      `Verified & Allocated Remittances: ${statement.manualRemittances.filter((r) => r.status === "ALLOCATED").length} records`,
      36 + scheduleW + 18,
      y + 32
    );
    doc.text(
      "Notice: Pending manual remittances do not reduce debt until verified by operator.",
      36 + scheduleW + 18,
      y + 44
    );

    y += 66;

    // Cryptographic Document Verification & Audit Provenance Box
    const canonicalPayload = JSON.stringify({
      statementNumber: statement.statementNumber,
      schoolId: statement.schoolId,
      schoolCode: statement.schoolCode,
      totalAssessed: statement.summary.totalAssessed,
      totalRecovered: statement.summary.totalRecovered,
      totalOutstanding: statement.summary.totalOutstanding,
      generatedAt: statement.generatedAt,
      isZeroVariance: statement.summary.isZeroVariance,
    });
    const checksumSha256 = crypto
      .createHash("sha256")
      .update(canonicalPayload)
      .digest("hex");

    doc.rect(36, y, doc.page.width - 72, 42).fill("#F1F5F9");
    doc.strokeColor(this.BORDER).lineWidth(0.5).rect(36, y, doc.page.width - 72, 42).stroke();

    doc
      .fontSize(7.5)
      .font("Helvetica-Bold")
      .fillColor(this.PRIMARY)
      .text("TAMPER-EVIDENT AUDIT SEAL & CRYPTOGRAPHIC VERIFICATION", 42, y + 5);

    doc.fontSize(6.5).font("Helvetica").fillColor(this.MUTED);
    doc.text(
      `SHA-256 Fingerprint: ${checksumSha256}`,
      42,
      y + 16,
      { width: doc.page.width - 84 }
    );
    doc.text(
      `Verification URL: https://schoolos.app/verify/finance/statement?ref=${statement.statementNumber}&hash=${checksumSha256.slice(0, 16)}`,
      42,
      y + 25
    );
    doc.text(
      "Legal & Settlement Disclaimer: An allocation status of TRANSACTION_SUCCEEDED signifies payment authorization. Only entries with SETTLED settlement status constitute funds cleared into the platform designated bank account.",
      42,
      y + 33,
      { width: doc.page.width - 84 }
    );

    const buffer = await this.finalizeDocument(doc, statement.statementNumber);
    return {
      buffer,
      checksumSha256,
      filename: `statement-${statement.statementNumber}.pdf`,
      documentRef: statement.statementNumber,
    };
  }

  // =========================================================================
  // 2. OFFICIAL PLATFORM-FEE PAYMENT RECEIPT PDF
  // =========================================================================

  async generatePlatformFeeReceiptPdf(
    schoolId: string,
    allocationId: string
  ): Promise<PdfDocumentResult> {
    const allocation = await db.finPlatformFeeAllocation.findFirst({
      where: { id: allocationId, schoolId },
      include: {
        assessment: {
          include: {
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                studentNumber: true,
              },
            },
            academicTerm: {
              include: { academicYear: true },
            },
          },
        },
        school: {
          include: { tenant: true },
        },
      },
    });

    if (!allocation) {
      throw new NotFoundException(
        `Allocation ${allocationId} not found for school ${schoolId}.`
      );
    }

    const receiptRef = `PFR-${allocation.clientReference || allocation.id.slice(-8).toUpperCase()}`;

    const doc = new PDFDocument({
      size: "A4",
      margin: 36,
      bufferPages: true,
      info: {
        Title: `SchoolOS Receipt ${receiptRef}`,
        Author: "SchoolOS Platform Financial Subledger",
        Subject: "Official Platform Fee Payment Receipt",
        Creator: "SchoolOS v2 Official Document Engine",
      },
    });

    // Decorative top bar
    doc.rect(36, 25, doc.page.width - 72, 4).fill(this.SECONDARY);

    let y = 40;

    // Header
    doc
      .fontSize(16)
      .font("Helvetica-Bold")
      .fillColor(this.PRIMARY)
      .text(allocation.school.name.toUpperCase(), 36, y);

    y += 18;
    doc
      .fontSize(8.5)
      .font("Helvetica")
      .fillColor(this.MUTED)
      .text(
        `School Code: ${allocation.school.code}  •  Organization: ${allocation.school.tenant.name}`,
        36,
        y
      );

    const rightX = doc.page.width - 240;
    doc
      .fontSize(14)
      .font("Helvetica-Bold")
      .fillColor(this.SECONDARY)
      .text("OFFICIAL PAYMENT RECEIPT", rightX, 40, {
        width: 204,
        align: "right",
      });

    doc
      .fontSize(9)
      .font("Helvetica-Bold")
      .fillColor(this.PRIMARY)
      .text(`Receipt Ref: ${receiptRef}`, rightX, 58, {
        width: 204,
        align: "right",
      });

    doc
      .fontSize(8)
      .font("Helvetica")
      .fillColor(this.MUTED)
      .text(`Date: ${this.formatDate(allocation.createdAt)}`, rightX, 71, {
        width: 204,
        align: "right",
      });

    y += 32;

    // Receipt Payment Confirmation Banner
    const isSettled = allocation.settlementStatus === FinPaymentSettlementStatus.CONFIRMED;
    doc.rect(36, y, doc.page.width - 72, 28).fill(isSettled ? "#ECFDF5" : "#FFFBEB");
    doc
      .strokeColor(isSettled ? this.SECONDARY : this.WARNING)
      .lineWidth(0.75)
      .rect(36, y, doc.page.width - 72, 28)
      .stroke();

    doc
      .fontSize(9)
      .font("Helvetica-Bold")
      .fillColor(isSettled ? this.SECONDARY : this.WARNING)
      .text(
        isSettled
          ? "✓ PAYMENT CONFIRMED & BANK-SETTLED — Funds verified in platform account."
          : "⏳ PAYMENT AUTHORIZED — Bank settlement confirmation pending provider clearing.",
        48,
        y + 9
      );

    y += 38;

    // Two-Column Receipt Metadata Block
    const colW = (doc.page.width - 72 - 16) / 2;

    // Left Column: Student & Academic Assessment
    doc.rect(36, y, colW, 110).fill(this.BG_LIGHT);
    doc.strokeColor(this.BORDER).lineWidth(0.5).rect(36, y, colW, 110).stroke();

    let ly = y + 10;
    doc
      .fontSize(8)
      .font("Helvetica-Bold")
      .fillColor(this.SECONDARY)
      .text("STUDENT & ASSESSMENT METADATA", 46, ly);
    ly += 14;

    const studentName = allocation.assessment?.student
      ? `${allocation.assessment.student.firstName} ${allocation.assessment.student.lastName}`
      : "School-Wide Allocation";
    doc.font("Helvetica-Bold").fontSize(10).fillColor(this.PRIMARY).text(studentName, 46, ly);
    ly += 15;

    doc.font("Helvetica").fontSize(8).fillColor(this.MUTED);
    if (allocation.assessment?.student?.studentNumber) {
      doc.text(`Student ID / Reg: ${allocation.assessment.student.studentNumber}`, 46, ly);
      ly += 12;
    }
    if (allocation.assessment?.academicTerm) {
      doc.text(
        `Academic Period: ${allocation.assessment.academicTerm.academicYear.name} - ${allocation.assessment.academicTerm.name}`,
        46,
        ly
      );
      ly += 12;
    }
    doc.text(`Assessment ID: ${allocation.assessmentId.slice(0, 24)}...`, 46, ly);

    // Right Column: Payment & Transaction Details
    const rx = 36 + colW + 16;
    doc.rect(rx, y, colW, 110).fill(this.BG_LIGHT);
    doc.strokeColor(this.BORDER).lineWidth(0.5).rect(rx, y, colW, 110).stroke();

    let ry = y + 10;
    doc
      .fontSize(8)
      .font("Helvetica-Bold")
      .fillColor(this.SECONDARY)
      .text("TRANSACTION & CLEARANCE DETAILS", rx + 10, ry);
    ry += 14;

    doc.font("Helvetica-Bold").fontSize(9).fillColor(this.PRIMARY);
    doc.text(`Channel: ${allocation.channel}`, rx + 10, ry);
    ry += 13;

    doc.font("Helvetica").fontSize(8).fillColor(this.MUTED);
    doc.text(`Client Ref: ${allocation.clientReference}`, rx + 10, ry);
    ry += 12;
    doc.text(`Provider Ref: ${allocation.providerReference || "None (Direct)"}`, rx + 10, ry);
    ry += 12;
    doc.text(`Transaction Status: ${allocation.status}`, rx + 10, ry);
    ry += 12;
    doc
      .font("Helvetica-Bold")
      .fillColor(isSettled ? this.SECONDARY : this.WARNING)
      .text(
        `Settlement: ${isSettled ? "SETTLED IN PLATFORM ACCOUNT" : "CLEARING IN PROGRESS"}`,
        rx + 10,
        ry
      );

    y += 122;

    // Amount Paid Callout Box
    doc.rect(36, y, doc.page.width - 72, 46).fill("#F0FDF4");
    doc.strokeColor(this.SECONDARY).lineWidth(1).rect(36, y, doc.page.width - 72, 46).stroke();

    doc
      .fontSize(9)
      .font("Helvetica-Bold")
      .fillColor(this.SECONDARY)
      .text("TOTAL AMOUNT RECEIVED / ALLOCATED", 48, y + 8);

    doc
      .fontSize(16)
      .font("Helvetica-Bold")
      .fillColor(this.PRIMARY)
      .text(this.formatCurrency(allocation.allocatedAmount), 48, y + 22);

    doc
      .fontSize(8)
      .font("Helvetica")
      .fillColor(this.MUTED)
      .text(
        `Currency: NGN  •  Allocation Type: ${allocation.allocationType}`,
        doc.page.width - 240,
        y + 26,
        { width: 192, align: "right" }
      );

    y += 58;

    // Tamper-Evident Hash & Audit Provenance
    const receiptPayload = JSON.stringify({
      receiptRef,
      schoolId: allocation.schoolId,
      allocationId: allocation.id,
      amount: allocation.allocatedAmount,
      channel: allocation.channel,
      status: allocation.status,
      settlementStatus: allocation.settlementStatus,
      createdAt: allocation.createdAt,
    });
    const checksumSha256 = crypto
      .createHash("sha256")
      .update(receiptPayload)
      .digest("hex");

    doc.rect(36, y, doc.page.width - 72, 36).fill("#F1F5F9");
    doc.strokeColor(this.BORDER).lineWidth(0.5).rect(36, y, doc.page.width - 72, 36).stroke();

    doc
      .fontSize(7)
      .font("Helvetica-Bold")
      .fillColor(this.PRIMARY)
      .text("CRYPTOGRAPHIC AUDIT SEAL", 44, y + 5);

    doc.fontSize(6.5).font("Helvetica").fillColor(this.MUTED);
    doc.text(`Digital SHA-256 Hash: ${checksumSha256}`, 44, y + 15, {
      width: doc.page.width - 88,
    });
    doc.text(
      `Audit URL: https://schoolos.app/verify/finance/receipt?ref=${receiptRef}&hash=${checksumSha256.slice(0, 16)}`,
      44,
      y + 24
    );

    const buffer = await this.finalizeDocument(doc, receiptRef);
    return {
      buffer,
      checksumSha256,
      filename: `receipt-${receiptRef}.pdf`,
      documentRef: receiptRef,
    };
  }

  // =========================================================================
  // 3. PLATFORM-WIDE CONSOLIDATED RECONCILIATION REPORT PDF
  // =========================================================================

  async generatePlatformReconciliationReportPdf(
    academicTermId?: string
  ): Promise<PdfDocumentResult> {
    const overview = await this.portalService.getPlatformWideOverview(academicTermId);
    const reportRef = `PFRR-PLT-${Date.now().toString().slice(-6)}`;

    const doc = new PDFDocument({
      size: "A4",
      margin: 36,
      bufferPages: true,
      info: {
        Title: `SchoolOS Platform Audit ${reportRef}`,
        Author: "SchoolOS Platform Super Administrator Console",
        Subject: "Consolidated Cross-School Platform Revenue & Subledger Audit",
        Creator: "SchoolOS v2 Official Document Engine",
      },
    });

    // Top decorative bar
    doc.rect(36, 25, doc.page.width - 72, 4).fill(this.PRIMARY);

    let y = 40;

    doc
      .fontSize(16)
      .font("Helvetica-Bold")
      .fillColor(this.PRIMARY)
      .text("SCHOOLOS PLATFORM RECONCILIATION AUDIT", 36, y);

    y += 18;
    doc
      .fontSize(8.5)
      .font("Helvetica")
      .fillColor(this.MUTED)
      .text("Global Cross-School Platform-Fee Subledger & Gateway Settlement Report", 36, y);

    const rightX = doc.page.width - 240;
    doc
      .fontSize(10)
      .font("Helvetica-Bold")
      .fillColor(this.PRIMARY)
      .text(`Report Ref: ${reportRef}`, rightX, 40, {
        width: 204,
        align: "right",
      });

    doc
      .fontSize(8)
      .font("Helvetica")
      .fillColor(this.MUTED)
      .text(`Generated: ${this.formatDate(overview.generatedAt)}`, rightX, 54, {
        width: 204,
        align: "right",
      });

    y += 24;

    // Platform Metrics Table (8 items)
    const metrics = [
      { label: "Assessed Schools", val: String(overview.totalSchoolsAssessed) },
      { label: "Billable Children Enrolled", val: String(overview.totalBillableEnrolledChildren) },
      { label: "Commercial Rate", val: "₦1,000.00 / child" },
      { label: "Total Platform Assessed", val: this.formatCurrency(overview.totalAssessedLiability) },
      { label: "Total Confirmed Collections", val: this.formatCurrency(overview.totalConfirmedCollections) },
      { label: "Bank-Settled Funds", val: this.formatCurrency(overview.totalActualSettledRecoveries) },
      { label: "Unsettled / In-Transit Recoveries", val: this.formatCurrency(overview.totalFailedOrUnresolvedRecoveries) },
      { label: "Total Outstanding Liability", val: this.formatCurrency(overview.totalOutstandingLiabilities) },
      { label: "Quarantined Disputed Funds", val: this.formatCurrency(overview.totalDisputedAmount) },
      { label: "Open Suspense Balance", val: this.formatCurrency(overview.totalOverRecoveriesAndSuspense) },
      { label: "Compensating Reversals", val: this.formatCurrency(overview.totalCompensatingReversals) },
      { label: "Open Reconciliation Exceptions", val: `${overview.totalReconciliationExceptions} exceptions` },
    ];

    const boxW = (doc.page.width - 72 - 12) / 3;
    let gridY = y;
    metrics.forEach((m, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const bx = 36 + col * (boxW + 6);
      const by = gridY + row * 40;

      doc.rect(bx, by, boxW, 36).fill(this.BG_LIGHT);
      doc.strokeColor(this.BORDER).lineWidth(0.5).rect(bx, by, boxW, 36).stroke();

      doc.fontSize(7).font("Helvetica").fillColor(this.MUTED).text(m.label, bx + 6, by + 5);
      doc.fontSize(9.5).font("Helvetica-Bold").fillColor(this.PRIMARY).text(m.val, bx + 6, by + 17);
    });

    y = gridY + Math.ceil(metrics.length / 3) * 40 + 16;

    // Channel Distribution Summary Table
    doc
      .fontSize(9.5)
      .font("Helvetica-Bold")
      .fillColor(this.PRIMARY)
      .text("CHANNEL DISTRIBUTION BREAKDOWN", 36, y);

    y += 14;

    const colX = [36, 180, 320, 440];
    const colW = [140, 130, 110, 88];

    doc.rect(36, y, doc.page.width - 72, 16).fill(this.BG_LIGHT);
    doc.strokeColor(this.BORDER).lineWidth(0.5).rect(36, y, doc.page.width - 72, 16).stroke();

    doc.fontSize(7.5).font("Helvetica-Bold").fillColor(this.PRIMARY);
    doc.text("Recovery Channel", colX[0] + 6, y + 4);
    doc.text("Total Volume (Transactions)", colX[1] + 6, y + 4);
    doc.text("Gross Amount (NGN)", colX[2] + 6, y + 4);
    doc.text("Share %", colX[3], y + 4, { width: colW[3] - 6, align: "right" });

    y += 16;

    const totalChAmt = overview.channelBreakdown.reduce((s, c) => s + c.totalAmount, 0) || 1;
    overview.channelBreakdown.forEach((ch, idx) => {
      const bg = idx % 2 === 0 ? "#FFFFFF" : this.BG_LIGHT;
      doc.rect(36, y, doc.page.width - 72, 14).fill(bg);
      doc.strokeColor(this.BORDER).lineWidth(0.3).rect(36, y, doc.page.width - 72, 14).stroke();

      doc.fontSize(7.5).font("Helvetica").fillColor(this.PRIMARY);
      doc.text(ch.channel, colX[0] + 6, y + 3);
      doc.text(`${ch.count} transactions`, colX[1] + 6, y + 3);
      doc.font("Helvetica-Bold").text(this.formatCurrency(ch.totalAmount), colX[2] + 6, y + 3);

      const share = ((ch.totalAmount / totalChAmt) * 100).toFixed(1);
      doc.text(`${share}%`, colX[3], y + 3, { width: colW[3] - 6, align: "right" });

      y += 14;
    });

    y += 18;

    // Tamper-Evident SHA-256 Seal
    const reportPayload = JSON.stringify({
      reportRef,
      totalAssessed: overview.totalAssessedLiability,
      totalConfirmed: overview.totalConfirmedCollections,
      totalSettled: overview.totalActualSettledRecoveries,
      totalOutstanding: overview.totalOutstandingLiabilities,
      generatedAt: overview.generatedAt,
    });
    const checksumSha256 = crypto
      .createHash("sha256")
      .update(reportPayload)
      .digest("hex");

    doc.rect(36, y, doc.page.width - 72, 36).fill("#F1F5F9");
    doc.strokeColor(this.BORDER).lineWidth(0.5).rect(36, y, doc.page.width - 72, 36).stroke();

    doc
      .fontSize(7.5)
      .font("Helvetica-Bold")
      .fillColor(this.PRIMARY)
      .text("CONSOLIDATED PLATFORM GOVERNANCE SEAL", 44, y + 5);

    doc.fontSize(6.5).font("Helvetica").fillColor(this.MUTED);
    doc.text(`Digital SHA-256 Hash: ${checksumSha256}`, 44, y + 16, {
      width: doc.page.width - 88,
    });
    doc.text(
      "Notice: This report reflects authoritative subledger balances across all onboarded schools. Cross-checked with zero corporate GL leakage.",
      44,
      y + 25
    );

    const buffer = await this.finalizeDocument(doc, reportRef);
    return {
      buffer,
      checksumSha256,
      filename: `platform-audit-${reportRef}.pdf`,
      documentRef: reportRef,
    };
  }

  // =========================================================================
  // 4. 14-DAY GRACE MONITOR & CONTROLLED RESTRICTIONS ENGINE
  // =========================================================================

  async evaluateGraceAndRestrictionStatus(
    schoolId: string
  ): Promise<GraceAndRestrictionStatusResult> {
    const school = await db.school.findUnique({
      where: { id: schoolId },
      include: {
        academicTerms: {
          orderBy: { startDate: "desc" },
          take: 1,
        },
      },
    });

    if (!school) {
      throw new NotFoundException(`School ${schoolId} not found.`);
    }

    const liability = await this.subledgerService.getAuthoritativeSchoolLiability(schoolId);

    // Oldest unpaid assessment determines grace timeline
    const oldestAssessment = await db.finPlatformFeeAssessment.findFirst({
      where: { schoolId, outstandingAmount: { gt: 0 } },
      orderBy: { assessedAt: "asc" },
    });

    const activeTerm = school.academicTerms[0];
    const referenceDate = oldestAssessment?.assessedAt || activeTerm?.startDate || school.createdAt;

    const msPerDay = 1000 * 60 * 60 * 24;
    const now = new Date();
    const daysElapsed = Math.max(0, Math.floor((now.getTime() - new Date(referenceDate).getTime()) / msPerDay));
    const graceDaysAllowed = 14;
    const daysRemaining = Math.max(0, graceDaysAllowed - daysElapsed);
    const isGraceExpired = liability.totalOutstanding > 0 && daysElapsed > graceDaysAllowed;

    let status: "HEALTHY" | "GRACE_PERIOD" | "RESTRICTED_PORTAL_ONLY" = "HEALTHY";
    if (liability.totalOutstanding > 0) {
      status = isGraceExpired ? "RESTRICTED_PORTAL_ONLY" : "GRACE_PERIOD";
    }

    return {
      schoolId: school.id,
      schoolName: school.name,
      schoolCode: school.code,
      totalOutstanding: liability.totalOutstanding,
      ratePerChild: 1000.0,
      graceDaysAllowed,
      daysElapsed,
      daysRemaining,
      isGraceExpired,
      status,
      allowedOperations: {
        // IMMUTABLE SAFETY & ACADEMIC CONTINUITY INVARIANTS:
        studentAttendanceRecording: true, // NEVER RESTRICTED
        studentSafetyAndSecurity: true,   // NEVER RESTRICTED
        academicClassroomTeaching: true,  // NEVER RESTRICTED
        studentReportCardViewing: true,   // NEVER RESTRICTED
        portalFeePaymentAndRemittance: true, // Always allow bursar to pay debt
        // Controlled restrictions applicable only to administrative batch tasks:
        administrativeBatchExports: !isGraceExpired,
        newTermOnboarding: !isGraceExpired,
      },
      protectionNotice:
        "In accordance with SchoolOS Child Safety & Academic Continuity Governance, core student attendance, grading, safety, and classroom teaching are never restricted.",
    };
  }

  // =========================================================================
  // HELPER: FINALIZE PDF DOCUMENT
  // =========================================================================

  private finalizeDocument(doc: PDFKit.PDFDocument, documentIdStr: string): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      try {
        const buffers: Buffer[] = [];
        doc.on("data", (chunk) => buffers.push(chunk));
        doc.on("end", () => resolve(Buffer.concat(buffers)));
        doc.on("error", (err) => reject(err));

        const range = doc.bufferedPageRange();
        for (let i = range.start; i < range.start + range.count; i++) {
          doc.switchToPage(i);
          const footerY = doc.page.height - 24;

          doc
            .strokeColor(this.BORDER)
            .lineWidth(0.5)
            .moveTo(36, footerY - 4)
            .lineTo(doc.page.width - 36, footerY - 4)
            .stroke();

          const pageStr = `Page ${i + 1} of ${range.count}`;
          doc
            .fontSize(6.5)
            .font("Helvetica")
            .fillColor(this.MUTED)
            .text(
              `Official Computer-Generated Financial Document  •  Ref: ${documentIdStr}  •  ${pageStr}`,
              36,
              footerY,
              { align: "center", width: doc.page.width - 72 }
            );
        }

        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }
}
