-- AlterTable
ALTER TABLE "public"."website_sites" ADD COLUMN IF NOT EXISTS "themeConfig" JSONB;
