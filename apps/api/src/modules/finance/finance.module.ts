import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { FinanceLedgerController } from "./controllers/finance-ledger.controller.js";
import { FinanceFeeStructureController } from "./controllers/finance-fee-structure.controller.js";
import { FinanceBillingRunController } from "./controllers/finance-billing-run.controller.js";
import { FinanceInvoiceController } from "./controllers/finance-invoice.controller.js";
import { FinancePaymentController } from "./controllers/finance-payment.controller.js";
import { FinanceReceiptController } from "./controllers/finance-receipt.controller.js";
import { FinanceRepository } from "./repositories/finance.repository.js";
import { BillingRunsRepository } from "./repositories/billing-runs.repository.js";
import { InvoicesRepository } from "./repositories/invoices.repository.js";
import { PaymentsRepository } from "./repositories/payments.repository.js";
import { SequenceService } from "./services/sequence.service.js";
import { GeneralLedgerService } from "./services/general-ledger.service.js";
import { FeeStructureService } from "./services/fee-structure.service.js";
import { BillingEngineService } from "./services/billing-engine.service.js";
import { InvoiceService } from "./services/invoice.service.js";
import { PaymentsService } from "./services/payments.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [
    FinanceLedgerController,
    FinanceFeeStructureController,
    FinanceBillingRunController,
    FinanceInvoiceController,
    FinancePaymentController,
    FinanceReceiptController,
  ],
  providers: [
    FinanceRepository,
    BillingRunsRepository,
    InvoicesRepository,
    PaymentsRepository,
    SequenceService,
    GeneralLedgerService,
    FeeStructureService,
    BillingEngineService,
    InvoiceService,
    PaymentsService,
  ],
  exports: [
    FinanceRepository,
    BillingRunsRepository,
    InvoicesRepository,
    PaymentsRepository,
    SequenceService,
    GeneralLedgerService,
    FeeStructureService,
    BillingEngineService,
    InvoiceService,
    PaymentsService,
  ],
})
export class FinanceModule {}
