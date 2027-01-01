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

CREATE TABLE "StoryHighlight" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StoryHighlight_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StoryHighlight_userId_title_key" ON "StoryHighlight"("userId", "title");
CREATE INDEX "StoryHighlight_userId_updatedAt_idx" ON "StoryHighlight"("userId", "updatedAt");
ALTER TABLE "StoryHighlight" ADD CONSTRAINT "StoryHighlight_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "StoryHighlightItem" (
  "id" TEXT NOT NULL,
  "highlightId" TEXT NOT NULL,
  "storyId" TEXT NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StoryHighlightItem_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StoryHighlightItem_highlightId_storyId_key" ON "StoryHighlightItem"("highlightId", "storyId");
CREATE INDEX "StoryHighlightItem_highlightId_position_idx" ON "StoryHighlightItem"("highlightId", "position");
ALTER TABLE "StoryHighlightItem" ADD CONSTRAINT "StoryHighlightItem_highlightId_fkey" FOREIGN KEY ("highlightId") REFERENCES "StoryHighlight"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoryHighlightItem" ADD CONSTRAINT "StoryHighlightItem_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;
