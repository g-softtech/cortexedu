-- =========================================================================
-- Stage 2 Forward Migration: Add Marketplace & School Store Vertical
-- Target: SchoolOS v2 (PostgreSQL 16)
-- Target Database: schoolos_v2_test
-- =========================================================================

-- 1. Create Enums
DO $$ BEGIN
  CREATE TYPE "MarketProductStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "MarketOrderStatus" AS ENUM ('PENDING_PAYMENT', 'PAID', 'PROCESSING', 'READY_FOR_PICKUP', 'PARTIALLY_FULFILLED', 'FULFILLED', 'CANCELLED', 'REFUNDED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "MarketPaymentMethod" AS ENUM ('FAMILY_WALLET', 'GATEWAY_ONLINE', 'CASHIER_DESK');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 2. Create Table: market_categories
CREATE TABLE IF NOT EXISTS "public"."market_categories" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_categories_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "market_categories_tenantId_schoolId_id_key" UNIQUE ("tenantId", "schoolId", "id"),
    CONSTRAINT "market_categories_tenantId_schoolId_code_key" UNIQUE ("tenantId", "schoolId", "code")
);

CREATE INDEX IF NOT EXISTS "market_categories_tenantId_schoolId_idx" ON "public"."market_categories"("tenantId", "schoolId");

-- 3. Create Table: market_products
CREATE TABLE IF NOT EXISTS "public"."market_products" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "basePrice" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "imageUrl" TEXT,
    "galleryUrls" TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
    "targetClassId" TEXT,
    "status" "MarketProductStatus" NOT NULL DEFAULT 'DRAFT',
    "isInventoryTracked" BOOLEAN NOT NULL DEFAULT true,
    "allowBackorders" BOOLEAN NOT NULL DEFAULT false,
    "tags" TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_products_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "market_products_tenantId_schoolId_id_key" UNIQUE ("tenantId", "schoolId", "id"),
    CONSTRAINT "market_products_tenantId_schoolId_slug_key" UNIQUE ("tenantId", "schoolId", "slug"),
    CONSTRAINT "chk_market_products_base_price" CHECK ("basePrice" >= 0)
);

CREATE INDEX IF NOT EXISTS "market_products_tenantId_schoolId_status_idx" ON "public"."market_products"("tenantId", "schoolId", "status");
CREATE INDEX IF NOT EXISTS "market_products_tenantId_schoolId_categoryId_idx" ON "public"."market_products"("tenantId", "schoolId", "categoryId");
CREATE INDEX IF NOT EXISTS "market_products_targetClassId_idx" ON "public"."market_products"("targetClassId");

-- 4. Create Table: market_product_variants
CREATE TABLE IF NOT EXISTS "public"."market_product_variants" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "priceOverride" DECIMAL(12,2),
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_product_variants_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "market_product_variants_tenantId_schoolId_id_key" UNIQUE ("tenantId", "schoolId", "id"),
    CONSTRAINT "market_product_variants_tenantId_schoolId_sku_key" UNIQUE ("tenantId", "schoolId", "sku"),
    CONSTRAINT "chk_market_variants_price_override" CHECK ("priceOverride" IS NULL OR "priceOverride" >= 0)
);

CREATE INDEX IF NOT EXISTS "market_product_variants_productId_idx" ON "public"."market_product_variants"("productId");

-- 5. Create Table: market_inventories
CREATE TABLE IF NOT EXISTS "public"."market_inventories" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantId" TEXT,
    "quantityOnHand" INTEGER NOT NULL DEFAULT 0,
    "quantityReserved" INTEGER NOT NULL DEFAULT 0,
    "reorderThreshold" INTEGER NOT NULL DEFAULT 5,
    "lastRestockedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_inventories_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "market_inventories_tenantId_schoolId_id_key" UNIQUE ("tenantId", "schoolId", "id"),
    CONSTRAINT "market_inventories_tenantId_schoolId_productId_variantId_key" UNIQUE ("tenantId", "schoolId", "productId", "variantId"),
    CONSTRAINT "chk_market_inventories_qoh_nonnegative" CHECK ("quantityOnHand" >= 0),
    CONSTRAINT "chk_market_inventories_reserved_nonnegative" CHECK ("quantityReserved" >= 0),
    CONSTRAINT "chk_market_inventories_threshold_nonnegative" CHECK ("reorderThreshold" >= 0)
);

