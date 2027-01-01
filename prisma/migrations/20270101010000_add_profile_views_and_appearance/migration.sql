ALTER TABLE "User"
  ADD COLUMN "profileNameColor" TEXT,
  ADD COLUMN "profileNameFont" TEXT,
  ADD COLUMN "profileRoleIcon" TEXT NOT NULL DEFAULT 'default',
  ADD COLUMN "profileVerifiedBadgeColor" TEXT;

CREATE TABLE "ProfileView" (
  "id" TEXT NOT NULL,
  "profileId" TEXT NOT NULL,
  "viewerId" TEXT NOT NULL,
  "lastVisitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProfileView_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ProfileView_profileId_viewerId_key" ON "ProfileView"("profileId", "viewerId");
CREATE INDEX "ProfileView_profileId_lastVisitedAt_idx" ON "ProfileView"("profileId", "lastVisitedAt");
ALTER TABLE "ProfileView" ADD CONSTRAINT "ProfileView_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProfileView" ADD CONSTRAINT "ProfileView_viewerId_fkey" FOREIGN KEY ("viewerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
