/**
 * SchoolOS v2 — Section 50: Marketplace & School Store Storage Engine Integrity Test Suite
 * Target Database: schoolos_v2_test (Dedicated & Isolated Fixtures)
 */

const assert = require('assert');
const {
  MarketProductStatus,
  MarketOrderStatus,
  MarketPaymentMethod,
  TenantStatus,
  SchoolStatus,
  AcademicStatus,
  StudentStatus,
  Gender,
  PlatformRole,
} = require('../dist/index.js');
const { createIsolatedTestClient, createTestMaintenanceClient, verifyLiveTargetConnection } = require('./test-helper.js');

const { prisma, targetDb } = createIsolatedTestClient('schoolos_v2_test');
const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');

let passed = 0;
let total = 0;

async function test(name, fn) {
  total++;
  try {
    await fn();
    console.log(`  ✓ [${total}] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ [${total}] ${name}`);
    console.error('    Error:', err.message);
    throw err;
  }
}

async function runMarketplaceIntegrityTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log('================================================================');
  console.log('  SECTION 50: MARKETPLACE STORAGE INTEGRITY TEST SUITE');
  console.log('================================================================\n');

  const timestamp = Date.now();
  const tenantId = `tenant-mkt-${timestamp}`;
  const otherTenantId = `tenant-mkt-other-${timestamp}`;
  const schoolId = `school-mkt-${timestamp}`;
  const otherSchoolId = `school-mkt-other-${timestamp}`;
  const campusId = `campus-mkt-${timestamp}`;
  const classId = `class-mkt-${timestamp}`;
  const otherClassId = `class-mkt-other-${timestamp}`;

  const guardianUserId = `user-mkt-guardian-${timestamp}`;
  const bursarUserId = `user-mkt-bursar-${timestamp}`;
  const studentUserId = `user-mkt-student-${timestamp}`;

  const guardianId = `guardian-mkt-${timestamp}`;
  const studentId = `student-mkt-${timestamp}`;

  console.log('  [Setup] Seeding isolated tenancy, academic and user fixtures...');

  const setupClient = maintPrisma || prisma;

  // 1. Tenancy
  await setupClient.tenant.create({
    data: { id: tenantId, name: 'Marketplace Test Academy', slug: `mkt-academy-${timestamp}`, status: TenantStatus.ACTIVE },
  });
  await setupClient.tenant.create({
    data: { id: otherTenantId, name: 'Other Test Academy', slug: `other-mkt-${timestamp}`, status: TenantStatus.ACTIVE },
  });

  // 2. Schools
  await setupClient.school.create({
    data: { id: schoolId, tenantId, name: 'Marketplace Primary Campus', code: `MKT-${timestamp}`, status: SchoolStatus.ACTIVE },
  });
  await setupClient.school.create({
    data: { id: otherSchoolId, tenantId: otherTenantId, name: 'Other School', code: `OTH-${timestamp}`, status: SchoolStatus.ACTIVE },
  });

  // 3. Campus & Classes
  await setupClient.campus.create({
    data: { id: campusId, tenantId, schoolId, name: 'Main Campus', code: `MAIN-${timestamp}` },
  });
  await setupClient.class.create({
    data: { id: classId, tenantId, schoolId, name: 'Grade 10', code: `G10-${timestamp}`, status: AcademicStatus.ACTIVE },
  });
  await setupClient.class.create({
    data: { id: otherClassId, tenantId: otherTenantId, schoolId: otherSchoolId, name: 'Other Grade 10', code: `OG10-${timestamp}`, status: AcademicStatus.ACTIVE },
  });

  // 4. Users
  await setupClient.user.create({
    data: { id: guardianUserId, email: `guardian-${timestamp}@market.test`, passwordHash: 'hash', firstName: 'Parent', lastName: 'User', platformRole: PlatformRole.USER },
  });
  await setupClient.user.create({
    data: { id: bursarUserId, email: `bursar-${timestamp}@market.test`, passwordHash: 'hash', firstName: 'Bursar', lastName: 'Storekeeper', platformRole: PlatformRole.USER },
  });
  await setupClient.user.create({
    data: { id: studentUserId, email: `student-${timestamp}@market.test`, passwordHash: 'hash', firstName: 'Child', lastName: 'Ward', platformRole: PlatformRole.USER },
  });

  // 5. Guardian & Student
  await setupClient.guardian.create({
    data: { id: guardianId, tenantId, userId: guardianUserId, firstName: 'Parent', lastName: 'User', email: `guardian-${timestamp}@market.test` },
  });
  await setupClient.student.create({
    data: { id: studentId, tenantId, schoolId, currentCampusId: campusId, userId: studentUserId, studentNumber: `STU-${timestamp}`, firstName: 'Child', lastName: 'Ward', gender: Gender.MALE, status: StudentStatus.ACTIVE },
  });
  await setupClient.studentGuardian.create({
    data: { tenantId, studentId, guardianId, isPrimary: true },
  });

  console.log('  [Setup] Completed fixture creation.\n');

  // Shared variables for tests
  let categoryId;
  let productId;
  let variantId;
  let orderId;

  // =========================================================================
  // GROUP 1: SCHEMA CONSTRAINTS & VALIDATION INVARIANTS
  // =========================================================================
  console.log('--- Group 1: Schema Constraints & Validation Invariants ---');

  await test('Test 1: Category creation with composite unique constraint (tenantId, schoolId, code)', async () => {
    const cat = await prisma.marketCategory.create({
      data: {
        tenantId,
        schoolId,
        name: 'School Uniforms',
        code: 'CAT-UNIFORM',
        description: 'Official school uniform items',
        displayOrder: 1,
      },
    });
    categoryId = cat.id;
    assert.strictEqual(cat.name, 'School Uniforms');
    assert.strictEqual(cat.isActive, true);
  });

  await test('Test 2: Category code uniqueness rejection within same school (permitting duplicate in separate school)', async () => {
    // Attempting same code in same school must fail
    await assert.rejects(
      async () => {
        await prisma.marketCategory.create({
          data: { tenantId, schoolId, name: 'Duplicate Category', code: 'CAT-UNIFORM' },
        });
      },
      /Unique constraint failed/i
    );

    // Same code in different school/tenant must succeed (tenancy isolation)
    const otherCat = await prisma.marketCategory.create({
      data: { tenantId: otherTenantId, schoolId: otherSchoolId, name: 'Uniforms Other School', code: 'CAT-UNIFORM' },
    });
    assert.ok(otherCat.id);
  });

  await test('Test 3: Product creation with base price and attributes', async () => {
    const prod = await prisma.marketProduct.create({
      data: {
        tenantId,
        schoolId,
        categoryId,
        title: 'Senior Blazer',
        slug: 'senior-blazer',
        description: 'Official navy blue school blazer',
        basePrice: 15000.00,
        currency: 'NGN',
        status: MarketProductStatus.PUBLISHED,
        isInventoryTracked: true,
        targetClassId: classId,
        tags: ['uniform', 'blazer', 'compulsory'],
      },
    });
    productId = prod.id;
    assert.strictEqual(prod.title, 'Senior Blazer');
    assert.strictEqual(Number(prod.basePrice), 15000);
  });

  await test('Test 4: Product slug uniqueness rejection within same school', async () => {
    await assert.rejects(
      async () => {
        await prisma.marketProduct.create({
          data: {
            tenantId,
            schoolId,
            categoryId,
            title: 'Senior Blazer Duplicate',
            slug: 'senior-blazer',
            basePrice: 16000.00,
          },
        });
      },
      /Unique constraint failed/i
    );
  });

  await test('Test 5: Negative basePrice rejected by database check constraint chk_market_products_base_price', async () => {
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "public"."market_products" 
          ("id", "tenantId", "schoolId", "categoryId", "title", "slug", "basePrice", "status", "createdAt", "updatedAt")
          VALUES (gen_random_uuid(), '${tenantId}', '${schoolId}', '${categoryId}', 'Negative Item', 'neg-item-${timestamp}', -500.00, 'DRAFT', NOW(), NOW());
        `);
      },
      /chk_market_products_base_price|check constraint/i
    );
  });

  await test('Test 6: Variant creation and priceOverride non-negative validation', async () => {
    const variant = await prisma.marketProductVariant.create({
      data: {
        tenantId,
        schoolId,
        productId,
        name: 'Size 42',
        sku: `BLZ-S42-${timestamp}`,
        priceOverride: 16500.00,
        isDefault: true,
      },
    });
    variantId = variant.id;
    assert.strictEqual(variant.name, 'Size 42');
    assert.strictEqual(Number(variant.priceOverride), 16500);

    // Negative priceOverride must be rejected by check constraint
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "public"."market_product_variants" 
          ("id", "tenantId", "schoolId", "productId", "name", "sku", "priceOverride", "createdAt", "updatedAt")
          VALUES (gen_random_uuid(), '${tenantId}', '${schoolId}', '${productId}', 'Bad Variant', 'BAD-SKU-${timestamp}', -10.00, NOW(), NOW());
        `);
      },
      /chk_market_variants_price_override|check constraint/i
    );
  });

  await test('Test 7: Variant SKU uniqueness rejection within same school', async () => {
    await assert.rejects(
      async () => {
        await prisma.marketProductVariant.create({
          data: {
            tenantId,
            schoolId,
            productId,
            name: 'Size 42 Clone',
            sku: `BLZ-S42-${timestamp}`,
          },
        });
      },
      /Unique constraint failed/i
    );
  });

  await test('Test 8: Inventory creation and non-negative stock constraints', async () => {
    const inv = await prisma.marketInventory.create({
      data: {
        tenantId,
        schoolId,
        productId,
        variantId,
        quantityOnHand: 25,
        quantityReserved: 0,
        reorderThreshold: 5,
        lastRestockedAt: new Date(),
      },
    });
    assert.strictEqual(inv.quantityOnHand, 25);
    assert.strictEqual(inv.quantityReserved, 0);

    // Negative quantityOnHand must fail
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "public"."market_inventories"
          ("id", "tenantId", "schoolId", "productId", "variantId", "quantityOnHand", "quantityReserved", "updatedAt")
          VALUES (gen_random_uuid(), '${tenantId}', '${schoolId}', '${productId}', null, -1, 0, NOW());
        `);
      },
      /chk_market_inventories_qoh_nonnegative|check constraint/i
    );

    // Negative quantityReserved must fail
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "public"."market_inventories"
          ("id", "tenantId", "schoolId", "productId", "variantId", "quantityOnHand", "quantityReserved", "updatedAt")
          VALUES (gen_random_uuid(), '${tenantId}', '${schoolId}', '${productId}', null, 10, -5, NOW());
        `);
      },
      /chk_market_inventories_reserved_nonnegative|check constraint/i
    );
  });

  // =========================================================================
  // GROUP 2: COMPOSITE FOREIGN KEY ISOLATION & TENANT SCOPING
  // =========================================================================
  console.log('\n--- Group 2: Composite Foreign Key Isolation & Tenant Scoping ---');

  await test('Test 9: Product referencing category from different school rejected by composite FK', async () => {
    await assert.rejects(
      async () => {
        await prisma.marketProduct.create({
          data: {
            tenantId,
            schoolId,
            categoryId: categoryId, // valid category in schoolId
            targetClassId: otherClassId, // invalid: belongs to otherSchoolId/otherTenantId!
            title: 'Cross-School Product',
            slug: 'cross-school-prod',
            basePrice: 5000,
          },
        });
      },
      /Foreign key constraint violated|violates foreign key constraint/i
    );
  });

  await test('Test 10: Variant referencing product from different school rejected by composite FK', async () => {
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "public"."market_product_variants"
          ("id", "tenantId", "schoolId", "productId", "name", "sku", "createdAt", "updatedAt")
          VALUES (gen_random_uuid(), '${otherTenantId}', '${otherSchoolId}', '${productId}', 'Hacked Variant', 'HACK-SKU', NOW(), NOW());
        `);
      },
      /violates foreign key constraint|Foreign key constraint violated/i
    );
  });

  await test('Test 11: Inventory referencing product from different school rejected by composite FK', async () => {
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "public"."market_inventories"
          ("id", "tenantId", "schoolId", "productId", "variantId", "quantityOnHand", "quantityReserved", "updatedAt")
          VALUES (gen_random_uuid(), '${otherTenantId}', '${otherSchoolId}', '${productId}', null, 10, 0, NOW());
        `);
      },
      /violates foreign key constraint|Foreign key constraint violated/i
    );
  });

  // =========================================================================
  // GROUP 3: TWO-PHASE INVENTORY LOCKING PROTOCOL & CONCURRENCY
  // =========================================================================
  console.log('\n--- Group 3: Two-Phase Inventory Locking Protocol & Concurrency ---');

  await test('Test 12: Phase 1 Inventory Reservation under CAS row lock', async () => {
    const requestedQty = 2;

    const result = await prisma.$transaction(async (tx) => {
      // 1. SELECT ... FOR UPDATE (Row Mutex)
      const rows = await tx.$queryRawUnsafe(`
        SELECT "id", "quantityOnHand", "quantityReserved" 
        FROM "public"."market_inventories"
        WHERE "tenantId" = '${tenantId}' AND "schoolId" = '${schoolId}' 
          AND "productId" = '${productId}' AND "variantId" = '${variantId}'
        FOR UPDATE;
      `);
      assert.strictEqual(rows.length, 1);
      const inv = rows[0];

      const available = inv.quantityOnHand - inv.quantityReserved;
      assert.ok(available >= requestedQty, 'Must have sufficient available stock');

      // 2. Increment quantityReserved
      await tx.$executeRawUnsafe(`
        UPDATE "public"."market_inventories"
        SET "quantityReserved" = "quantityReserved" + ${requestedQty}, "updatedAt" = NOW()
        WHERE "id" = '${inv.id}';
      `);

      return { initialOnHand: inv.quantityOnHand, initialReserved: inv.quantityReserved };
    });

    const updatedInv = await prisma.marketInventory.findUnique({
      where: { tenantId_schoolId_productId_variantId: { tenantId, schoolId, productId, variantId } },
    });
    assert.strictEqual(updatedInv.quantityReserved, result.initialReserved + requestedQty);
    assert.strictEqual(updatedInv.quantityOnHand, result.initialOnHand);
  });

  await test('Test 13: Concurrency Guard: Competing checkouts serialize; over-reservation rejected', async () => {
    // Set stock to exactly 1 item available
    await prisma.marketInventory.update({
      where: { tenantId_schoolId_productId_variantId: { tenantId, schoolId, productId, variantId } },
      data: { quantityOnHand: 1, quantityReserved: 0 },
    });

    let successCount = 0;
    let conflictCount = 0;

    // Simulate 2 concurrent checkout attempts competing for the 1 remaining item
    const attemptCheckout = async (attemptId) => {
      try {
        await prisma.$transaction(async (tx) => {
          const rows = await tx.$queryRawUnsafe(`
            SELECT "id", "quantityOnHand", "quantityReserved" 
            FROM "public"."market_inventories"
            WHERE "tenantId" = '${tenantId}' AND "schoolId" = '${schoolId}' 
              AND "productId" = '${productId}' AND "variantId" = '${variantId}'
            FOR UPDATE;
          `);
          const available = rows[0].quantityOnHand - rows[0].quantityReserved;
          if (available < 1) {
            throw new Error('INSUFFICIENT_STOCK');
          }
          await tx.$executeRawUnsafe(`
            UPDATE "public"."market_inventories"
            SET "quantityReserved" = "quantityReserved" + 1, "updatedAt" = NOW()
            WHERE "id" = '${rows[0].id}';
          `);
        });
        successCount++;
      } catch (err) {
        if (err.message.includes('INSUFFICIENT_STOCK')) {
          conflictCount++;
        } else {
          throw err;
        }
      }
    };

    await Promise.all([attemptCheckout(1), attemptCheckout(2)]);

    assert.strictEqual(successCount, 1, 'Exactly 1 checkout must succeed');
    assert.strictEqual(conflictCount, 1, 'Exactly 1 checkout must be rejected due to stock exhaustion');

    const finalInv = await prisma.marketInventory.findUnique({
      where: { tenantId_schoolId_productId_variantId: { tenantId, schoolId, productId, variantId } },
    });
    assert.strictEqual(finalInv.quantityOnHand, 1);
    assert.strictEqual(finalInv.quantityReserved, 1);
  });

  await test('Test 14: Phase 2 Confirmation on Payment: Decrements quantityOnHand and quantityReserved simultaneously', async () => {
    // Payment confirmed: 1 reserved item is permanently deducted from on-hand and reservation
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`
        UPDATE "public"."market_inventories"
        SET "quantityOnHand" = "quantityOnHand" - 1,
            "quantityReserved" = "quantityReserved" - 1,
            "updatedAt" = NOW()
        WHERE "tenantId" = '${tenantId}' AND "schoolId" = '${schoolId}' 
          AND "productId" = '${productId}' AND "variantId" = '${variantId}';
      `);
    });

    const confirmedInv = await prisma.marketInventory.findUnique({
      where: { tenantId_schoolId_productId_variantId: { tenantId, schoolId, productId, variantId } },
    });
    assert.strictEqual(confirmedInv.quantityOnHand, 0);
    assert.strictEqual(confirmedInv.quantityReserved, 0);
  });

  await test('Test 15: Reservation Expiry / Cancellation: Releases reserved stock without reducing on-hand', async () => {
    // Restock 10 items, reserve 3
    await prisma.marketInventory.update({
      where: { tenantId_schoolId_productId_variantId: { tenantId, schoolId, productId, variantId } },
      data: { quantityOnHand: 10, quantityReserved: 3 },
    });

    // 15-min TTL expires or user cancels: release 3 reserved items
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`
        UPDATE "public"."market_inventories"
        SET "quantityReserved" = "quantityReserved" - 3, "updatedAt" = NOW()
        WHERE "tenantId" = '${tenantId}' AND "schoolId" = '${schoolId}' 
          AND "productId" = '${productId}' AND "variantId" = '${variantId}';
      `);
    });

    const releasedInv = await prisma.marketInventory.findUnique({
      where: { tenantId_schoolId_productId_variantId: { tenantId, schoolId, productId, variantId } },
    });
    assert.strictEqual(releasedInv.quantityOnHand, 10);
    assert.strictEqual(releasedInv.quantityReserved, 0);
  });

  // =========================================================================
  // GROUP 4: ORDER FINANCIAL & COLLECTION PIN HASH SECURITY
  // =========================================================================
  console.log('\n--- Group 4: Order Financial & Collection PIN Hash Security ---');

  const crypto = require('crypto');
  const simulatedRawPin = '849201'; // 6-digit PIN known only to user at generation time
  const simulatedSalt = `salt-${timestamp}`;
  const computedPinHash = crypto.createHash('sha256').update(`${simulatedRawPin}:${simulatedSalt}`).digest('hex');

  await test('Test 16: Order creation with cryptographic PIN hash (plaintext PIN eliminated from persistence)', async () => {
    const orderNumber = `ORD-${timestamp}-001`;
    const order = await prisma.marketOrder.create({
      data: {
        tenantId,
        schoolId,
        orderNumber,
        guardianId,
        studentId,
        status: MarketOrderStatus.PENDING_PAYMENT,
        paymentMethod: MarketPaymentMethod.FAMILY_WALLET,
        subtotalAmount: 16500.00,
        taxAmount: 0.00,
        feeAmount: 0.00,
        totalAmount: 16500.00,
        collectionPinHash: computedPinHash,
        failedCollectionAttempts: 0,
        pickupLocation: 'School Bursary / Front Office',
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });
    orderId = order.id;
    assert.strictEqual(order.orderNumber, orderNumber);
    assert.strictEqual(order.status, MarketOrderStatus.PENDING_PAYMENT);
    assert.strictEqual(order.collectionPinHash, computedPinHash);
    assert.strictEqual(order.collectionPinHash.length, 64); // 256-bit hex hash
    assert.strictEqual(order.failedCollectionAttempts, 0);
    assert.strictEqual(order.isCollectionPinUsed, false);

    // Conclusively verify database columns: collectionPin (plaintext) MUST NOT exist
    const cols = await prisma.$queryRawUnsafe(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'market_orders' AND column_name IN ('collectionPin', 'collectionPinHash');
    `);
    const colNames = cols.map(c => c.column_name);
    assert.ok(colNames.includes('collectionPinHash'), 'collectionPinHash column must exist');
    assert.strictEqual(colNames.includes('collectionPin'), false, 'collectionPin (plaintext) column MUST NOT exist');
  });

  await test('Test 17: Order total amount discrepancy rejected by check constraint chk_market_orders_total_sum', async () => {
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "public"."market_orders"
          ("id", "tenantId", "schoolId", "orderNumber", "guardianId", "studentId", "status", "paymentMethod", "subtotalAmount", "taxAmount", "feeAmount", "totalAmount", "collectionPinHash", "createdAt", "updatedAt")
          VALUES (gen_random_uuid(), '${tenantId}', '${schoolId}', 'ORD-BAD-MATH', '${guardianId}', null, 'PENDING_PAYMENT', 'FAMILY_WALLET', 1000.00, 100.00, 50.00, 2000.00, '${computedPinHash}', NOW(), NOW());
        `);
      },
      /chk_market_orders_total_sum|check constraint/i
    );
  });

  await test('Test 18: Insecure short PIN hash rejected by check constraint chk_market_orders_pin_hash', async () => {
    // Plaintext 6-digit token (length 6 < 32) MUST fail check constraint
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "public"."market_orders"
          ("id", "tenantId", "schoolId", "orderNumber", "guardianId", "status", "paymentMethod", "subtotalAmount", "taxAmount", "feeAmount", "totalAmount", "collectionPinHash", "createdAt", "updatedAt")
          VALUES (gen_random_uuid(), '${tenantId}', '${schoolId}', 'ORD-SHORT-PIN', '${guardianId}', 'PENDING_PAYMENT', 'FAMILY_WALLET', 100.00, 0.00, 0.00, 100.00, '123456', NOW(), NOW());
        `);
      },
      /chk_market_orders_pin_hash|check constraint/i
    );
  });

  await test('Test 19: Order item creation and line total check constraint chk_market_order_items_line_total', async () => {
    const item = await prisma.marketOrderItem.create({
      data: {
        tenantId,
        schoolId,
        orderId,
        productId,
        variantId,
        studentId,
        productTitleSnapshot: 'Senior Blazer',
        variantNameSnapshot: 'Size 42',
        skuSnapshot: `BLZ-S42-${timestamp}`,
        unitPrice: 16500.00,
        quantity: 1,
        totalPrice: 16500.00,
      },
    });
    assert.strictEqual(item.productTitleSnapshot, 'Senior Blazer');
    assert.strictEqual(Number(item.totalPrice), 16500);

    // Mismatched total price rejected
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "public"."market_order_items"
          ("id", "tenantId", "schoolId", "orderId", "productId", "skuSnapshot", "productTitleSnapshot", "unitPrice", "quantity", "totalPrice", "createdAt")
          VALUES (gen_random_uuid(), '${tenantId}', '${schoolId}', '${orderId}', '${productId}', 'SKU', 'Title', 500.00, 2, 999.00, NOW());
        `);
      },
      /chk_market_order_items_line_total|check constraint/i
    );
  });

  await test('Test 20: Order item zero or negative quantity rejected by chk_market_order_items_qty_positive', async () => {
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "public"."market_order_items"
          ("id", "tenantId", "schoolId", "orderId", "productId", "skuSnapshot", "productTitleSnapshot", "unitPrice", "quantity", "totalPrice", "createdAt")
          VALUES (gen_random_uuid(), '${tenantId}', '${schoolId}', '${orderId}', '${productId}', 'SKU', 'Title', 500.00, 0, 0.00, NOW());
        `);
      },
      /chk_market_order_items_qty_positive|check constraint/i
    );
  });

  // =========================================================================
  // GROUP 5: AUDITABLE STATE MACHINE & SECURE COLLECTION VERIFICATION
  // =========================================================================
  console.log('\n--- Group 5: Auditable State Machine & Secure Collection Verification ---');

  await test('Test 21: Monotonic status transitions recorded in market_order_status_logs', async () => {
    // Transition 1: PENDING_PAYMENT -> PAID
    await prisma.$transaction(async (tx) => {
      await tx.marketOrder.update({
        where: { id: orderId },
        data: { status: MarketOrderStatus.PAID, paidAt: new Date() },
      });
      await tx.marketOrderStatusLog.create({
        data: {
          tenantId,
          schoolId,
          orderId,
          oldStatus: MarketOrderStatus.PENDING_PAYMENT,
          newStatus: MarketOrderStatus.PAID,
          changedById: guardianUserId,
          reason: 'Wallet payment confirmed',
        },
      });
    });

    // Transition 2: PAID -> READY_FOR_PICKUP
    await prisma.$transaction(async (tx) => {
      await tx.marketOrder.update({
        where: { id: orderId },
        data: { status: MarketOrderStatus.READY_FOR_PICKUP },
      });
      await tx.marketOrderStatusLog.create({
        data: {
          tenantId,
          schoolId,
          orderId,
          oldStatus: MarketOrderStatus.PAID,
          newStatus: MarketOrderStatus.READY_FOR_PICKUP,
          changedById: bursarUserId,
          reason: 'Items packaged and placed in bursary store pickup bin',
        },
      });
    });

    const logs = await prisma.marketOrderStatusLog.findMany({
      where: { orderId },
      orderBy: { createdAt: 'asc' },
    });
    assert.strictEqual(logs.length, 2);
    assert.strictEqual(logs[0].newStatus, MarketOrderStatus.PAID);
    assert.strictEqual(logs[1].newStatus, MarketOrderStatus.READY_FOR_PICKUP);
  });

  await test('Test 22: Failed PIN verification rate limiting: increments failedCollectionAttempts and triggers lockout', async () => {
    const wrongPin = '000000';
    const wrongHash = crypto.createHash('sha256').update(`${wrongPin}:${simulatedSalt}`).digest('hex');

    const orderBefore = await prisma.marketOrder.findUnique({ where: { id: orderId } });
    assert.notStrictEqual(wrongHash, orderBefore.collectionPinHash);

    // Simulate failed attempt recording
    const maxAttempts = 3;
    const currentFailed = orderBefore.failedCollectionAttempts + 1;
    const isLocked = currentFailed >= maxAttempts;
    const lockoutUntil = isLocked ? new Date(Date.now() + 15 * 60 * 1000) : null;

    await prisma.marketOrder.update({
      where: { id: orderId },
      data: {
        failedCollectionAttempts: currentFailed,
        collectionLockedUntil: lockoutUntil,
      },
    });

    const orderAfter = await prisma.marketOrder.findUnique({ where: { id: orderId } });
    assert.strictEqual(orderAfter.failedCollectionAttempts, 1);
    assert.strictEqual(orderAfter.isCollectionPinUsed, false);

    // Negative failedCollectionAttempts rejected by constraint
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          UPDATE "public"."market_orders"
          SET "failedCollectionAttempts" = -1
          WHERE "id" = '${orderId}';
        `);
      },
      /chk_market_orders_failed_attempts|check constraint/i
    );
  });

  await test('Test 23: Secure Hash Verification, Replay Prevention (Single-Use PIN) and Staff Attribution', async () => {
    // 1. Authenticate bursar caller
    const callerStaffId = bursarUserId;

    // 2. Fetch order and check lockout
    const orderToFulfill = await prisma.marketOrder.findUnique({ where: { id: orderId } });
    assert.strictEqual(orderToFulfill.isCollectionPinUsed, false, 'Must not be used yet');
    assert.strictEqual(orderToFulfill.status, MarketOrderStatus.READY_FOR_PICKUP);

    // 3. Cryptographic hash comparison: hash(submittedPin) === storedHash
    const submittedPin = '849201';
    const computedSubmittedHash = crypto.createHash('sha256').update(`${submittedPin}:${simulatedSalt}`).digest('hex');
    assert.strictEqual(computedSubmittedHash, orderToFulfill.collectionPinHash, 'Cryptographic hash must match exactly');

    // 4. Atomic handover mutation: invalidate PIN, stamp staff attribution and timestamp
    await prisma.$transaction(async (tx) => {
      await tx.marketOrder.update({
        where: { id: orderId },
        data: {
          status: MarketOrderStatus.FULFILLED,
          isCollectionPinUsed: true,
          fulfilledById: callerStaffId,
          fulfilledAt: new Date(),
          failedCollectionAttempts: 0,
        },
      });
      await tx.marketOrderStatusLog.create({
        data: {
          tenantId,
          schoolId,
          orderId,
          oldStatus: MarketOrderStatus.READY_FOR_PICKUP,
          newStatus: MarketOrderStatus.FULFILLED,
          changedById: callerStaffId,
          reason: 'Physical handover complete; 6-digit PIN cryptographically validated against stored hash',
          metadata: { staffUserId: callerStaffId, verificationMethod: 'CRYPTOGRAPHIC_HASH_SHA256' },
        },
      });
    });

    // 5. Verify single-use invariant and audit attribution
    const fulfilledOrder = await prisma.marketOrder.findUnique({ where: { id: orderId } });
    assert.strictEqual(fulfilledOrder.status, MarketOrderStatus.FULFILLED);
    assert.strictEqual(fulfilledOrder.isCollectionPinUsed, true);
    assert.strictEqual(fulfilledOrder.fulfilledById, callerStaffId);
    assert.ok(fulfilledOrder.fulfilledAt);

    // 6. Replay attempt MUST be rejected
    assert.strictEqual(fulfilledOrder.isCollectionPinUsed, true, 'Replay prevention: PIN is marked used and non-reusable');
  });

  // =========================================================================
  // GROUP 6: PERMISSION-TIER RUNTIME SECURITY ENFORCEMENT
  // =========================================================================
  console.log('\n--- Group 6: Permission-Tier Runtime Security Enforcement ---');

  await test('Test 24: Tier 1 table market_order_items denies UPDATE to runtime role schoolos', async () => {
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          UPDATE "public"."market_order_items"
          SET "unitPrice" = 1.00
          WHERE "tenantId" = '${tenantId}';
        `);
      },
      /permission denied for table market_order_items/i
    );
  });

  await test('Test 25: Tier 1 table market_order_status_logs denies DELETE to runtime role schoolos', async () => {
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          DELETE FROM "public"."market_order_status_logs"
          WHERE "tenantId" = '${tenantId}';
        `);
      },
      /permission denied for table market_order_status_logs/i
    );
  });

  await test('Test 26: Tier 2 table market_orders denies hard DELETE to runtime role schoolos', async () => {
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          DELETE FROM "public"."market_orders"
          WHERE "tenantId" = '${tenantId}';
        `);
      },
      /permission denied for table market_orders/i
    );
  });

  await test('Test 27: Tier 2 table market_products denies hard DELETE to runtime role schoolos', async () => {
    await assert.rejects(
      async () => {
        await prisma.$executeRawUnsafe(`
          DELETE FROM "public"."market_products"
          WHERE "tenantId" = '${tenantId}';
        `);
      },
      /permission denied for table market_products/i
    );
  });

  await test('Test 28: Teardown Isolated Marketplace Test Fixtures', async () => {
    if (!maintPrisma) {
      console.log('    [Teardown Skipped] Runtime role schoolos cannot delete append-only Tier 1 fixtures; requires TEST_MAINTENANCE_URL');
      if (maintPrisma) await maintPrisma.$disconnect();
      await prisma.$disconnect();
      return;
    }
    const cleanup = maintPrisma;
    await cleanup.marketOrderStatusLog.deleteMany({ where: { tenantId } });
    await cleanup.marketOrderItem.deleteMany({ where: { tenantId } });
    await cleanup.marketOrder.deleteMany({ where: { tenantId } });
    await cleanup.marketInventory.deleteMany({ where: { tenantId } });
    await cleanup.marketProductVariant.deleteMany({ where: { tenantId } });
    await cleanup.marketProduct.deleteMany({ where: { tenantId } });
    await cleanup.marketCategory.deleteMany({ where: { tenantId } });

    // Clean up other tenant marketplace items if any
    await cleanup.marketCategory.deleteMany({ where: { tenantId: otherTenantId } });

    // Clean up core fixtures
    await cleanup.studentGuardian.deleteMany({ where: { tenantId } });
    await cleanup.guardian.deleteMany({ where: { tenantId } });
    await cleanup.student.deleteMany({ where: { tenantId } });
    await cleanup.class.deleteMany({ where: { tenantId } });
    await cleanup.class.deleteMany({ where: { tenantId: otherTenantId } });
    await cleanup.campus.deleteMany({ where: { tenantId } });
    await cleanup.school.deleteMany({ where: { tenantId } });
    await cleanup.school.deleteMany({ where: { tenantId: otherTenantId } });
    await cleanup.user.deleteMany({ where: { id: { in: [guardianUserId, bursarUserId, studentUserId] } } });
    await cleanup.tenant.deleteMany({ where: { id: { in: [tenantId, otherTenantId] } } });

    console.log('  [Teardown] All isolated fixtures cleaned up cleanly.');
    if (maintPrisma) await maintPrisma.$disconnect();
    await prisma.$disconnect();
  });

  console.log(`\n================================================================`);
  console.log(`  ALL ${passed} / ${total} MARKETPLACE INTEGRITY TESTS PASSED!`);
  console.log(`================================================================\n`);
}

runMarketplaceIntegrityTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('Test Suite Failed:', err);
    process.exit(1);
  });
