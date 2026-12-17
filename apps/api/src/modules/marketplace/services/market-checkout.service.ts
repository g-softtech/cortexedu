import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Logger,
  OnModuleInit,
} from "@nestjs/common";
import {
  db,
  Prisma,
  MarketProductStatus,
  MarketOrderStatus,
  MarketPaymentMethod,
  FinGatewayProvider,
  FinGatewayTransactionStatus,
  FinPaymentChannel,
  FinJournalSourceType,
  FinAccountCategory,
  FinNormalBalance,
} from "@schoolos/database";
import { CheckoutOrderDto, CheckoutItemDto } from "../dto/market.dto.js";
import { MarketInventoryService } from "./market-inventory.service.js";
import { MarketFulfillmentService } from "./market-fulfillment.service.js";
import { WalletsService } from "../../finance/services/wallets.service.js";
import { PaymentGatewayService } from "../../finance/services/payment-gateway.service.js";
import { SequenceService } from "../../finance/services/sequence.service.js";

@Injectable()
export class MarketCheckoutService implements OnModuleInit {
  private readonly logger = new Logger(MarketCheckoutService.name);

  constructor(
    private readonly inventoryService: MarketInventoryService,
    private readonly fulfillmentService: MarketFulfillmentService,
    private readonly walletsService: WalletsService,
    private readonly gatewayService: PaymentGatewayService,
    private readonly sequenceService: SequenceService
  ) {}

  onModuleInit() {
    this.gatewayService.registerMarketplaceHandler(async (tx, gatewayTx) => {
      return this.handleMarketplaceGatewayPaymentInTx(tx, gatewayTx);
    });
  }

  // -------------------------------------------------------------
  // ANTI-IDOR WARD VERIFICATION
  // -------------------------------------------------------------

  async verifyGuardianWardCustody(
    tenantId: string,
    schoolId: string,
    guardianUserId: string,
    studentIds: string[]
  ): Promise<{ guardianId: string }> {
    const guardian = await db.guardian.findFirst({
      where: { userId: guardianUserId, tenantId },
    });
    if (!guardian) {
      throw new ForbiddenException("Guardian profile not found for this user in this organization.");
    }

    const uniqueStudentIds = [...new Set(studentIds)];
    for (const sId of uniqueStudentIds) {
      const link = await db.studentGuardian.findFirst({
        where: {
          guardianId: guardian.id,
          studentId: sId,
          tenantId,
          student: { schoolId },
        },
      });

      if (!link) {
        throw new ForbiddenException(
          `Unauthorized ward allocation: Student ${sId} is not a verified linked ward of this guardian.`
        );
      }
    }

    return { guardianId: guardian.id };
  }

  // -------------------------------------------------------------
  // CART VALIDATION
  // -------------------------------------------------------------

