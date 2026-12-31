ALTER TABLE "Banner" ADD COLUMN "isPinned" BOOLEAN NOT NULL DEFAULT false;
DROP INDEX IF EXISTS "Banner_isActive_order_idx";
CREATE INDEX "Banner_isActive_isPinned_order_idx" ON "Banner"("isActive", "isPinned", "order");
