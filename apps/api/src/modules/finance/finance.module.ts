import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { FinanceLedgerController } from "./controllers/finance-ledger.controller.js";
import { FinanceFeeStructureController } from "./controllers/finance-fee-structure.controller.js";
import { FinanceRepository } from "./repositories/finance.repository.js";
import { SequenceService } from "./services/sequence.service.js";
import { GeneralLedgerService } from "./services/general-ledger.service.js";
import { FeeStructureService } from "./services/fee-structure.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [FinanceLedgerController, FinanceFeeStructureController],
  providers: [
    FinanceRepository,
    SequenceService,
    GeneralLedgerService,
    FeeStructureService,
  ],
  exports: [
    FinanceRepository,
    SequenceService,
    GeneralLedgerService,
    FeeStructureService,
  ],
})
export class FinanceModule {}
