import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { FinanceLedgerController } from "./controllers/finance-ledger.controller.js";
import { FinanceFeeStructureController } from "./controllers/finance-fee-structure.controller.js";
import { FinanceBillingRunController } from "./controllers/finance-billing-run.controller.js";
import { FinanceInvoiceController } from "./controllers/finance-invoice.controller.js";
import { FinanceRepository } from "./repositories/finance.repository.js";
import { BillingRunsRepository } from "./repositories/billing-runs.repository.js";
import { InvoicesRepository } from "./repositories/invoices.repository.js";
import { SequenceService } from "./services/sequence.service.js";
import { GeneralLedgerService } from "./services/general-ledger.service.js";
import { FeeStructureService } from "./services/fee-structure.service.js";
import { BillingEngineService } from "./services/billing-engine.service.js";
import { InvoiceService } from "./services/invoice.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [
    FinanceLedgerController,
    FinanceFeeStructureController,
    FinanceBillingRunController,
    FinanceInvoiceController,
  ],
  providers: [
    FinanceRepository,
    BillingRunsRepository,
    InvoicesRepository,
    SequenceService,
    GeneralLedgerService,
    FeeStructureService,
    BillingEngineService,
    InvoiceService,
  ],
  exports: [
    FinanceRepository,
    BillingRunsRepository,
    InvoicesRepository,
    SequenceService,
    GeneralLedgerService,
    FeeStructureService,
    BillingEngineService,
    InvoiceService,
  ],
})
export class FinanceModule {}
