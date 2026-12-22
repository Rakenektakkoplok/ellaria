CREATE TABLE "RoleApplication" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "requestedRole" "Role" NOT NULL,
  "motivation" TEXT NOT NULL,
  "experience" TEXT,
  "portfolioUrl" TEXT,
  "languages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "reviewerId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RoleApplication_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RoleApplication_userId_createdAt_idx" ON "RoleApplication"("userId", "createdAt");
CREATE INDEX "RoleApplication_status_requestedRole_createdAt_idx" ON "RoleApplication"("status", "requestedRole", "createdAt");

ALTER TABLE "RoleApplication"
ADD CONSTRAINT "RoleApplication_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "RoleApplication_one_pending_per_user_role_idx"
ON "RoleApplication" ("userId", "requestedRole")
WHERE "status" = 'PENDING';