  async validateCart(
    tenantId: string,
    schoolId: string,
    guardianUserId: string,
    items: CheckoutItemDto[]
  ) {
    if (!items || items.length === 0) {
      throw new BadRequestException("Cart cannot be empty.");
    }

    await this.verifyGuardianWardCustody(
      tenantId,
      schoolId,
      guardianUserId,
      items.map((i) => i.studentId)
    );

    let subtotal = 0;
    const validatedItems: any[] = [];

    for (const item of items) {
      const product = await db.marketProduct.findFirst({
        where: { id: item.productId, tenantId, schoolId },
        include: {
          variants: true,
          inventory: true,
        },
      });

      if (!product) {
        throw new NotFoundException(`Product ${item.productId} not found.`);
      }

      if (product.status !== MarketProductStatus.PUBLISHED) {
        throw new BadRequestException(`Product '${product.title}' is not published for purchase.`);
      }

      let unitPrice = Number(product.basePrice);
      let variantName: string | null = null;
      let sku = product.slug;

      if (item.variantId) {
        const variant = product.variants.find((v: any) => v.id === item.variantId);
        if (!variant || !variant.isActive) {
          throw new NotFoundException(`Product variant ${item.variantId} not found or inactive.`);
        }
        if (variant.priceOverride !== null && variant.priceOverride !== undefined) {
          unitPrice = Number(variant.priceOverride);
        }
        variantName = variant.name;
        sku = variant.sku;
      }

      const inv = product.inventory.find((i: any) => i.variantId === (item.variantId || null));
      const availableStock = inv ? inv.quantityOnHand - inv.quantityReserved : 0;
      if (availableStock < item.quantity) {
        throw new ConflictException(
          `Insufficient stock for '${product.title}'${variantName ? ` (${variantName})` : ""}. Available: ${availableStock}, requested: ${item.quantity}.`
        );
      }

      const lineTotal = Number((unitPrice * item.quantity).toFixed(2));
      subtotal += lineTotal;

      validatedItems.push({
        productId: product.id,
        variantId: item.variantId || null,
        studentId: item.studentId,
        productTitleSnapshot: product.title,
        variantNameSnapshot: variantName,
        skuSnapshot: sku,
        unitPrice,
        quantity: item.quantity,
        totalPrice: lineTotal,
      });
    }

    subtotal = Number(subtotal.toFixed(2));

    return {
      isValid: true,
      items: validatedItems,
      subtotalAmount: subtotal,
      currency: "NGN",
    };
  }

  // -------------------------------------------------------------
  // CHECKOUT ORCHESTRATION (WALLET vs GATEWAY)
  // -------------------------------------------------------------

