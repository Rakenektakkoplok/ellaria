CREATE TABLE "BannerEffect" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "style" TEXT NOT NULL,
  "price" INTEGER NOT NULL DEFAULT 0,
  "isAvailable" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BannerEffect_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "UserBannerEffect" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "effectId" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT false,
  "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserBannerEffect_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UserBannerEffect_userId_effectId_key" ON "UserBannerEffect"("userId", "effectId");
CREATE INDEX "UserBannerEffect_userId_awardedAt_idx" ON "UserBannerEffect"("userId", "awardedAt");
ALTER TABLE "UserBannerEffect" ADD CONSTRAINT "UserBannerEffect_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserBannerEffect" ADD CONSTRAINT "UserBannerEffect_effectId_fkey" FOREIGN KEY ("effectId") REFERENCES "BannerEffect"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "BannerEffect" ("id", "name", "description", "style", "price", "isAvailable") VALUES
  ('banner_effect_aurora', 'Aurora', 'Cahaya aurora biru yang bergerak lembut di atas banner.', 'aurora', 0, false),
  ('banner_effect_shimmer', 'Shimmer', 'Kilauan cahaya yang melintas sesekali di permukaan banner.', 'shimmer', 0, false),
  ('banner_effect_ice_flow', 'Ice Flow', 'Aliran cahaya es yang bergerak perlahan di sepanjang banner.', 'ice-flow', 0, false),
  ('banner_effect_soft_glow', 'Soft Glow', 'Cahaya lembut yang berdenyut perlahan di tepian banner.', 'soft-glow', 0, false)
ON CONFLICT ("id") DO NOTHING;
