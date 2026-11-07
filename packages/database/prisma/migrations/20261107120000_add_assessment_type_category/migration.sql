-- AlterTable
ALTER TABLE "acd_assessment_types" ADD COLUMN "category" TEXT;

-- CreateIndex
CREATE INDEX "acd_assessment_types_category_idx" ON "acd_assessment_types"("category");

