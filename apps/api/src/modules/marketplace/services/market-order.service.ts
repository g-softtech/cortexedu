import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from "@nestjs/common";
import {
  db,
  MarketOrderStatus,
  FinJournalSourceType,
  FinWalletTransactionType,
  FinWalletTransactionDirection,
  FinWalletTransactionStatus,
  FinPaymentChannel,
} from "@schoolos/database";
import { CancelOrderDto, QueryMarketOrdersDto } from "../dto/market.dto.js";
import { MarketInventoryService } from "./market-inventory.service.js";
import { SequenceService } from "../../finance/services/sequence.service.js";
import { WalletsService } from "../../finance/services/wallets.service.js";

@Injectable()
export class MarketOrderService {
  private readonly logger = new Logger(MarketOrderService.name);

  constructor(
    private readonly inventoryService: MarketInventoryService,
    private readonly sequenceService: SequenceService,
    private readonly walletsService: WalletsService
  ) {}

  // -------------------------------------------------------------
  // ORDER QUERIES
  // -------------------------------------------------------------

  async listAdminOrders(tenantId: string, schoolId: string, dto: QueryMarketOrdersDto) {
    const page = dto.page || 1;
    const limit = dto.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = {
      tenantId,
      schoolId,
    };

    if (dto.status) where.status = dto.status;
    if (dto.guardianId) where.guardianId = dto.guardianId;
    if (dto.studentId) where.studentId = dto.studentId;

    if (dto.search && dto.search.trim().length > 0) {
      where.orderNumber = { contains: dto.search.trim(), mode: "insensitive" };
    }

    const [total, orders] = await Promise.all([
      db.marketOrder.count({ where }),
      db.marketOrder.findMany({
        where,
        include: {
          items: true,
          guardian: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
          student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } },
          fulfilledBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
    ]);

    return {
      items: orders,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getAdminOrderById(tenantId: string, schoolId: string, orderId: string) {
    const order = await db.marketOrder.findFirst({
      where: { id: orderId, tenantId, schoolId },
      include: {
        items: true,
        guardian: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } },
        fulfilledBy: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });

    if (!order) throw new NotFoundException("Marketplace order not found.");

    const statusLogs = await db.marketOrderStatusLog.findMany({
      where: { orderId: order.id },
      include: { changedBy: { select: { id: true, firstName: true, lastName: true, email: true } } },
      orderBy: { createdAt: "desc" },
    });

    return {
      ...order,
      statusLogs,
    };
  }

  async listGuardianOrders(tenantId: string, schoolId: string, guardianUserId: string, dto: QueryMarketOrdersDto) {
    const guardian = await db.guardian.findFirst({
      where: { userId: guardianUserId, tenantId },
    });
    if (!guardian) throw new ForbiddenException("Guardian profile not found.");

    const page = dto.page || 1;
    const limit = dto.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = {
      tenantId,
      schoolId,
      guardianId: guardian.id,
    };

    if (dto.status) where.status = dto.status;
    if (dto.studentId) where.studentId = dto.studentId;

    const [total, orders] = await Promise.all([
      db.marketOrder.count({ where }),
      db.marketOrder.findMany({
        where,
        include: {
          items: true,
          student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
    ]);

    // Format safe response (NEVER discloses plaintext PIN)
    const items = orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      paymentMethod: o.paymentMethod,
      subtotalAmount: Number(o.subtotalAmount),
      totalAmount: Number(o.totalAmount),
      currency: o.currency,
      pickupLocation: o.pickupLocation,
      isCollectionPinUsed: o.isCollectionPinUsed,
      paidAt: o.paidAt,
      fulfilledAt: o.fulfilledAt,
      createdAt: o.createdAt,
      itemsCount: (o.items || []).length,
      fulfilledItemsCount: (o.items || []).filter((i: any) => i.isFulfilled).length,
    }));

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getGuardianOrderReceipt(tenantId: string, schoolId: string, guardianUserId: string, orderId: string) {
    const guardian = await db.guardian.findFirst({
      where: { userId: guardianUserId, tenantId },
    });
    if (!guardian) throw new ForbiddenException("Guardian profile not found.");

    const order = await db.marketOrder.findFirst({
      where: { id: orderId, tenantId, schoolId, guardianId: guardian.id },
      include: {
        items: true,
        student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } },
      },
    });

    if (!order) throw new NotFoundException("Order not found.");

    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      paymentMethod: order.paymentMethod,
      paymentReference: order.paymentReference,
      subtotalAmount: Number(order.subtotalAmount),
      taxAmount: Number(order.taxAmount),
      feeAmount: Number(order.feeAmount),
      totalAmount: Number(order.totalAmount),
      currency: order.currency,
      pickupLocation: order.pickupLocation,
      notes: order.notes,
      paidAt: order.paidAt,
      fulfilledAt: order.fulfilledAt,
      createdAt: order.createdAt,
      isCollectionPinUsed: order.isCollectionPinUsed,
      items: (order.items || []).map((i: any) => ({
        id: i.id,
        productId: i.productId,
        variantId: i.variantId,
        productTitle: i.productTitleSnapshot,
        variantName: i.variantNameSnapshot,
        sku: i.skuSnapshot,
        unitPrice: Number(i.unitPrice),
        quantity: i.quantity,
        totalPrice: Number(i.totalPrice),
        isFulfilled: i.isFulfilled,
      })),
      guardian: {
        firstName: guardian.firstName,
        lastName: guardian.lastName,
        email: guardian.email,
        phone: guardian.phone,
      },
      student: order.student,
    };
  }

