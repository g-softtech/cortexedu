-- =========================================================================
-- Stage 2 Companion Rollback: Tear Down Website Builder Vertical
-- Cleanly removes only Website Builder objects without affecting existing tables/migrations
-- =========================================================================

-- Drop Tables in reverse dependency order
DROP TABLE IF EXISTS "public"."website_audit_logs" CASCADE;
DROP TABLE IF EXISTS "public"."website_enquiries" CASCADE;
DROP TABLE IF EXISTS "public"."website_media_assets" CASCADE;
DROP TABLE IF EXISTS "public"."website_navigation_items" CASCADE;
DROP TABLE IF EXISTS "public"."website_sections" CASCADE;
DROP TABLE IF EXISTS "public"."website_pages" CASCADE;
DROP TABLE IF EXISTS "public"."website_sites" CASCADE;

-- Drop Enums
DROP TYPE IF EXISTS "public"."WebsiteEnquiryStatus" CASCADE;
DROP TYPE IF EXISTS "public"."WebsiteSectionType" CASCADE;
DROP TYPE IF EXISTS "public"."WebsiteTemplateTheme" CASCADE;
DROP TYPE IF EXISTS "public"."WebsitePageStatus" CASCADE;
DROP TYPE IF EXISTS "public"."WebsiteSiteStatus" CASCADE;
