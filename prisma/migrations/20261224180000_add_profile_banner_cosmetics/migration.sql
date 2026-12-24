CREATE TABLE "ProfileBanner" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "image" TEXT NOT NULL,
  "description" TEXT,
  "price" INTEGER NOT NULL DEFAULT 0,
  "isAvailable" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProfileBanner_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "UserProfileBanner" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "bannerId" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT false,
  "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserProfileBanner_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "UserProfileBanner_userId_bannerId_key" ON "UserProfileBanner"("userId", "bannerId");
CREATE INDEX "UserProfileBanner_userId_awardedAt_idx" ON "UserProfileBanner"("userId", "awardedAt");
ALTER TABLE "UserProfileBanner" ADD CONSTRAINT "UserProfileBanner_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserProfileBanner" ADD CONSTRAINT "UserProfileBanner_bannerId_fkey" FOREIGN KEY ("bannerId") REFERENCES "ProfileBanner"("id") ON DELETE CASCADE ON UPDATE CASCADE;