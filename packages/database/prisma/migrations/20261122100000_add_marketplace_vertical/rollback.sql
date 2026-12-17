-- =========================================================================
-- Stage 2 Companion Rollback: Tear Down Marketplace & School Store Vertical
-- Cleanly removes only Marketplace objects without affecting existing tables/migrations
-- =========================================================================

-- Drop Tables in reverse dependency order
DROP TABLE IF EXISTS "public"."market_order_status_logs" CASCADE;
DROP TABLE IF EXISTS "public"."market_order_items" CASCADE;
DROP TABLE IF EXISTS "public"."market_orders" CASCADE;
DROP TABLE IF EXISTS "public"."market_inventories" CASCADE;
DROP TABLE IF EXISTS "public"."market_product_variants" CASCADE;
DROP TABLE IF EXISTS "public"."market_products" CASCADE;
DROP TABLE IF EXISTS "public"."market_categories" CASCADE;

-- Drop Enums
DROP TYPE IF EXISTS "public"."MarketPaymentMethod" CASCADE;
DROP TYPE IF EXISTS "public"."MarketOrderStatus" CASCADE;
DROP TYPE IF EXISTS "public"."MarketProductStatus" CASCADE;
