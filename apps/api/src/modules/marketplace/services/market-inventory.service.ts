import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from "@nestjs/common";
import {
  db,
  Prisma,
  MarketOrderStatus,
} from "@schoolos/database";
import { RestockInventoryDto } from "../dto/market.dto.js";

@Injectable()
export class MarketInventoryService {
  private readonly logger = new Logger(MarketInventoryService.name);

  // -------------------------------------------------------------
  // RESTOCK / ADJUSTMENT
  // -------------------------------------------------------------

  async restockInventory(tenantId: string, schoolId: string, dto: RestockInventoryDto) {
    const product = await db.marketProduct.findFirst({
      where: { id: dto.productId, tenantId, schoolId },
    });
    if (!product) throw new NotFoundException("Product not found.");

    if (dto.variantId) {
      const variant = await db.marketProductVariant.findFirst({
        where: { id: dto.variantId, productId: dto.productId, tenantId, schoolId },
      });
      if (!variant) throw new NotFoundException("Product variant not found.");
    }

    return db.$transaction(async (tx) => {
      let inventory = await tx.marketInventory.findFirst({
        where: {
          tenantId,
          schoolId,
          productId: dto.productId,
          variantId: dto.variantId || null,
        },
      });

      if (!inventory) {
        inventory = await tx.marketInventory.create({
          data: {
            tenantId,
            schoolId,
            productId: dto.productId,
            variantId: dto.variantId || null,
            quantityOnHand: dto.quantity,
            quantityReserved: 0,
            reorderThreshold: dto.reorderThreshold ?? 5,
            lastRestockedAt: new Date(),
          },
        });
      } else {
        inventory = await tx.marketInventory.update({
          where: { id: inventory.id },
          data: {
            quantityOnHand: inventory.quantityOnHand + dto.quantity,
            ...(dto.reorderThreshold !== undefined ? { reorderThreshold: dto.reorderThreshold } : {}),
            lastRestockedAt: new Date(),
          },
        });
      }

      return inventory;
    });
  }

  // -------------------------------------------------------------
  // TWO-PHASE INVENTORY CONCURRENCY ENGINE
  // -------------------------------------------------------------

  /**
   * Phase 1: Lock target inventories in strict ASC order and reserve requested quantities.
   * Runs within caller's transaction client `tx`.
   */
  async reserveInventory(
    tenantId: string,
    schoolId: string,
    items: Array<{ productId: string; variantId?: string | null; quantity: number }>,
    tx: Prisma.TransactionClient
  ): Promise<Array<{ inventoryId: string; productId: string; variantId: string | null; quantity: number }>> {
    // 1. Resolve inventory IDs
    const inventoryLookups: Array<{ id: string; productId: string; variantId: string | null; quantity: number }> = [];

    for (const item of items) {
      const inv = await tx.marketInventory.findFirst({
        where: {
          tenantId,
          schoolId,
          productId: item.productId,
          variantId: item.variantId || null,
        },
        select: { id: true },
      });

      if (!inv) {
        throw new NotFoundException(
          `Inventory record not found for product ${item.productId}${item.variantId ? ` (variant: ${item.variantId})` : ""}.`
        );
      }

      inventoryLookups.push({
        id: inv.id,
        productId: item.productId,
        variantId: item.variantId || null,
        quantity: item.quantity,
      });
    }

    // 2. Sort by UUID ASC to guarantee deadlock-free serial execution
    const sortedLookups = [...inventoryLookups].sort((a, b) => a.id.localeCompare(b.id));

    // 3. Acquire row locks and verify capacity
    for (const item of sortedLookups) {
      const [lockedInv] = await tx.$queryRaw<Array<{ id: string; quantityOnHand: number; quantityReserved: number }>>`
        SELECT id, "quantityOnHand", "quantityReserved" 
        FROM "market_inventories" 
        WHERE id = ${item.id} AND "tenantId" = ${tenantId} AND "schoolId" = ${schoolId} 
        FOR UPDATE;
      `;

      if (!lockedInv) {
        throw new NotFoundException(`Inventory ${item.id} not found under lock.`);
      }

      const available = lockedInv.quantityOnHand - lockedInv.quantityReserved;
      if (available < item.quantity) {
        throw new ConflictException(
          `Insufficient stock for item. Available: ${available}, requested: ${item.quantity}.`
        );
      }

      // Increment reservation hold
      await tx.marketInventory.update({
        where: { id: item.id },
        data: {
          quantityReserved: lockedInv.quantityReserved + item.quantity,
        },
      });
    }

    return sortedLookups.map((l) => ({
      inventoryId: l.id,
      productId: l.productId,
      variantId: l.variantId,
      quantity: l.quantity,
    }));
  }