  async checkoutOrder(
    tenantId: string,
    guardianUserId: string,
    dto: CheckoutOrderDto
  ) {
    const schoolId = dto.schoolId;

    // 1. Validate Cart & Anti-IDOR Wards
    const cart = await this.validateCart(tenantId, schoolId, guardianUserId, dto.items);
    const { guardianId } = await this.verifyGuardianWardCustody(
      tenantId,
      schoolId,
      guardianUserId,
      dto.items.map((i) => i.studentId)
    );

    const currentYear = new Date().getFullYear();

    // =========================================================
    // RAIL 1: FAMILY WALLET DIRECT POS CHECKOUT (1-CLICK ATOMIC)
    // =========================================================
    if (dto.paymentMethod === MarketPaymentMethod.FAMILY_WALLET) {
      const wallet = await db.finFamilyWallet.findUnique({
        where: {
          schoolId_guardianId: {
            schoolId,
            guardianId,
          },
        },
      });

      if (!wallet) {
        throw new NotFoundException("Active family wallet not found for this guardian in this school.");
      }

      const { rawPin, pinHash } = await this.fulfillmentService.generatePin();

      return db.$transaction(async (tx) => {
        // A. Reserve inventory under CAS row locks
        await this.inventoryService.reserveInventory(
          tenantId,
          schoolId,
          dto.items.map((i) => ({
            productId: i.productId,
            variantId: i.variantId,
            quantity: i.quantity,
          })),
          tx
        );

        // B. Generate Order Number
        const orderNumber = await this.sequenceService.nextSequenceNumber(
          tenantId,
          schoolId,
          "MKT",
          currentYear,
          tx
        );

        // C. Spend from Family Wallet via narrow approved extension
        const walletSpendResult = await this.walletsService.spendWalletForPosSale(
          guardianUserId,
          wallet.id,
          {
            tenantId,
            schoolId,
            amount: cart.subtotalAmount,
            orderNumber,
            studentId: dto.items[0]?.studentId || null,
            notes: `Marketplace Purchase: Order #${orderNumber}`,
            idempotencyKey: dto.idempotencyKey || null,
          },
          tx
        );

        // D. Create PAID Order
        const order = await tx.marketOrder.create({
          data: {
            tenantId,
            schoolId,
            orderNumber,
            guardianId,
            studentId: dto.items[0]?.studentId || null,
            status: MarketOrderStatus.PAID,
            paymentMethod: MarketPaymentMethod.FAMILY_WALLET,
            paymentReference: walletSpendResult.transaction.transactionNumber,
            subtotalAmount: cart.subtotalAmount,
            taxAmount: 0.0,
            feeAmount: 0.0,
            totalAmount: cart.subtotalAmount,
            currency: "NGN",
            collectionPinHash: pinHash,
            failedCollectionAttempts: 0,
            isCollectionPinUsed: false,
            pickupLocation: dto.pickupLocation || "School Bursary / Front Office",
            notes: dto.notes || null,
            paidAt: new Date(),
          },
        });

        // E. Create Order Line Items
        for (const item of cart.items) {
          await tx.marketOrderItem.create({
            data: {
              tenantId,
              schoolId,
              orderId: order.id,
              productId: item.productId,
              variantId: item.variantId,
              studentId: item.studentId,
              productTitleSnapshot: item.productTitleSnapshot,
              variantNameSnapshot: item.variantNameSnapshot,
              skuSnapshot: item.skuSnapshot,
              unitPrice: item.unitPrice,
              quantity: item.quantity,
              totalPrice: item.totalPrice,
              isFulfilled: false,
            },
          });
        }

        // F. Deduct inventory stock on hand & clear reserved hold
        await this.inventoryService.confirmPaymentDeduction(
          tenantId,
          schoolId,
          dto.items.map((i) => ({
            productId: i.productId,
            variantId: i.variantId,
            quantity: i.quantity,
          })),
          tx
        );

        // G. Immutable Status Audit Log
        await tx.marketOrderStatusLog.create({
          data: {
            tenantId,
            schoolId,
            orderId: order.id,
            oldStatus: MarketOrderStatus.PENDING_PAYMENT,
            newStatus: MarketOrderStatus.PAID,
            changedById: guardianUserId,
            reason: "ORDER_CREATED_WALLET_SETTLED",
            metadata: {
              walletId: wallet.id,
              transactionNumber: walletSpendResult.transaction.transactionNumber,
              remainingBalance: walletSpendResult.balanceAfter,
            },
          },
        });

        // Return digital receipt and Plaintext Collection PIN strictly once
        return {
          success: true,
          paymentMethod: MarketPaymentMethod.FAMILY_WALLET,
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          totalAmount: Number(order.totalAmount),
          collectionPin: rawPin, // Returned ONCE upon checkout confirmation
          pickupLocation: order.pickupLocation,
          walletRemainingBalance: walletSpendResult.balanceAfter,
          message: "Order placed and settled successfully via Family Wallet. Please save your 6-digit collection PIN.",
        };
      });
    }

    // =========================================================
    // RAIL 2: ONLINE PAYMENT GATEWAY (PAYSTACK MODE A / MONNIFY)
    // =========================================================
    if (dto.paymentMethod === MarketPaymentMethod.GATEWAY_ONLINE) {
      // Calculate Paystack Mode A fee gross-up
      const feeBreakdown = this.gatewayService.calculateFeeBreakdown({
        provider: FinGatewayProvider.PAYSTACK,
        netAmount: cart.subtotalAmount,
      });

      const { rawPin, pinHash } = await this.fulfillmentService.generatePin();

      return db.$transaction(async (tx) => {
        // A. Reserve inventory with 15-minute hold
        await this.inventoryService.reserveInventory(
          tenantId,
          schoolId,
          dto.items.map((i) => ({
            productId: i.productId,
            variantId: i.variantId,
            quantity: i.quantity,
          })),
          tx
        );

        // B. Generate Order Number
        const orderNumber = await this.sequenceService.nextSequenceNumber(
          tenantId,
          schoolId,
          "MKT",
          currentYear,
          tx
        );

        const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15-minute TTL

        // C. Create PENDING_PAYMENT Order
        const order = await tx.marketOrder.create({
          data: {
            tenantId,
            schoolId,
            orderNumber,
            guardianId,
            studentId: dto.items[0]?.studentId || null,
            status: MarketOrderStatus.PENDING_PAYMENT,
            paymentMethod: MarketPaymentMethod.GATEWAY_ONLINE,
            subtotalAmount: cart.subtotalAmount,
            taxAmount: feeBreakdown.vatAmount,
            feeAmount: feeBreakdown.baseFee,
            totalAmount: feeBreakdown.totalPayable,
            currency: "NGN",
            collectionPinHash: pinHash,
            failedCollectionAttempts: 0,
            isCollectionPinUsed: false,
            pickupLocation: dto.pickupLocation || "School Bursary / Front Office",
            notes: dto.notes || null,
            expiresAt,
          },
        });

        // D. Create Order Line Items
        for (const item of cart.items) {
          await tx.marketOrderItem.create({
            data: {
              tenantId,
              schoolId,
              orderId: order.id,
              productId: item.productId,
              variantId: item.variantId,
              studentId: item.studentId,
              productTitleSnapshot: item.productTitleSnapshot,
              variantNameSnapshot: item.variantNameSnapshot,
              skuSnapshot: item.skuSnapshot,
              unitPrice: item.unitPrice,
              quantity: item.quantity,
              totalPrice: item.totalPrice,
              isFulfilled: false,
            },
          });
        }

        // E. Create Gateway Transaction
        const gatewayReference = `mkt_${order.id.replace(/-/g, "").substring(0, 16)}_${Date.now()}`;
        const guardian = await tx.guardian.findUnique({ where: { id: guardianId } });

        await tx.finGatewayTransaction.create({
          data: {
            tenantId,
            schoolId,
            studentId: dto.items[0]?.studentId || null,
            provider: FinGatewayProvider.PAYSTACK,
            reference: gatewayReference,
            status: FinGatewayTransactionStatus.PENDING,
            amount: feeBreakdown.totalPayable,
            invoiceAmount: cart.subtotalAmount,
            gatewayFee: feeBreakdown.gatewayFee,
            netSchoolAmount: cart.subtotalAmount,
            payerEmail: guardian?.email || "parent@schoolos.test",
            payerName: guardian ? `${guardian.firstName} ${guardian.lastName}` : "Guardian",
            payerPhone: guardian?.phone || null,
            metadata: {
              isMarketplaceOrder: true,
              marketplaceOrderId: order.id,
              orderNumber: order.orderNumber,
              tenantId,
              schoolId,
              guardianId,
            },
          },
        });

        // F. Audit log
        await tx.marketOrderStatusLog.create({
          data: {
            tenantId,
            schoolId,
            orderId: order.id,
            oldStatus: MarketOrderStatus.PENDING_PAYMENT,
            newStatus: MarketOrderStatus.PENDING_PAYMENT,
            changedById: guardianUserId,
            reason: "ORDER_CREATED_PENDING_GATEWAY_PAYMENT",
            metadata: {
              gatewayReference,
              expiresAt: expiresAt.toISOString(),
            },
          },
        });

        return {
          success: true,
          paymentMethod: MarketPaymentMethod.GATEWAY_ONLINE,
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          netSubtotal: cart.subtotalAmount,
          processingFee: feeBreakdown.gatewayFee,
          totalAmount: feeBreakdown.totalPayable,
          gatewayReference,
          collectionPin: rawPin, // Generated upfront; will activate upon payment confirmation
          expiresAt: expiresAt.toISOString(),
          message: "Order created. Please complete online payment within 15 minutes.",
        };
      });
    }

    throw new BadRequestException(`Unsupported payment method ${dto.paymentMethod}`);
  }