-- 6. Create Table: market_orders
CREATE TABLE IF NOT EXISTS "public"."market_orders" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "guardianId" TEXT NOT NULL,
    "studentId" TEXT,
    "status" "MarketOrderStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "paymentMethod" "MarketPaymentMethod" NOT NULL,
    "paymentReference" TEXT,
    "subtotalAmount" DECIMAL(12,2) NOT NULL,
    "taxAmount" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "feeAmount" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "totalAmount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "collectionPinHash" TEXT NOT NULL,
    "failedCollectionAttempts" INTEGER NOT NULL DEFAULT 0,
    "collectionLockedUntil" TIMESTAMP(3),
    "isCollectionPinUsed" BOOLEAN NOT NULL DEFAULT false,
    "pickupLocation" TEXT NOT NULL DEFAULT 'School Bursary / Front Office',
    "notes" TEXT,
    "paidAt" TIMESTAMP(3),
    "fulfilledAt" TIMESTAMP(3),
    "fulfilledById" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_orders_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "market_orders_tenantId_schoolId_id_key" UNIQUE ("tenantId", "schoolId", "id"),
    CONSTRAINT "market_orders_tenantId_schoolId_orderNumber_key" UNIQUE ("tenantId", "schoolId", "orderNumber"),
    CONSTRAINT "chk_market_orders_subtotal_nonnegative" CHECK ("subtotalAmount" >= 0),
    CONSTRAINT "chk_market_orders_tax_nonnegative" CHECK ("taxAmount" >= 0),
    CONSTRAINT "chk_market_orders_fee_nonnegative" CHECK ("feeAmount" >= 0),
    CONSTRAINT "chk_market_orders_total_nonnegative" CHECK ("totalAmount" >= 0),
    CONSTRAINT "chk_market_orders_total_sum" CHECK ("subtotalAmount" + "taxAmount" + "feeAmount" = "totalAmount"),
    CONSTRAINT "chk_market_orders_pin_hash" CHECK (length("collectionPinHash") >= 32),
    CONSTRAINT "chk_market_orders_failed_attempts" CHECK ("failedCollectionAttempts" >= 0)
);

CREATE INDEX IF NOT EXISTS "market_orders_tenantId_schoolId_status_idx" ON "public"."market_orders"("tenantId", "schoolId", "status");
CREATE INDEX IF NOT EXISTS "market_orders_guardianId_idx" ON "public"."market_orders"("guardianId");
CREATE INDEX IF NOT EXISTS "market_orders_studentId_idx" ON "public"."market_orders"("studentId");

-- 7. Create Table: market_order_items
CREATE TABLE IF NOT EXISTS "public"."market_order_items" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantId" TEXT,
    "studentId" TEXT,
    "productTitleSnapshot" TEXT NOT NULL,
    "variantNameSnapshot" TEXT,
    "skuSnapshot" TEXT NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "totalPrice" DECIMAL(12,2) NOT NULL,
    "isFulfilled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_order_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "market_order_items_tenantId_schoolId_id_key" UNIQUE ("tenantId", "schoolId", "id"),
    CONSTRAINT "chk_market_order_items_unit_price" CHECK ("unitPrice" >= 0),
    CONSTRAINT "chk_market_order_items_qty_positive" CHECK ("quantity" > 0),
    CONSTRAINT "chk_market_order_items_total_price" CHECK ("totalPrice" >= 0),
    CONSTRAINT "chk_market_order_items_line_total" CHECK ("unitPrice" * "quantity" = "totalPrice")
);

CREATE INDEX IF NOT EXISTS "market_order_items_orderId_idx" ON "public"."market_order_items"("orderId");

-- 8. Create Table: market_order_status_logs
CREATE TABLE IF NOT EXISTS "public"."market_order_status_logs" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "oldStatus" "MarketOrderStatus" NOT NULL,
    "newStatus" "MarketOrderStatus" NOT NULL,
    "changedById" TEXT,
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_order_status_logs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "market_order_status_logs_tenantId_schoolId_id_key" UNIQUE ("tenantId", "schoolId", "id")
);

CREATE INDEX IF NOT EXISTS "market_order_status_logs_orderId_idx" ON "public"."market_order_status_logs"("orderId");

-- 9. Add Foreign Key Constraints

-- market_categories FKs
ALTER TABLE "public"."market_categories"
    ADD CONSTRAINT "market_categories_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_categories"
    ADD CONSTRAINT "market_categories_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- market_products FKs
ALTER TABLE "public"."market_products"
    ADD CONSTRAINT "market_products_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_products"
    ADD CONSTRAINT "market_products_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_products"
    ADD CONSTRAINT "market_products_tenantId_schoolId_categoryId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "categoryId") REFERENCES "public"."market_categories"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."market_products"
    ADD CONSTRAINT "market_products_tenantId_schoolId_targetClassId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "targetClassId") REFERENCES "public"."classes"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- market_product_variants FKs
