ALTER TABLE "Series" ADD COLUMN "releaseAt" TIMESTAMP(3);

CREATE INDEX "Series_releaseAt_idx" ON "Series"("releaseAt");
