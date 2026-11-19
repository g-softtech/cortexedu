import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { FinanceLedgerController } from "./controllers/finance-ledger.controller.js";
import { FinanceFeeStructureController } from "./controllers/finance-fee-structure.controller.js";
import { FinanceBillingRunController } from "./controllers/finance-billing-run.controller.js";
import { FinanceInvoiceController } from "./controllers/finance-invoice.controller.js";
import { FinancePaymentController } from "./controllers/finance-payment.controller.js";
import { FinanceReceiptController } from "./controllers/finance-receipt.controller.js";
import { FinanceRefundController } from "./controllers/finance-refund.controller.js";
import { FinanceCreditNoteController } from "./controllers/finance-credit-note.controller.js";
import { FinanceReconciliationReportController } from "./controllers/finance-reconciliation-report.controller.js";
import { FinanceWalletController } from "./controllers/finance-wallet.controller.js";
import { FinanceCashierShiftController } from "./controllers/finance-cashier-shift.controller.js";
import { FinanceGatewayController } from "./controllers/finance-gateway.controller.js";
import { FinanceCommercialController } from "./controllers/finance-commercial.controller.js";
import { GuardianFinanceController } from "./controllers/guardian-finance.controller.js";
import { FinanceNotificationsController } from "./controllers/finance-notifications.controller.js";
import { FinancePaymentMethodController } from "./controllers/finance-payment-method.controller.js";
import { PlatformFeeAllocationController } from "./controllers/platform-fee-allocation.controller.js";
import { FinanceRepository } from "./repositories/finance.repository.js";
import { BillingRunsRepository } from "./repositories/billing-runs.repository.js";
import { InvoicesRepository } from "./repositories/invoices.repository.js";
import { PaymentsRepository } from "./repositories/payments.repository.js";
import { RefundsRepository } from "./repositories/refunds.repository.js";
import { CreditNotesRepository } from "./repositories/credit-notes.repository.js";
import { ReconciliationReportsRepository } from "./repositories/reconciliation-reports.repository.js";
import { WalletsRepository } from "./repositories/wallets.repository.js";
import { CashierShiftsRepository } from "./repositories/cashier-shifts.repository.js";
import { SequenceService } from "./services/sequence.service.js";
import { GeneralLedgerService } from "./services/general-ledger.service.js";
import { FeeStructureService } from "./services/fee-structure.service.js";
import { BillingEngineService } from "./services/billing-engine.service.js";
import { InvoiceService } from "./services/invoice.service.js";
import { PaymentsService } from "./services/payments.service.js";
import { RefundsService } from "./services/refunds.service.js";
import { CreditNotesService } from "./services/credit-notes.service.js";
import { ReconciliationReportsService } from "./services/reconciliation-reports.service.js";
import { WalletsService } from "./services/wallets.service.js";
import { CashierShiftsService } from "./services/cashier-shifts.service.js";
import { PaymentGatewayService } from "./services/payment-gateway.service.js";
import { PlatformCommercialService } from "./services/platform-commercial.service.js";
import { GuardianFinanceService } from "./services/guardian-finance.service.js";
import { FinanceNotificationsService } from "./services/finance-notifications.service.js";
import { FinanceNotificationSchedulerService } from "./services/finance-notification-scheduler.service.js";
import { FinancePdfEngineService } from "./services/finance-pdf-engine.service.js";
import { TokenEncryptionService } from "./services/token-encryption.service.js";
import { ProviderTokenizationAdapter } from "./adapters/provider-tokenization.adapter.js";
import { PaymentMethodRegistryService } from "./services/payment-method-registry.service.js";
import { PlatformFeeAllocationSubledgerService } from "./services/platform-fee-allocation-subledger.service.js";
import { PlatformFeeFallbackEngineService } from "./services/platform-fee-fallback-engine.service.js";
import { PlatformFeeSuspenseService } from "./services/platform-fee-suspense.service.js";
import { PlatformFeeDisputeService } from "./services/platform-fee-dispute.service.js";
import { ManualRemittanceService } from "./services/manual-remittance.service.js";
import { PlatformFeeSweeperService } from "./services/platform-fee-sweeper.service.js";
import { PlatformFeePortalService } from "./services/platform-fee-portal.service.js";
import { PlatformFeeDocumentService } from "./services/platform-fee-document.service.js";
import { PaymentAllocationHelperService } from "./services/payment-allocation-helper.service.js";
import { EmailAdapter } from "./notifications/adapters/email.adapter.js";
import { WhatsAppAdapter } from "./notifications/adapters/whatsapp.adapter.js";

