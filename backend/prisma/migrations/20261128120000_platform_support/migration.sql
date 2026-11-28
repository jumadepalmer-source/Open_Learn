CREATE TABLE "SupportContribution" (
  "id" TEXT NOT NULL,
  "userId" TEXT,
  "checkoutKey" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'KES',
  "mode" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'initializing',
  "payerEmail" TEXT NOT NULL,
  "authorizationUrl" TEXT,
  "providerId" TEXT,
  "paidAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SupportContribution_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SupportContribution_amount_check" CHECK ("amount" >= 100 AND "amount" <= 10000000),
  CONSTRAINT "SupportContribution_currency_check" CHECK ("currency" = 'KES'),
  CONSTRAINT "SupportContribution_mode_check" CHECK ("mode" IN ('test','live')),
  CONSTRAINT "SupportContribution_status_check" CHECK ("status" IN ('initializing','pending','paid','failed','abandoned','refunded')),
  CONSTRAINT "SupportContribution_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SupportContribution_checkoutKey_key" ON "SupportContribution"("checkoutKey");
CREATE UNIQUE INDEX "SupportContribution_reference_key" ON "SupportContribution"("reference");
CREATE UNIQUE INDEX "SupportContribution_providerId_mode_key" ON "SupportContribution"("providerId","mode");
CREATE INDEX "SupportContribution_userId_createdAt_idx" ON "SupportContribution"("userId","createdAt");
CREATE INDEX "SupportContribution_status_mode_createdAt_idx" ON "SupportContribution"("status","mode","createdAt");
ALTER TABLE "MailJob" ADD COLUMN "contributionId" TEXT;
