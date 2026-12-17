import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { FinanceModule } from "../finance/finance.module.js";
import { PortalModule } from "../portal/portal.module.js";
import { MarketCatalogService } from "./services/market-catalog.service.js";
import { MarketInventoryService } from "./services/market-inventory.service.js";
import { MarketCheckoutService } from "./services/market-checkout.service.js";
import { MarketOrderService } from "./services/market-order.service.js";
import { MarketFulfillmentService } from "./services/market-fulfillment.service.js";
import { MarketAdminController } from "./controllers/market-admin.controller.js";
import { MarketGuardianController } from "./controllers/market-guardian.controller.js";
import { MarketStudentController } from "./controllers/market-student.controller.js";

@Module({
  imports: [IdentityModule, FinanceModule, PortalModule],
  controllers: [
    MarketAdminController,
    MarketGuardianController,
    MarketStudentController,
  ],
  providers: [
    MarketCatalogService,
    MarketInventoryService,
    MarketCheckoutService,
    MarketOrderService,
    MarketFulfillmentService,
  ],
  exports: [
    MarketCatalogService,
    MarketInventoryService,
    MarketCheckoutService,
    MarketOrderService,
    MarketFulfillmentService,
  ],
})
export class MarketplaceModule {}
