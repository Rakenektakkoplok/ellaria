CREATE INDEX "ChatMessage_createdAt_id_idx" ON "ChatMessage"("createdAt", "id");
CREATE INDEX "PostLike_createdAt_id_idx" ON "PostLike"("createdAt", "id");
CREATE INDEX "PostCommentLike_createdAt_id_idx" ON "PostCommentLike"("createdAt", "id");
CREATE INDEX "PostCommentReaction_createdAt_id_idx" ON "PostCommentReaction"("createdAt", "id");
