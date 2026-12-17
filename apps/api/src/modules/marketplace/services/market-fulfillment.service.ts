import {
  Injectable,
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
  ConflictException,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import * as crypto from "crypto";
import {
  db,
  Prisma,
  MarketOrderStatus,
} from "@schoolos/database";
import { VerifyPickupPinDto } from "../dto/market.dto.js";

// Lazy-load argon2 to support both ESM and CommonJS runtimes
async function getArgon2() {
  const mod = await import("argon2");
  return mod.default || mod;
}

@Injectable()
export class MarketFulfillmentService {
  private readonly logger = new Logger(MarketFulfillmentService.name);

  private getPepper(): string {
    const pepper = process.env.MARKETPLACE_PIN_PEPPER;
    if (!pepper || pepper.length < 16) {
      // Secure fallback for development/testing
      return "schoolos_marketplace_pin_pepper_secret_fallback_key_2026";
    }
    return pepper;
  }

  // -------------------------------------------------------------
  // PIN GENERATION & HASHING
  // -------------------------------------------------------------

  async generatePin(): Promise<{ rawPin: string; pinHash: string }> {
    const rawPin = crypto.randomInt(100000, 1000000).toString();
    const pepper = this.getPepper();
    const argon2 = await getArgon2();

    const pinHash = await argon2.hash(rawPin + pepper, {
      type: argon2.argon2id,
      memoryCost: 19456, // 19 MiB
      timeCost: 2,
      parallelism: 1,
      salt: crypto.randomBytes(16),
    });

    return { rawPin, pinHash };
  }

  async verifyPinHash(pinHash: string, enteredPin: string): Promise<boolean> {
    try {
      const pepper = this.getPepper();
      const argon2 = await getArgon2();
      return await argon2.verify(pinHash, enteredPin + pepper);
    } catch (err: any) {
      this.logger.error(`Argon2 verification failed: ${err.message}`);
      return false;
    }
  }

  // -------------------------------------------------------------
  // ITEM-LEVEL PICKUP VERIFICATION (BURSAR / ADMIN)
  // -------------------------------------------------------------

  async verifyPickupAndFulfill(
    bursarUserId: string,
    orderId: string,
    dto: VerifyPickupPinDto
  ) {
    return db.$transaction(async (tx) => {
      // 1. Lock order row
      const [order] = await tx.$queryRaw<Array<{
        id: string;
        tenantId: string;
        schoolId: string;
        orderNumber: string;
        status: MarketOrderStatus;
        collectionPinHash: string;
        failedCollectionAttempts: number;
        collectionLockedUntil: Date | null;
        isCollectionPinUsed: boolean;
      }>>`
        SELECT id, "tenantId", "schoolId", "orderNumber", status, "collectionPinHash", 
               "failedCollectionAttempts", "collectionLockedUntil", "isCollectionPinUsed"
        FROM "market_orders"
        WHERE id = ${orderId} AND "schoolId" = ${dto.schoolId}
        FOR UPDATE;
      `;

      if (!order) {
        throw new NotFoundException("Order not found.");
      }

      // 2. Validate Order Status Eligibility
      if (
        order.status !== MarketOrderStatus.PAID &&
        order.status !== MarketOrderStatus.PROCESSING &&
        order.status !== MarketOrderStatus.READY_FOR_PICKUP &&
        order.status !== MarketOrderStatus.PARTIALLY_FULFILLED
      ) {
        throw new BadRequestException(`Cannot fulfill an order in ${order.status} status.`);
      }

      // 3. Lockout Rate Limiting Guard
      if (order.collectionLockedUntil && new Date(order.collectionLockedUntil) > new Date()) {
        const remainingMinutes = Math.ceil(
          (new Date(order.collectionLockedUntil).getTime() - Date.now()) / (60 * 1000)
        );
        throw new HttpException(
          `Pickup verification is temporarily locked due to excessive failed attempts. Try again in ${remainingMinutes} minute(s).`,
          HttpStatus.TOO_MANY_REQUESTS
        );
      }

      // 4. One-time-use Replay Guard
      if (order.isCollectionPinUsed) {
        throw new ConflictException(
          "The collection PIN for this batch has already been used. The guardian must regenerate a new PIN for remaining items."
        );
      }

      // 5. Verify Entered PIN
      const isMatch = await this.verifyPinHash(order.collectionPinHash, dto.pin);
      if (!isMatch) {
        const attempts = order.failedCollectionAttempts + 1;
        const lockUntil = attempts >= 3 ? new Date(Date.now() + 15 * 60 * 1000) : null;

        await tx.marketOrder.update({
          where: { id: order.id },
          data: {
            failedCollectionAttempts: attempts,
            collectionLockedUntil: lockUntil,
          },
        });

        // Audit failed attempt
        await tx.marketOrderStatusLog.create({
          data: {
            tenantId: order.tenantId,
            schoolId: order.schoolId,
            orderId: order.id,
            oldStatus: order.status,
            newStatus: order.status,
            changedById: bursarUserId,
            reason: "FAILED_COLLECTION_PIN_ATTEMPT",
            metadata: { attempts, lockedUntil: lockUntil?.toISOString() || null },
          },
        });

        if (attempts >= 3) {
          throw new HttpException(
            "Incorrect collection PIN. Maximum attempts exceeded. Pickup verification is locked for 15 minutes.",
            HttpStatus.TOO_MANY_REQUESTS
          );
        }

        throw new UnauthorizedException(
          `Incorrect collection PIN. Attempt ${attempts} of 3 before lockout.`
        );
      }

      // 6. Reset Failed Attempts on Success
      await tx.marketOrder.update({
        where: { id: order.id },
        data: {
          failedCollectionAttempts: 0,
          collectionLockedUntil: null,
        },
      });

      // 7. Resolve Target Items for Handover
      // Note: market_order_items is a Tier 1 append-only ledger; fulfillment tracking is maintained
      // immutably via market_order_status_logs metadata and market_orders status.
      const allItems = await tx.marketOrderItem.findMany({
        where: { orderId: order.id },
      });

      const previousLogs = await tx.marketOrderStatusLog.findMany({
        where: { orderId: order.id },
      });
      const fulfilledItemIds = new Set<string>();
      for (const log of previousLogs) {
        const meta = log.metadata as any;
        if (meta && Array.isArray(meta.fulfilledItemIds)) {
          for (const id of meta.fulfilledItemIds) {
            fulfilledItemIds.add(id);
          }
        }
      }

      let itemsToFulfill = allItems.filter((i) => !fulfilledItemIds.has(i.id));
      if (dto.itemIds && dto.itemIds.length > 0) {
        itemsToFulfill = itemsToFulfill.filter((i) => dto.itemIds!.includes(i.id));
      }

      if (itemsToFulfill.length === 0) {
        throw new BadRequestException("All specified items have already been fulfilled.");
      }

      // Record newly fulfilled item IDs
      for (const item of itemsToFulfill) {
        fulfilledItemIds.add(item.id);
      }

      // 8. Re-evaluate remaining unfulfilled items
      const remainingUnfulfilledCount = allItems.filter((i) => !fulfilledItemIds.has(i.id)).length;

      const isCompleteFulfillment = remainingUnfulfilledCount === 0;
      const nextStatus = isCompleteFulfillment
        ? MarketOrderStatus.FULFILLED
        : MarketOrderStatus.PARTIALLY_FULFILLED;

      // Invalidate the current PIN to prevent re-use of the same token
      await tx.marketOrder.update({
        where: { id: order.id },
        data: {
          status: nextStatus,
          isCollectionPinUsed: true, // Used for this handover event
          fulfilledById: isCompleteFulfillment ? bursarUserId : order.status === MarketOrderStatus.PARTIALLY_FULFILLED ? undefined : bursarUserId,
          fulfilledAt: isCompleteFulfillment ? new Date() : undefined,
        },
      });

      // 9. Immutable Audit Status Log
      await tx.marketOrderStatusLog.create({
        data: {
          tenantId: order.tenantId,
          schoolId: order.schoolId,
          orderId: order.id,
          oldStatus: order.status,
          newStatus: nextStatus,
          changedById: bursarUserId,
          reason: isCompleteFulfillment ? "ORDER_FULFILLED_COMPLETELY" : "PARTIAL_FULFILLMENT_RECORDED",
          metadata: {
            fulfilledItemIds: Array.from(fulfilledItemIds),
            batchFulfilledItemIds: itemsToFulfill.map((i) => i.id),
            remainingUnfulfilledCount,
            bursarUserId,
          },
        },
      });

      return {
        success: true,
        orderId: order.id,
        orderNumber: order.orderNumber,
        status: nextStatus,
        fulfilledItemsCount: itemsToFulfill.length,
        remainingUnfulfilledCount,
        isFullyFulfilled: isCompleteFulfillment,
        message: isCompleteFulfillment
          ? "All items fulfilled successfully. Order closed."
          : `Partial pickup verified (${itemsToFulfill.length} items). ${remainingUnfulfilledCount} item(s) remain unfulfilled.`,
      };
    });
  }

  // -------------------------------------------------------------
  // GUARDIAN PIN REGENERATION (AUTHENTICATED SELF-SERVICE)
  // -------------------------------------------------------------

  async regeneratePin(guardianUserId: string, schoolId: string, orderId: string) {
    const guardian = await db.guardian.findFirst({
      where: { userId: guardianUserId },
    });
    if (!guardian) {
      throw new UnauthorizedException("Guardian profile not found.");
    }

    const order = await db.marketOrder.findFirst({
      where: {
        id: orderId,
        schoolId,
        guardianId: guardian.id,
      },
      include: { items: true },
    });

    if (!order) {
      throw new NotFoundException("Order not found.");
    }

    // Active lockout guard: prevent bypassing brute-force lockout by regenerating PIN
    if (order.collectionLockedUntil && new Date(order.collectionLockedUntil) > new Date()) {
      const remainingMinutes = Math.ceil(
        (new Date(order.collectionLockedUntil).getTime() - Date.now()) / 60000
      );
      throw new HttpException(
        `Pickup verification is currently locked due to failed attempts. Try again in ${remainingMinutes} minute(s).`,
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    // Only paid orders with remaining unfulfilled items qualify
    if (
      order.status !== MarketOrderStatus.PAID &&
      order.status !== MarketOrderStatus.PROCESSING &&
      order.status !== MarketOrderStatus.READY_FOR_PICKUP &&
      order.status !== MarketOrderStatus.PARTIALLY_FULFILLED
    ) {
      throw new BadRequestException(
        `Cannot regenerate PIN for an order in ${order.status} status.`
      );
    }

    const hasUnfulfilledItems = order.items.some((i) => !i.isFulfilled);
    if (!hasUnfulfilledItems) {
      throw new BadRequestException("All items in this order are already fulfilled.");
    }

    // Generate fresh PIN
    const { rawPin, pinHash } = await this.generatePin();

    await db.$transaction(async (tx) => {
      await tx.marketOrder.update({
        where: { id: order.id },
        data: {
          collectionPinHash: pinHash,
          isCollectionPinUsed: false, // Reset one-time-use flag for new PIN
          failedCollectionAttempts: 0,
          collectionLockedUntil: null, // Clear any prior lockouts
        },
      });

      await tx.marketOrderStatusLog.create({
        data: {
          tenantId: order.tenantId,
          schoolId: order.schoolId,
          orderId: order.id,
          oldStatus: order.status,
          newStatus: order.status,
          changedById: guardianUserId,
          reason: "GUARDIAN_PIN_REGENERATED",
        },
      });
    });

    return {
      success: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      collectionPin: rawPin, // Returned ONCE upon regeneration
      message: "New 6-digit collection PIN generated. Please write it down or screenshot it.",
    };
  }
}
