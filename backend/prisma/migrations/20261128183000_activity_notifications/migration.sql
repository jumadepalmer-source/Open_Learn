ALTER TABLE "NotificationPreference"
  ADD COLUMN "uploads" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "downloads" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "app" BOOLEAN NOT NULL DEFAULT true;

-- Preserve existing choices; use the new default for future preference rows.
ALTER TABLE "NotificationPreference" ALTER COLUMN "cyiper" SET DEFAULT true;