  // -------------------------------------------------------------
  // ONLINE GATEWAY WEBHOOK & CONFIRMATION
  // -------------------------------------------------------------

  async handleMarketplaceGatewayPaymentInTx(
    tx: Prisma.TransactionClient,
    gatewayTx: any
  ) {
    if (gatewayTx.status === FinGatewayTransactionStatus.SUCCESS) {
      return { status: "ALREADY_PROCESSED", reference: gatewayTx.reference };
    }

    const orderId = (gatewayTx.metadata as any)?.marketplaceOrderId;
    if (!orderId) {
      return { status: "SKIPPED_NOT_MARKETPLACE", reference: gatewayTx.reference };
    }

    // 1. Lock Order row
    const [order] = await tx.$queryRaw<Array<{
      id: string;
      tenantId: string;
      schoolId: string;
      orderNumber: string;
      guardianId: string;
      status: MarketOrderStatus;
      subtotalAmount: number;
      totalAmount: number;
    }>>`
      SELECT id, "tenantId", "schoolId", "orderNumber", "guardianId", status, "subtotalAmount", "totalAmount"
      FROM "market_orders"
      WHERE id = ${orderId}
      FOR UPDATE;
    `;

    if (!order) {
      throw new NotFoundException(`Marketplace order ${orderId} not found.`);
    }

    const orderItems = await tx.marketOrderItem.findMany({
      where: { orderId: order.id },
    });

    // 2. Check for Sweeper Expiry Race Condition / Late Payment
    if (order.status === MarketOrderStatus.CANCELLED) {
      let stockResecured = false;
      try {
        await this.inventoryService.reserveInventory(
          order.tenantId,
          order.schoolId,
          orderItems.map((i) => ({
            productId: i.productId,
            variantId: i.variantId,
            quantity: i.quantity,
          })),
          tx
        );
        stockResecured = true;
      } catch {
        stockResecured = false;
      }

      if (stockResecured) {
        // Stock re-secured: reinstate to PAID
        await tx.marketOrder.update({
          where: { id: order.id },
          data: {
            status: MarketOrderStatus.PAID,
            paidAt: new Date(),
            paymentReference: gatewayTx.reference,
            notes: "Reinstated to PAID after late gateway payment arrival.",
          },
        });

        await this.inventoryService.confirmPaymentDeduction(
          order.tenantId,
          order.schoolId,
          orderItems.map((i) => ({
            productId: i.productId,
            variantId: i.variantId,
            quantity: i.quantity,
          })),
          tx
        );

        await this.postGatewaySettlementJournal(
          tx,
          order,
          gatewayTx.reference,
          gatewayTx.provider,
          `Marketplace Online Settlement (Late Reinstated) [Order: ${order.orderNumber}] via ${gatewayTx.provider}`
        );

        await tx.finGatewayTransaction.update({
          where: { id: gatewayTx.id },
          data: { status: FinGatewayTransactionStatus.SUCCESS, settledAt: new Date() },
        });

        await tx.marketOrderStatusLog.create({
          data: {
            tenantId: order.tenantId,
            schoolId: order.schoolId,
            orderId: order.id,
            oldStatus: MarketOrderStatus.CANCELLED,
            newStatus: MarketOrderStatus.PAID,
            changedById: null,
            reason: "LATE_PAYMENT_REINSTATED_STOCK_AVAILABLE",
            metadata: { reference: gatewayTx.reference, provider: gatewayTx.provider },
          },
        });

        return {
          status: "CONFIRMED_LATE_PAYMENT_REINSTATED",
          orderId: order.id,
          orderNumber: order.orderNumber,
          reference: gatewayTx.reference,
        };
      } else {
        // Stock EXHAUSTED!
        // Remediation C (Owner Directive):
        // 1. Mark order notes: MANUAL_REVIEW_REQUIRED
        // 2. Order remains CANCELLED
        // 3. Post balanced GL: Dr 1015 (Clearing Asset) / Cr 2040 (Refund Payable Liability)
        // 4. Update gatewayTx to SUCCESS (money cleared at gateway)
        // 5. Zero wallet balance mutation
        const netProceeds = Number(order.subtotalAmount);
        const acct1015 = await tx.finAccount.findFirst({
          where: { tenantId: order.tenantId, schoolId: order.schoolId, code: "1015" },
        });
        let acct2040 = await tx.finAccount.findFirst({
          where: { tenantId: order.tenantId, schoolId: order.schoolId, code: "2040" },
        });
        if (!acct2040) {
          acct2040 = await tx.finAccount.create({
            data: {
              tenantId: order.tenantId,
              schoolId: order.schoolId,
              code: "2040",
              name: "Refund Payable / Pending Disbursal",
              category: FinAccountCategory.LIABILITY,
              normalBalance: FinNormalBalance.CREDIT,
              description: "Approved refunds queued for bank transfer or cash disbursement.",
              isSystem: true,
            },
          });
        }

        const openPeriod = await tx.finAccountingPeriod.findFirst({
          where: { tenantId: order.tenantId, schoolId: order.schoolId, status: "OPEN" },
        });

        if (acct1015 && acct2040 && openPeriod) {
          const entryNumber = await this.sequenceService.nextSequenceNumber(
            order.tenantId,
            order.schoolId,
            "JRN",
            new Date().getFullYear(),
            tx
          );

          await tx.finJournalEntry.create({
            data: {
              tenantId: order.tenantId,
              schoolId: order.schoolId,
              periodId: openPeriod.id,
              entryNumber,
              sourceType: FinJournalSourceType.PAYMENT,
              description: `Late Payment Received on Expired Marketplace Order #${order.orderNumber} - Stock Exhausted (MANUAL_REVIEW_REQUIRED)`,
              postedByUserId: "gateway-webhook",
              isPosted: true,
              lines: {
                create: [
                  {
                    tenantId: order.tenantId,
                    schoolId: order.schoolId,
                    accountId: acct1015.id,
                    debit: netProceeds,
                    credit: 0,
                    description: `Gateway proceeds received for expired order ${order.orderNumber}`,
                  },
                  {
                    tenantId: order.tenantId,
                    schoolId: order.schoolId,
                    accountId: acct2040.id,
                    debit: 0,
                    credit: netProceeds,
                    description: `Pending refund liability for expired order ${order.orderNumber} (stock exhausted)`,
                  },
                ],
              },
            },
          });
        }

        await tx.marketOrder.update({
          where: { id: order.id },
          data: {
            notes: `MANUAL_REVIEW_REQUIRED: Order expired and stock exhausted before payment arrived. Funds ₦${netProceeds.toFixed(2)} held in Refund Payable (GL 2040). Reference: ${gatewayTx.reference}.`,
          },
        });

        await tx.finGatewayTransaction.update({
          where: { id: gatewayTx.id },
          data: { status: FinGatewayTransactionStatus.SUCCESS, settledAt: new Date() },
        });

        await tx.marketOrderStatusLog.create({
          data: {
            tenantId: order.tenantId,
            schoolId: order.schoolId,
            orderId: order.id,
            oldStatus: MarketOrderStatus.CANCELLED,
            newStatus: MarketOrderStatus.CANCELLED,
            changedById: null,
            reason: "LATE_PAYMENT_STOCK_EXHAUSTED_MANUAL_REVIEW_REQUIRED",
            metadata: { reference: gatewayTx.reference, netProceeds, provider: gatewayTx.provider },
          },
        });

        return {
          status: "LATE_PAYMENT_STOCK_EXHAUSTED_MANUAL_REVIEW_REQUIRED",
          orderId: order.id,
          orderNumber: order.orderNumber,
          reference: gatewayTx.reference,
          notes: "Payment received after expiration; stock exhausted. Queued in Account 2040 for manual review / refund.",
        };
      }
    }

    // 3. Normal branch: Transition PENDING_PAYMENT to PAID
    await tx.marketOrder.update({
      where: { id: order.id },
      data: {
        status: MarketOrderStatus.PAID,
        paidAt: new Date(),
        paymentReference: gatewayTx.reference,
      },
    });

    // Deduct inventory stock on hand
    await this.inventoryService.confirmPaymentDeduction(
      order.tenantId,
      order.schoolId,
      orderItems.map((i) => ({
        productId: i.productId,
        variantId: i.variantId,
        quantity: i.quantity,
      })),
      tx
    );

    // Post Balanced General Ledger Entry: Dr 1015 (Clearing) / Cr 4090 (POS Revenue)
    await this.postGatewaySettlementJournal(
      tx,
      order,
      gatewayTx.reference,
      gatewayTx.provider,
      `Marketplace Online Settlement [Order: ${order.orderNumber}] via ${gatewayTx.provider}`
    );

    // Mark gateway transaction SUCCESS
    await tx.finGatewayTransaction.update({
      where: { id: gatewayTx.id },
      data: {
        status: FinGatewayTransactionStatus.SUCCESS,
        settledAt: new Date(),
      },
    });

    // Audit status transition
    await tx.marketOrderStatusLog.create({
      data: {
        tenantId: order.tenantId,
        schoolId: order.schoolId,
        orderId: order.id,
        oldStatus: MarketOrderStatus.PENDING_PAYMENT,
        newStatus: MarketOrderStatus.PAID,
        changedById: null,
        reason: "ONLINE_GATEWAY_PAYMENT_CONFIRMED",
        metadata: { reference: gatewayTx.reference, provider: gatewayTx.provider },
      },
    });

    return {
      status: "CONFIRMED",
      orderId: order.id,
      orderNumber: order.orderNumber,
      reference: gatewayTx.reference,
    };
  }