@Module({
  imports: [IdentityModule],
  controllers: [
    FinanceLedgerController,
    FinanceFeeStructureController,
    FinanceBillingRunController,
    FinanceInvoiceController,
    FinancePaymentController,
    FinanceReceiptController,
    FinanceRefundController,
    FinanceCreditNoteController,
    FinanceReconciliationReportController,
    FinanceWalletController,
    FinanceCashierShiftController,
    FinanceGatewayController,
    FinanceCommercialController,
    GuardianFinanceController,
    FinanceNotificationsController,
    FinancePaymentMethodController,
    PlatformFeeAllocationController,
  ],
  providers: [
    FinanceRepository,
    BillingRunsRepository,
    InvoicesRepository,
    PaymentsRepository,
    RefundsRepository,
    CreditNotesRepository,
    ReconciliationReportsRepository,
    WalletsRepository,
    CashierShiftsRepository,
    SequenceService,
    GeneralLedgerService,
    FeeStructureService,
    BillingEngineService,
    InvoiceService,
    PaymentsService,
    RefundsService,
    CreditNotesService,
    ReconciliationReportsService,
    WalletsService,
    CashierShiftsService,
    PaymentGatewayService,
    PlatformCommercialService,
    GuardianFinanceService,
    EmailAdapter,
    WhatsAppAdapter,
    FinanceNotificationsService,
    FinanceNotificationSchedulerService,
    FinancePdfEngineService,
    TokenEncryptionService,
    ProviderTokenizationAdapter,
    PaymentMethodRegistryService,
    PlatformFeeAllocationSubledgerService,
    PlatformFeeFallbackEngineService,
    PlatformFeeSuspenseService,
    PlatformFeeDisputeService,
    ManualRemittanceService,
    PlatformFeeSweeperService,
    PlatformFeePortalService,
    PlatformFeeDocumentService,
    PaymentAllocationHelperService,
  ],
  exports: [
    FinanceRepository,
    BillingRunsRepository,
    InvoicesRepository,
    PaymentsRepository,
    RefundsRepository,
    CreditNotesRepository,
    ReconciliationReportsRepository,
    WalletsRepository,
    CashierShiftsRepository,
    SequenceService,
    GeneralLedgerService,
    FeeStructureService,
    BillingEngineService,
    InvoiceService,
    PaymentsService,
    RefundsService,
    CreditNotesService,
    ReconciliationReportsService,
    WalletsService,
    CashierShiftsService,
    PaymentGatewayService,
    PlatformCommercialService,
    GuardianFinanceService,
    EmailAdapter,
    WhatsAppAdapter,
    FinanceNotificationsService,
    FinanceNotificationSchedulerService,
    FinancePdfEngineService,
    TokenEncryptionService,
    ProviderTokenizationAdapter,
    PaymentMethodRegistryService,
    PlatformFeeAllocationSubledgerService,
    PlatformFeeFallbackEngineService,
    PlatformFeeSuspenseService,
    PlatformFeeDisputeService,
    ManualRemittanceService,
    PlatformFeeSweeperService,
    PlatformFeePortalService,
    PlatformFeeDocumentService,
    PaymentAllocationHelperService,
  ],
})
export class FinanceModule {}