ALTER TABLE "public"."market_product_variants"
    ADD CONSTRAINT "market_product_variants_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_product_variants"
    ADD CONSTRAINT "market_product_variants_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_product_variants"
    ADD CONSTRAINT "market_product_variants_tenantId_schoolId_productId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "productId") REFERENCES "public"."market_products"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- market_inventories FKs
ALTER TABLE "public"."market_inventories"
    ADD CONSTRAINT "market_inventories_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_inventories"
    ADD CONSTRAINT "market_inventories_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_inventories"
    ADD CONSTRAINT "market_inventories_tenantId_schoolId_productId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "productId") REFERENCES "public"."market_products"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_inventories"
    ADD CONSTRAINT "market_inventories_tenantId_schoolId_variantId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "variantId") REFERENCES "public"."market_product_variants"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- market_orders FKs
ALTER TABLE "public"."market_orders"
    ADD CONSTRAINT "market_orders_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_orders"
    ADD CONSTRAINT "market_orders_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_orders"
    ADD CONSTRAINT "market_orders_guardianId_fkey"
    FOREIGN KEY ("guardianId") REFERENCES "public"."guardians"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."market_orders"
    ADD CONSTRAINT "market_orders_tenantId_schoolId_studentId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "public"."students"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "public"."market_orders"
    ADD CONSTRAINT "market_orders_fulfilledById_fkey"
    FOREIGN KEY ("fulfilledById") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- market_order_items FKs
ALTER TABLE "public"."market_order_items"
    ADD CONSTRAINT "market_order_items_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_order_items"
    ADD CONSTRAINT "market_order_items_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_order_items"
    ADD CONSTRAINT "market_order_items_tenantId_schoolId_orderId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "orderId") REFERENCES "public"."market_orders"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_order_items"
    ADD CONSTRAINT "market_order_items_tenantId_schoolId_productId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "productId") REFERENCES "public"."market_products"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."market_order_items"
    ADD CONSTRAINT "market_order_items_tenantId_schoolId_variantId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "variantId") REFERENCES "public"."market_product_variants"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "public"."market_order_items"
    ADD CONSTRAINT "market_order_items_tenantId_schoolId_studentId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "public"."students"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- market_order_status_logs FKs
ALTER TABLE "public"."market_order_status_logs"
    ADD CONSTRAINT "market_order_status_logs_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_order_status_logs"
    ADD CONSTRAINT "market_order_status_logs_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_order_status_logs"
    ADD CONSTRAINT "market_order_status_logs_tenantId_schoolId_orderId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "orderId") REFERENCES "public"."market_orders"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."market_order_status_logs"
    ADD CONSTRAINT "market_order_status_logs_changedById_fkey"
    FOREIGN KEY ("changedById") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 10. Table Ownership & Permission Grants
DO $$
BEGIN
  -- Set table ownership to schoolos_schema_owner if the role exists
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'schoolos_schema_owner') THEN
    ALTER TABLE "public"."market_categories" OWNER TO schoolos_schema_owner;
    ALTER TABLE "public"."market_products" OWNER TO schoolos_schema_owner;
    ALTER TABLE "public"."market_product_variants" OWNER TO schoolos_schema_owner;
    ALTER TABLE "public"."market_inventories" OWNER TO schoolos_schema_owner;
    ALTER TABLE "public"."market_orders" OWNER TO schoolos_schema_owner;
    ALTER TABLE "public"."market_order_items" OWNER TO schoolos_schema_owner;
    ALTER TABLE "public"."market_order_status_logs" OWNER TO schoolos_schema_owner;
  END IF;

  -- Grant permissions to runtime role 'schoolos' if the role exists
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'schoolos') THEN
    -- Tier 1: Append-only ledgers (SELECT, INSERT only)
    GRANT SELECT, INSERT ON "public"."market_order_items" TO schoolos;
    GRANT SELECT, INSERT ON "public"."market_order_status_logs" TO schoolos;

    -- Tier 2: Domain entities read-write non-deletable (SELECT, INSERT, UPDATE only)
    GRANT SELECT, INSERT, UPDATE ON "public"."market_categories" TO schoolos;
    GRANT SELECT, INSERT, UPDATE ON "public"."market_products" TO schoolos;
    GRANT SELECT, INSERT, UPDATE ON "public"."market_product_variants" TO schoolos;
    GRANT SELECT, INSERT, UPDATE ON "public"."market_inventories" TO schoolos;
    GRANT SELECT, INSERT, UPDATE ON "public"."market_orders" TO schoolos;
  END IF;
END $$;