  // -------------------------------------------------------------
  // ORDER CANCELLATION & REFUNDS
  // -------------------------------------------------------------

  async cancelOrder(
    adminUserId: string,
    orderId: string,
    dto: CancelOrderDto
  ) {
    return db.$transaction(async (tx) => {
      // 1. Lock Order
      const [order] = await tx.$queryRaw<Array<{
        id: string;
        tenantId: string;
        schoolId: string;
        orderNumber: string;
        guardianId: string;
        status: MarketOrderStatus;
        subtotalAmount: number;
        totalAmount: number;
        notes: string | null;
      }>>`
        SELECT id, "tenantId", "schoolId", "orderNumber", "guardianId", status, "subtotalAmount", "totalAmount", notes
        FROM "market_orders"
        WHERE id = ${orderId} AND "schoolId" = ${dto.schoolId}
        FOR UPDATE;
      `;

      if (!order) throw new NotFoundException("Order not found.");

      if (order.status === MarketOrderStatus.FULFILLED) {
        throw new BadRequestException("Fully fulfilled orders cannot be cancelled. Use the returns workflow.");
      }
      if (order.status === MarketOrderStatus.CANCELLED || order.status === MarketOrderStatus.REFUNDED) {
        throw new BadRequestException(`Order is already in ${order.status} status.`);
      }

      const allItems = await tx.marketOrderItem.findMany({
        where: { orderId: order.id },
      });

      // =========================================================
      // CASE 1: UNPAID ORDER (PENDING_PAYMENT)
      // =========================================================
      if (order.status === MarketOrderStatus.PENDING_PAYMENT) {
        // Release reservation hold
        await this.inventoryService.releaseReservation(
          order.tenantId,
          order.schoolId,
          allItems.map((i) => ({
            productId: i.productId,
            variantId: i.variantId,
            quantity: i.quantity,
          })),
          tx
        );

        await tx.marketOrder.update({
          where: { id: order.id },
          data: {
            status: MarketOrderStatus.CANCELLED,
            notes: dto.reason ? `Cancelled: ${dto.reason}` : "Cancelled by administrator.",
          },
        });

        await tx.marketOrderStatusLog.create({
          data: {
            tenantId: order.tenantId,
            schoolId: order.schoolId,
            orderId: order.id,
            oldStatus: order.status,
            newStatus: MarketOrderStatus.CANCELLED,
            changedById: adminUserId,
            reason: dto.reason || "ADMIN_UNPAID_ORDER_CANCELLED",
          },
        });

        return {
          success: true,
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: MarketOrderStatus.CANCELLED,
          refundAmount: 0.0,
          stockRestoredCount: allItems.length,
          message: "Unpaid order cancelled and stock reservations released.",
        };
      }

      // =========================================================
      // CASE 2: PAID ORDER (PAID, PROCESSING, READY_FOR_PICKUP, PARTIALLY_FULFILLED)
      // =========================================================
      // Determine items eligible for cancellation (strictly unfulfilled and un-cancelled items)
      const previousLogs = await tx.marketOrderStatusLog.findMany({
        where: { orderId: order.id },
      });
      const fulfilledItemIds = new Set<string>();
      const cancelledItemIds = new Set<string>();
      for (const log of previousLogs) {
        const meta = log.metadata as any;
        if (meta && Array.isArray(meta.fulfilledItemIds)) {
          for (const id of meta.fulfilledItemIds) {
            fulfilledItemIds.add(id);
          }
        }
        if (meta && Array.isArray(meta.cancelledItemIds)) {
          for (const id of meta.cancelledItemIds) {
            cancelledItemIds.add(id);
          }
        }
      }

      // If caller requested specific item IDs, validate that none are already fulfilled or cancelled
      if (dto.itemIds && dto.itemIds.length > 0) {
        for (const reqId of dto.itemIds) {
          if (cancelledItemIds.has(reqId)) {
            throw new BadRequestException(`Item ${reqId} has already been cancelled and refunded.`);
          }
          if (fulfilledItemIds.has(reqId)) {
            throw new BadRequestException(`Item ${reqId} has already been fulfilled and cannot be cancelled.`);
          }
        }
      }

      let itemsToCancel = allItems.filter(
        (i) => !fulfilledItemIds.has(i.id) && !cancelledItemIds.has(i.id)
      );
      if (dto.itemIds && dto.itemIds.length > 0) {
        itemsToCancel = itemsToCancel.filter((i) => dto.itemIds!.includes(i.id));
      }

      if (itemsToCancel.length === 0) {
        throw new BadRequestException("No unfulfilled items available for cancellation.");
      }

      // Restore stock on hand strictly for newly cancelled items
      await this.inventoryService.restoreStockOnHand(
        order.tenantId,
        order.schoolId,
        itemsToCancel.map((i) => ({
          productId: i.productId,
          variantId: i.variantId,
          quantity: i.quantity,
        })),
        tx
      );

      // Compute refund amount for cancelled items
      const refundAmount = itemsToCancel.reduce((sum, item) => sum + Number(item.totalPrice), 0);

      // Evaluate order resolution state
      const newlyCancelledIds = new Set(itemsToCancel.map((i) => i.id));
      const remainingActiveCount = allItems.filter(
        (i) => !fulfilledItemIds.has(i.id) && !cancelledItemIds.has(i.id) && !newlyCancelledIds.has(i.id)
      ).length;

      const anyFulfilled = fulfilledItemIds.size > 0;
      let finalStatus: MarketOrderStatus;

      if (remainingActiveCount === 0) {
        finalStatus = anyFulfilled
          ? MarketOrderStatus.FULFILLED // Partial pickup was done; remaining were cancelled
          : MarketOrderStatus.REFUNDED; // All items in order are now refunded/cancelled
      } else {
        finalStatus = MarketOrderStatus.PARTIALLY_FULFILLED;
      }

      // Check for active Family Wallet
      const wallet = await tx.finFamilyWallet.findUnique({
        where: {
          schoolId_guardianId: {
            schoolId: order.schoolId,
            guardianId: order.guardianId,
          },
        },
      });

      if (!wallet || wallet.status === "CLOSED") {
        // Missing (or CLOSED) Family Wallet:
        // Reverse revenue and post outstanding refund liability to Account 2040 via Finance service
        const idempotencyKey = `mkt-refund-payable-${order.id}-${itemsToCancel.map((i) => i.id).sort().join("-")}`;
        const refundPayableResult = await this.walletsService.recordPosRefundPayable(
          adminUserId,
          {
            tenantId: order.tenantId,
            schoolId: order.schoolId,
            guardianId: order.guardianId,
            amount: refundAmount,
            orderNumber: order.orderNumber,
            reason: dto.reason || "Marketplace order cancellation refund (No Family Wallet)",
            idempotencyKey,
          },
          tx
        );

        const exceptionNote = `REFUND_PENDING_DISBURSAL: No active Family Wallet found for guardian ${order.guardianId}. Funds ₦${refundAmount.toFixed(2)} recorded in GL 2040 (Refund Payable) under journal ${refundPayableResult.entryNumber} for manual bursar disbursement.`;
        await tx.marketOrder.update({
          where: { id: order.id },
          data: {
            status: finalStatus,
            notes: order.notes ? `${order.notes} | ${exceptionNote}` : exceptionNote,
          },
        });

        await tx.marketOrderStatusLog.create({
          data: {
            tenantId: order.tenantId,
            schoolId: order.schoolId,
            orderId: order.id,
            oldStatus: order.status,
            newStatus: finalStatus,
            changedById: adminUserId,
            reason: "CANCELLED_REFUND_RECORDED_GL2040",
            metadata: {
              cancelledItemIds: itemsToCancel.map((i) => i.id),
              refundAmount,
              finalStatus,
              reason: dto.reason,
              journalEntryId: refundPayableResult.journalEntry.id,
              journalEntryNumber: refundPayableResult.entryNumber,
              glAccounts: "Dr 4090 / Cr 2040",
              refundDestination: "GL_2040_REFUND_PAYABLE",
            },
          },
        });

        return {
          success: true,
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: finalStatus,
          refundAmount,
          refundPending: true,
          refundDestination: "GL_2040_REFUND_PAYABLE",
          journalEntryNumber: refundPayableResult.entryNumber,
          stockRestoredCount: itemsToCancel.length,
          message: `Order cancelled. Funds ₦${refundAmount.toFixed(2)} recorded in Account 2040 (Refund Payable) under journal ${refundPayableResult.entryNumber} for manual bursar disbursement.`,
        };
      }

      // Family Wallet exists and active: Execute standard additive POS refund via WalletsService
      const idempotencyKey = `mkt-refund-${order.id}-${itemsToCancel.map((i) => i.id).sort().join("-")}`;
      const refundResult = await this.walletsService.refundPosSaleToWallet(
        adminUserId,
        wallet.id,
        {
          tenantId: order.tenantId,
          schoolId: order.schoolId,
          guardianId: order.guardianId,
          amount: refundAmount,
          orderNumber: order.orderNumber,
          reason: dto.reason || "Marketplace order cancellation refund",
          idempotencyKey,
        },
        tx
      );

      await tx.marketOrder.update({
        where: { id: order.id },
        data: {
          status: finalStatus,
          notes: order.notes
            ? `${order.notes} | Refunded ₦${refundAmount.toFixed(2)} to Family Wallet: ${dto.reason || "Admin cancelled unfulfilled items."}`
            : `Refunded ₦${refundAmount.toFixed(2)} to Family Wallet: ${dto.reason || "Admin cancelled unfulfilled items."}`,
        },
      });

      await tx.marketOrderStatusLog.create({
        data: {
          tenantId: order.tenantId,
          schoolId: order.schoolId,
          orderId: order.id,
          oldStatus: order.status,
          newStatus: finalStatus,
          changedById: adminUserId,
          reason: "ADMIN_ORDER_CANCELLED_REFUNDED",
          metadata: {
            cancelledItemIds: itemsToCancel.map((i) => i.id),
            refundAmount,
            walletBalanceAfter: refundResult.balanceAfter,
            walletTransactionId: refundResult.transaction.id,
            finalStatus,
            refundDestination: "FAMILY_WALLET",
          },
        },
      });

      return {
        success: true,
        orderId: order.id,
        orderNumber: order.orderNumber,
        status: finalStatus,
        refundAmount,
        refundPending: false,
        refundDestination: "FAMILY_WALLET",
        walletBalanceAfter: refundResult.balanceAfter,
        stockRestoredCount: itemsToCancel.length,
        message: `Order cancelled. ₦${refundAmount.toFixed(2)} refunded to Family Wallet and inventory restored.`,
      };
    });
  }
}