  /**
   * Phase 2: Payment Confirmed. Deduct both quantityOnHand and quantityReserved simultaneously.
   */
  async confirmPaymentDeduction(
    tenantId: string,
    schoolId: string,
    items: Array<{ productId: string; variantId?: string | null; quantity: number }>,
    tx: Prisma.TransactionClient
  ) {
    for (const item of items) {
      const inv = await tx.marketInventory.findFirst({
        where: {
          tenantId,
          schoolId,
          productId: item.productId,
          variantId: item.variantId || null,
        },
      });

      if (inv) {
        await tx.marketInventory.update({
          where: { id: inv.id },
          data: {
            quantityOnHand: Math.max(0, inv.quantityOnHand - item.quantity),
            quantityReserved: Math.max(0, inv.quantityReserved - item.quantity),
          },
        });
      }
    }
  }

  /**
   * Release hold: Decrement quantityReserved only (stock on hand remains untouched).
   */
  async releaseReservation(
    tenantId: string,
    schoolId: string,
    items: Array<{ productId: string; variantId?: string | null; quantity: number }>,
    tx: Prisma.TransactionClient
  ) {
    for (const item of items) {
      const inv = await tx.marketInventory.findFirst({
        where: {
          tenantId,
          schoolId,
          productId: item.productId,
          variantId: item.variantId || null,
        },
      });

      if (inv) {
        await tx.marketInventory.update({
          where: { id: inv.id },
          data: {
            quantityReserved: Math.max(0, inv.quantityReserved - item.quantity),
          },
        });
      }
    }
  }

  /**
   * Restore stock on hand: Order was PAID, but item cancelled/returned before pickup.
   * Increments quantityOnHand.
   */
  async restoreStockOnHand(
    tenantId: string,
    schoolId: string,
    items: Array<{ productId: string; variantId?: string | null; quantity: number }>,
    tx: Prisma.TransactionClient
  ) {
    for (const item of items) {
      const inv = await tx.marketInventory.findFirst({
        where: {
          tenantId,
          schoolId,
          productId: item.productId,
          variantId: item.variantId || null,
        },
      });

      if (inv) {
        await tx.marketInventory.update({
          where: { id: inv.id },
          data: {
            quantityOnHand: inv.quantityOnHand + item.quantity,
          },
        });
      }
    }
  }

  // -------------------------------------------------------------
  // BACKGROUND SWEEPER CRON: EXPIRED RESERVATION CLEANUP
  // -------------------------------------------------------------

  /**
   * Scans for orders in PENDING_PAYMENT where expiresAt < NOW() and releases reservations.
   */
  async processExpiredReservations(): Promise<number> {
    const now = new Date();

    const expiredOrders = await db.marketOrder.findMany({
      where: {
        status: MarketOrderStatus.PENDING_PAYMENT,
        expiresAt: { lt: now },
      },
      include: { items: true },
      take: 50,
    });

    let expiredCount = 0;

    for (const order of expiredOrders) {
      try {
        await db.$transaction(async (tx) => {
          // 1. Lock order row
          const [lockedOrder] = await tx.$queryRaw<Array<{ id: string; status: MarketOrderStatus }>>`
            SELECT id, status FROM "market_orders"
            WHERE id = ${order.id}
            FOR UPDATE;
          `;

          if (!lockedOrder || lockedOrder.status !== MarketOrderStatus.PENDING_PAYMENT) {
            return; // Order was paid or cancelled concurrently
          }

          // 2. Release inventory reservations
          await this.releaseReservation(
            order.tenantId,
            order.schoolId,
            order.items.map((i) => ({
              productId: i.productId,
              variantId: i.variantId,
              quantity: i.quantity,
            })),
            tx
          );

          // 3. Mark Order CANCELLED
          await tx.marketOrder.update({
            where: { id: order.id },
            data: {
              status: MarketOrderStatus.CANCELLED,
              notes: order.notes
                ? `${order.notes} | Auto-cancelled: 15-minute reservation TTL expired.`
                : "Auto-cancelled: 15-minute reservation TTL expired.",
            },
          });

          // 4. Log status transition
          await tx.marketOrderStatusLog.create({
            data: {
              tenantId: order.tenantId,
              schoolId: order.schoolId,
              orderId: order.id,
              oldStatus: MarketOrderStatus.PENDING_PAYMENT,
              newStatus: MarketOrderStatus.CANCELLED,
              changedById: null,
              reason: "RESERVATION_TTL_EXPIRED",
            },
          });
        });

        expiredCount++;
      } catch (err: any) {
        this.logger.error(`Failed to expire reservation for order ${order.id}: ${err.message}`);
      }
    }

    if (expiredCount > 0) {
      this.logger.log(`Sweeper released ${expiredCount} expired marketplace reservations.`);
    }

    return expiredCount;
  }
}
