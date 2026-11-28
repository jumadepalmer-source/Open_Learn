-- CreateTable
CREATE TABLE "AlertSubscription" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "criteria" JSONB NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "frequency" TEXT NOT NULL DEFAULT 'daily',
    "unsubscribeToken" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AlertSubscription_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AlertSubscription_unsubscribeToken_key" ON "AlertSubscription"("unsubscribeToken");
CREATE INDEX "AlertSubscription_email_idx" ON "AlertSubscription"("email");
CREATE INDEX "AlertSubscription_active_idx" ON "AlertSubscription"("active");