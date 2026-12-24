CREATE TABLE "ChatBubble" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "style" TEXT NOT NULL,
  "price" INTEGER NOT NULL DEFAULT 0,
  "isAvailable" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ChatBubble_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "UserChatBubble" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "bubbleId" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT false,
  "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserChatBubble_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "UserChatBubble_userId_bubbleId_key" ON "UserChatBubble"("userId", "bubbleId");
CREATE INDEX "UserChatBubble_userId_awardedAt_idx" ON "UserChatBubble"("userId", "awardedAt");
ALTER TABLE "UserChatBubble" ADD CONSTRAINT "UserChatBubble_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserChatBubble" ADD CONSTRAINT "UserChatBubble_bubbleId_fkey" FOREIGN KEY ("bubbleId") REFERENCES "ChatBubble"("id") ON DELETE CASCADE ON UPDATE CASCADE;
INSERT INTO "ChatBubble" ("id","name","description","style","price","isAvailable","updatedAt") VALUES
('chat_bubble_ice_glass','Ice Glass','Border kaca biru lembut dengan kilau tipis.','ice-glass',0,false,CURRENT_TIMESTAMP),
('chat_bubble_frost_line','Frost Line','Garis es tipis di tepi gelembung pesan.','frost-line',0,false,CURRENT_TIMESTAMP),
('chat_bubble_silver_wave','Silver Wave','Garis perak dengan gradasi biru keperakan.','silver-wave',0,false,CURRENT_TIMESTAMP),
('chat_bubble_midnight','Midnight','Border navy berlapis dengan cahaya redup.','midnight',0,false,CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
