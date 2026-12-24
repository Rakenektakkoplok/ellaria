ALTER TABLE "Mission"
  ADD COLUMN "rewardFrame" TEXT,
  ADD COLUMN "rewardTitle" TEXT,
  ADD COLUMN "rewardBanner" TEXT;

ALTER TABLE "DailyReward"
  ADD COLUMN "frame" TEXT,
  ADD COLUMN "title" TEXT,
  ADD COLUMN "banner" TEXT;
