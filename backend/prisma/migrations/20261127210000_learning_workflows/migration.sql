ALTER TABLE "User"
 ADD COLUMN "firstSignedInAt" TIMESTAMP(3),
 ADD COLUMN "welcomeEmailQueuedAt" TIMESTAMP(3),
 ADD COLUMN "emailVerifiedAt" TIMESTAMP(3),
 ADD COLUMN "staffPermissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
 ADD COLUMN "staffTitle" TEXT,
 ADD COLUMN "institution" TEXT,
 ADD COLUMN "grade" TEXT,
 ADD COLUMN "course" TEXT,
 ADD COLUMN "topic" TEXT,
 ADD COLUMN "preferredSubjectIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
 ADD COLUMN "preferredResourceTypes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "User" SET "firstSignedInAt"=COALESCE("lastSignInAt","createdAt"), "emailVerifiedAt"="createdAt" WHERE "googleSubject" IS NOT NULL;

ALTER TABLE "MailJob" ADD COLUMN "invitationId" TEXT;

CREATE TABLE "StaffInvitation" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "email" TEXT NOT NULL,
 "role" TEXT NOT NULL DEFAULT 'admin',
 "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
 "managedSubjectIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
 "tokenHash" TEXT NOT NULL,
 "encryptedToken" TEXT,
 "status" TEXT NOT NULL DEFAULT 'pending',
 "expiresAt" TIMESTAMP(3) NOT NULL,
 "invitedById" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "applicantId" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "reviewedById" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "reviewNote" TEXT,
 "submittedAt" TIMESTAMP(3),
 "reviewedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "StaffInvitation_tokenHash_key" ON "StaffInvitation"("tokenHash");
CREATE UNIQUE INDEX "StaffInvitation_applicantId_key" ON "StaffInvitation"("applicantId");
CREATE INDEX "StaffInvitation_status_createdAt_idx" ON "StaffInvitation"("status","createdAt");
CREATE INDEX "StaffInvitation_invitedById_idx" ON "StaffInvitation"("invitedById");
CREATE INDEX "StaffInvitation_email_idx" ON "StaffInvitation"("email");
CREATE UNIQUE INDEX "StaffInvitation_active_email_key" ON "StaffInvitation"("email") WHERE "status" IN ('pending','submitted');

ALTER TABLE "Resource"
 ADD COLUMN "subtopic" TEXT,
 ADD COLUMN "targetGroup" TEXT,
 ADD COLUMN "educationalCategory" TEXT,
 ADD COLUMN "learningObjectives" TEXT,
 ADD COLUMN "examYear" INTEGER,
 ADD COLUMN "examDurationMinutes" INTEGER,
 ADD COLUMN "totalMarks" INTEGER,
 ADD COLUMN "dueAt" TIMESTAMP(3),
 ADD COLUMN "extractionSections" JSONB,
 ADD COLUMN "indexStatus" TEXT NOT NULL DEFAULT 'pending',
 ADD COLUMN "indexedAt" TIMESTAMP(3),
 ADD COLUMN "indexError" TEXT,
 ADD COLUMN "indexContentHash" TEXT,
 ADD COLUMN "indexLeaseId" TEXT,
 ADD COLUMN "indexLeaseUntil" TIMESTAMP(3);
CREATE INDEX "Resource_indexStatus_indexLeaseUntil_idx" ON "Resource"("indexStatus","indexLeaseUntil");

CREATE TABLE "ResourceChunk" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "resourceId" TEXT NOT NULL REFERENCES "Resource"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "ordinal" INTEGER NOT NULL,
 "content" TEXT NOT NULL,
 "page" INTEGER,
 "section" TEXT,
 "embedding" DOUBLE PRECISION[] NOT NULL DEFAULT ARRAY[]::DOUBLE PRECISION[],
 "embeddingModel" TEXT NOT NULL,
 "contentHash" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "ResourceChunk_resourceId_ordinal_key" ON "ResourceChunk"("resourceId","ordinal");
CREATE INDEX "ResourceChunk_resourceId_idx" ON "ResourceChunk"("resourceId");
CREATE INDEX "ResourceChunk_content_search_idx" ON "ResourceChunk" USING GIN (to_tsvector('simple',"content"));
CREATE INDEX "Resource_discovery_search_idx" ON "Resource" USING GIN (to_tsvector('simple',COALESCE("title",'')||' '||COALESCE("description",'')||' '||COALESCE("topic",'')||' '||COALESCE("subtopic",'')||' '||COALESCE("course",'')||' '||COALESCE("extractedText",'')));

DROP TABLE "AssistantMessage";
DROP TABLE "Conversation";

CREATE TABLE "NotificationPreference" (
 "userId" TEXT NOT NULL PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "enabled" BOOLEAN NOT NULL DEFAULT false,
 "resources" BOOLEAN NOT NULL DEFAULT true,
 "announcements" BOOLEAN NOT NULL DEFAULT true,
 "assignments" BOOLEAN NOT NULL DEFAULT true,
 "account" BOOLEAN NOT NULL DEFAULT true,
 "cyiper" BOOLEAN NOT NULL DEFAULT false,
 "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "DeviceSubscription" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "endpointHash" TEXT NOT NULL,
 "encryptedSubscription" TEXT NOT NULL,
 "sessionId" TEXT NOT NULL,
 "deviceLabel" TEXT NOT NULL,
 "active" BOOLEAN NOT NULL DEFAULT true,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "DeviceSubscription_endpointHash_key" ON "DeviceSubscription"("endpointHash");
CREATE INDEX "DeviceSubscription_userId_active_idx" ON "DeviceSubscription"("userId","active");
CREATE INDEX "DeviceSubscription_sessionId_idx" ON "DeviceSubscription"("sessionId");
CREATE TABLE "Notification" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "dedupeKey" TEXT NOT NULL,
 "category" TEXT NOT NULL,
 "title" TEXT NOT NULL,
 "body" TEXT NOT NULL,
 "href" TEXT NOT NULL,
 "resourceId" TEXT REFERENCES "Resource"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "noticeId" TEXT REFERENCES "Notice"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "relatedDueAt" TIMESTAMP(3),
 "readAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "Notification_userId_dedupeKey_key" ON "Notification"("userId","dedupeKey");
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId","createdAt");
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId","readAt");
CREATE TABLE "PushDelivery" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "notificationId" TEXT NOT NULL REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "subscriptionId" TEXT NOT NULL REFERENCES "DeviceSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "status" TEXT NOT NULL DEFAULT 'queued',
 "attempts" INTEGER NOT NULL DEFAULT 0,
 "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "leaseId" TEXT,
 "leaseUntil" TIMESTAMP(3),
 "lastError" TEXT,
 "receiptHash" TEXT,
 "receivedAt" TIMESTAMP(3),
 "acceptedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "PushDelivery_notificationId_subscriptionId_key" ON "PushDelivery"("notificationId","subscriptionId");
CREATE INDEX "PushDelivery_status_nextAttemptAt_idx" ON "PushDelivery"("status","nextAttemptAt");