  private async postGatewaySettlementJournal(
    tx: Prisma.TransactionClient,
    order: { id: string; tenantId: string; schoolId: string; orderNumber: string; subtotalAmount: number },
    reference: string,
    provider: string,
    description: string
  ) {
    const netProceeds = Number(order.subtotalAmount);
    const acct1015 = await tx.finAccount.findFirst({
      where: { tenantId: order.tenantId, schoolId: order.schoolId, code: "1015" },
    });
    let acct4090 = await tx.finAccount.findFirst({
      where: { tenantId: order.tenantId, schoolId: order.schoolId, code: "4090" },
    });
    if (!acct4090) {
      acct4090 = await tx.finAccount.create({
        data: {
          tenantId: order.tenantId,
          schoolId: order.schoolId,
          code: "4090",
          name: "Earned Point-of-Sale / Direct Revenue",
          category: FinAccountCategory.REVENUE,
          normalBalance: FinNormalBalance.CREDIT,
          description: "Immediate sales revenue (uniforms, textbooks delivered at purchase).",
          isSystem: true,
        },
      });
    }

    const openPeriod = await tx.finAccountingPeriod.findFirst({
      where: { tenantId: order.tenantId, schoolId: order.schoolId, status: "OPEN" },
    });

    if (acct1015 && acct4090 && openPeriod) {
      const entryNumber = await this.sequenceService.nextSequenceNumber(
        order.tenantId,
        order.schoolId,
        "JRN",
        new Date().getFullYear(),
        tx
      );

      await tx.finJournalEntry.create({
        data: {
          tenantId: order.tenantId,
          schoolId: order.schoolId,
          periodId: openPeriod.id,
          entryNumber,
          sourceType: FinJournalSourceType.PAYMENT,
          description,
          postedByUserId: "online-gateway",
          isPosted: true,
          lines: {
            create: [
              {
                tenantId: order.tenantId,
                schoolId: order.schoolId,
                accountId: acct1015.id,
                debit: netProceeds,
                credit: 0,
                description: `Gateway clearing receipt for Order ${order.orderNumber}`,
              },
              {
                tenantId: order.tenantId,
                schoolId: order.schoolId,
                accountId: acct4090.id,
                debit: 0,
                credit: netProceeds,
                description: `Direct POS Revenue for Order ${order.orderNumber}`,
              },
            ],
          },
        },
      });
    }
  }

  async handleGatewayPaymentSuccess(
    reference: string,
    provider: FinGatewayProvider = FinGatewayProvider.PAYSTACK
  ) {
    return db.$transaction(async (tx) => {
      const gatewayTx = await tx.finGatewayTransaction.findUnique({
        where: { reference },
      });
      if (!gatewayTx) {
        throw new NotFoundException(`Gateway transaction with reference '${reference}' not found.`);
      }

      return this.handleMarketplaceGatewayPaymentInTx(tx, gatewayTx);
    });
  }
}
