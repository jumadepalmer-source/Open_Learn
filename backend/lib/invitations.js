import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "./db.js";
import {
  requirePermission,
  hashPassword,
  USER_SELECT,
  httpError,
} from "./auth.js";
import { hasPermission, STAFF_PERMISSIONS } from "./permissions.js";
import { passwordInput } from "./validation.js";
import { privateJson, readJson, readFormData, audit } from "./api.js";
import {
  MAX_PROFILE_PHOTO,
  storeProfilePhoto,
  profilePhotoUrl,
  discardProfilePhoto,
} from "./profile-photos.js";
import {
  challengeHash,
  encryptTotpSecret,
  mfaConfigured,
} from "./mfa-crypto.js";
import { hit, clientAddress, tooManyAttempts } from "./rateLimit.js";
import { scheduleMailDelivery } from "./schedule-mail.js";
import { temporaryConversations } from "./conversation-store.js";
import {
  staffApplicationEmail,
  staffApplicationReceiptEmail,
  staffDecisionEmail,
} from "./email-templates.js";

const invitationInclude = {
  invitedBy: { select: { name: true } },
  applicant: {
    select: {
      id: true,
      name: true,
      email: true,
      bio: true,
      sessionVersion: true,
      staffTitle: true,
      institution: true,
      avatarUrl: true,
      createdAt: true,
    },
  },
};
export const invitationInput = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(200)
    .transform((value) => value.toLowerCase()),
  role: z.enum(["admin", "super_admin"]).default("admin"),
  permissions: z
    .array(z.enum(STAFF_PERMISSIONS))
    .min(1)
    .max(STAFF_PERMISSIONS.length),
  managedSubjectIds: z.array(z.string().max(100)).max(100).default([]),
  expiresInHours: z.number().int().min(1).max(168).default(48),
});
const applicationInput = z.object({
  name: z.string().trim().min(2).max(120),
  password: passwordInput,
  bio: z.string().trim().min(10).max(1000),
  staffTitle: z.string().trim().min(2).max(120),
  institution: z.string().trim().min(2).max(160),
});
function statusFor(invitation) {
  return invitation.status === "pending" && invitation.expiresAt <= new Date()
    ? "expired"
    : invitation.status;
}
function serialize(invitation) {
  const { tokenHash, encryptedToken, ...safe } = invitation;
  return { ...safe, status: statusFor(invitation) };
}
function ownScope(user) {
  return user.role === "super_admin" ? {} : { invitedById: user.id };
}
function invitationUrl(token) {
  const origin = process.env.APP_URL;
  if (!origin)
    throw httpError(
      503,
      "Invitation delivery is awaiting platform configuration.",
    );
  return new URL(`/invite/${token}`, origin).href;
}
async function queueInvitation(tx, invitation) {
  await tx.mailJob.create({
    data: {
      dedupeKey: `staff-invitation:${invitation.id}:${randomUUID()}`,
      type: "staff_invitation",
      invitationId: invitation.id,
      recipient: invitation.email,
      subject: "You’re invited to join OpenLearn administration",
      text: "The invitation link is generated securely when the message is delivered.",
    },
  });
}
async function validateAssignment(user, data, db = prisma) {
  if (user.role !== "super_admin") {
    if (
      data.role !== "admin" ||
      data.permissions.some((permission) => !hasPermission(user, permission))
    )
      throw httpError(
        403,
        "You can only assign administrator permissions that you hold.",
      );
    if (
      user.managedSubjectIds.length &&
      (!data.managedSubjectIds.length ||
        data.managedSubjectIds.some(
          (id) => !user.managedSubjectIds.includes(id),
        ))
    )
      throw httpError(403, "Choose subjects within your own assigned scope.");
  }
  const count = await db.category.count({
    where: { id: { in: data.managedSubjectIds }, kind: "subject" },
  });
  if (count !== new Set(data.managedSubjectIds).size)
    throw httpError(400, "Choose existing subjects for this invitation.");
}
async function lockActor(tx, user) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${user.id} FOR UPDATE`;
  const current = await tx.user.findUnique({
    where: { id: user.id },
    select: USER_SELECT,
  });
  if (
    !current ||
    current.status !== "active" ||
    current.sessionVersion !== user.sessionVersion ||
    !hasPermission(current, "invitations")
  )
    throw httpError(
      403,
      "Your access has changed. Sign in again before managing invitations.",
    );
  return current;
}
export async function listInvitations() {
  const user = await requirePermission("invitations");
  const invitations = await prisma.staffInvitation.findMany({
    where: ownScope(user),
    include: invitationInclude,
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return privateJson({
    invitations: invitations.map(serialize),
    canInviteSuperAdmin: user.role === "super_admin",
    availablePermissions: STAFF_PERMISSIONS.filter((permission) =>
      hasPermission(user, permission),
    ),
    setupAvailable: mfaConfigured(),
  });
}
export async function createInvitation(request) {
  const user = await requirePermission("invitations");
  const limit = hit(`invite:${user.id}`, { max: 20, windowMs: 3600000 });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  if (!mfaConfigured())
    throw httpError(
      503,
      "Secure invitations are waiting for platform configuration.",
    );
  const data = invitationInput.parse(await readJson(request, 12000));
  if (data.role === "super_admin") {
    data.permissions = [...STAFF_PERMISSIONS];
    data.managedSubjectIds = [];
  }
  await validateAssignment(user, data);
  const token = randomBytes(32).toString("hex");
  const id = randomUUID();
  const invitation = await prisma.$transaction(async (tx) => {
    const actor = await lockActor(tx, user);
    await validateAssignment(actor, data, tx);
    await tx.staffInvitation.updateMany({
      where: {
        email: data.email,
        status: "pending",
        expiresAt: { lte: new Date() },
      },
      data: { status: "expired", encryptedToken: null },
    });
    if (
      await tx.user.findUnique({
        where: { email: data.email },
        select: { id: true },
      })
    )
      throw httpError(
        409,
        "An account already uses this email. Manage its existing access instead.",
      );
    if (
      await tx.staffInvitation.findFirst({
        where: {
          email: data.email,
          status: { in: ["pending", "submitted"] },
          OR: [{ status: "submitted" }, { expiresAt: { gt: new Date() } }],
        },
      })
    )
      throw httpError(
        409,
        "This person already has an active invitation or a profile awaiting review.",
      );
    const created = await tx.staffInvitation.create({
      data: {
        id,
        email: data.email,
        role: data.role,
        permissions: [...new Set(data.permissions)],
        managedSubjectIds: [...new Set(data.managedSubjectIds)],
        tokenHash: challengeHash(token),
        encryptedToken: encryptTotpSecret(token, `invitation:${id}`),
        expiresAt: new Date(Date.now() + data.expiresInHours * 3600000),
        invitedById: user.id,
      },
      include: invitationInclude,
    });
    await queueInvitation(tx, created);
    await audit(
      tx,
      user,
      "staff.invited",
      "invitation",
      created.id,
      data.email,
    );
    return created;
  });
  scheduleMailDelivery();
  return privateJson(
    { invitation: serialize(invitation), invitationUrl: invitationUrl(token) },
    { status: 201 },
  );
}
async function findPublicInvitation(token) {
  if (!/^[a-f0-9]{64}$/.test(token))
    throw httpError(404, "This invitation could not be found.");
  const invitation = await prisma.staffInvitation.findUnique({
    where: { tokenHash: challengeHash(token) },
    include: { invitedBy: { select: { name: true } } },
  });
  if (!invitation || statusFor(invitation) !== "pending")
    throw httpError(
      410,
      "This invitation has expired or has already been used. Ask your administrator for help.",
    );
  return invitation;
}
export async function viewInvitation(request, context) {
  const limit = hit(`invite-view:${clientAddress(request)}`, {
    max: 60,
    windowMs: 600000,
  });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  const invitation = await findPublicInvitation((await context.params).token);
  return privateJson({
    email: invitation.email,
    role: invitation.role,
    permissions: invitation.permissions,
    expiresAt: invitation.expiresAt,
    invitedBy: invitation.invitedBy.name,
  });
}
export async function acceptInvitation(request, context) {
  const limit = hit(`invite-accept:${clientAddress(request)}`, {
    max: 10,
    windowMs: 600000,
  });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  const token = (await context.params).token;
  const invitation = await findPublicInvitation(token);
  let input, photo;
  if (
    (request.headers.get("content-type") || "").startsWith(
      "multipart/form-data",
    )
  ) {
    const form = await readFormData(request, MAX_PROFILE_PHOTO + 16000);
    input = Object.fromEntries(
      ["name", "password", "bio", "staffTitle", "institution"].map((key) => [
        key,
        form.get(key),
      ]),
    );
    photo = form.get("photo");
  } else input = await readJson(request, 16000);
  const data = applicationInput.parse(input);
  const passwordHash = await hashPassword(data.password);
  const applicantId = randomUUID();
  const storedPhoto = photo?.size ? await storeProfilePhoto(photo) : null;
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "StaffInvitation" WHERE "id"=${invitation.id} FOR UPDATE`;
      const current = await tx.staffInvitation.findUnique({
        where: { id: invitation.id },
      });
      if (
        !current ||
        statusFor(current) !== "pending" ||
        current.tokenHash !== challengeHash(token)
      )
        throw httpError(
          410,
          "This invitation has expired or has already been used.",
        );
      const { password, ...profile } = data;
      const applicant = await tx.user.create({
        data: {
          id: applicantId,
          ...profile,
          ...(storedPhoto
            ? {
                avatarFileKey: storedPhoto.fileKey,
                avatarUrl: profilePhotoUrl(applicantId),
              }
            : {}),
          passwordHash,
          email: current.email,
          role: current.role,
          status: "pending_review",
          staffPermissions: current.permissions,
          managedSubjectIds: current.managedSubjectIds,
          emailVerifiedAt: new Date(),
        },
      });
      await tx.staffInvitation.update({
        where: { id: current.id },
        data: {
          status: "submitted",
          submittedAt: new Date(),
          applicantId: applicant.id,
          encryptedToken: null,
        },
      });
      await tx.mailJob.updateMany({
        where: { invitationId: current.id, status: "queued" },
        data: { status: "cancelled" },
      });
      await tx.mailJob.createMany({
        data: [
          {
            dedupeKey: `staff-application:${current.id}`,
            type: "staff_application",
            invitationId: current.id,
            userId: current.invitedById,
            recipient: (
              await tx.user.findUnique({
                where: { id: current.invitedById },
                select: { email: true },
              })
            ).email,
            ...staffApplicationEmail(applicant, current),
          },
          {
            dedupeKey: `staff-submitted:${current.id}`,
            type: "staff_application_receipt",
            invitationId: current.id,
            userId: applicant.id,
            recipient: applicant.email,
            ...staffApplicationReceiptEmail(applicant),
          },
        ],
        skipDuplicates: true,
      });
      await audit(
        tx,
        { id: current.invitedById },
        "staff.profile_submitted",
        "invitation",
        current.id,
        "Invitation recipient submitted a profile for review",
      );
    });
  } catch (error) {
    await discardProfilePhoto(storedPhoto?.fileKey);
    throw error;
  }
  scheduleMailDelivery();
  return privateJson(
    {
      submitted: true,
      message:
        "Your profile is ready for review. We’ll email you when your administrator has made a decision.",
    },
    { status: 201 },
  );
}
export async function reviewInvitation(request, context) {
  const user = await requirePermission("invitations");
  const { id } = await context.params;
  const data = z
    .object({
      action: z.enum(["approve", "reject", "revoke", "resend"]),
      note: z.string().trim().max(500).optional(),
      expiresInHours: z.number().int().min(1).max(168).default(48),
    })
    .parse(await readJson(request, 12000));
  const limit = hit(`invite-review:${user.id}`, { max: 30, windowMs: 600000 });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  let link;
  const updated = await prisma.$transaction(async (tx) => {
    const actor = await lockActor(tx, user);
    await tx.$queryRaw`SELECT "id" FROM "StaffInvitation" WHERE "id"=${id} FOR UPDATE`;
    const invitation = await tx.staffInvitation.findFirst({
      where: { id, ...ownScope(actor) },
      include: invitationInclude,
    });
    if (!invitation) throw httpError(404, "This invitation is unavailable.");
    await validateAssignment(
      actor,
      {
        role: invitation.role,
        permissions: invitation.permissions,
        managedSubjectIds: invitation.managedSubjectIds,
      },
      tx,
    );
    if (["approve", "reject"].includes(data.action)) {
      if (invitation.status !== "submitted" || !invitation.applicantId)
        throw httpError(409, "Only submitted profiles can be reviewed.");
      if (invitation.applicantId === user.id)
        throw httpError(
          403,
          "Another authorized administrator must review your profile.",
        );
      await tx.user.update({
        where: { id: invitation.applicantId },
        data: {
          status: data.action === "approve" ? "active" : "rejected",
          sessionVersion: { increment: 1 },
        },
      });
      await tx.staffInvitation.update({
        where: { id },
        data: {
          status: data.action === "approve" ? "approved" : "rejected",
          reviewedAt: new Date(),
          reviewedById: user.id,
          reviewNote: data.note || null,
          encryptedToken: null,
        },
      });
      await tx.mailJob.create({
        data: {
          dedupeKey: `staff-decision:${id}`,
          type: "staff_decision",
          invitationId: id,
          userId: invitation.applicantId,
          recipient: invitation.email,
          ...staffDecisionEmail({
            name: invitation.applicant?.name,
            approved: data.action === "approve",
            note: data.note,
          }),
        },
      });
    } else if (data.action === "revoke") {
      if (!["pending", "submitted"].includes(invitation.status))
        throw httpError(409, "This invitation is no longer active.");
      if (invitation.applicantId)
        await tx.user.update({
          where: { id: invitation.applicantId },
          data: { status: "rejected", sessionVersion: { increment: 1 } },
        });
      await tx.staffInvitation.update({
        where: { id },
        data: {
          status: "revoked",
          encryptedToken: null,
          reviewedAt: new Date(),
          reviewedById: user.id,
        },
      });
      await tx.mailJob.updateMany({
        where: { invitationId: id, status: "queued" },
        data: { status: "cancelled" },
      });
    } else {
      if (!["pending", "expired"].includes(statusFor(invitation)))
        throw httpError(
          409,
          "This invitation cannot be resent. Review the submitted profile instead.",
        );
      const token = randomBytes(32).toString("hex");
      link = invitationUrl(token);
      const changed = await tx.staffInvitation.update({
        where: { id },
        data: {
          tokenHash: challengeHash(token),
          encryptedToken: encryptTotpSecret(token, `invitation:${id}`),
          status: "pending",
          expiresAt: new Date(Date.now() + data.expiresInHours * 3600000),
        },
      });
      await tx.mailJob.updateMany({
        where: { invitationId: id, status: "queued" },
        data: { status: "cancelled" },
      });
      await queueInvitation(tx, changed);
    }
    await audit(
      tx,
      user,
      `staff.invitation_${data.action}`,
      "invitation",
      id,
      data.note || null,
    );
    return tx.staffInvitation.findUnique({
      where: { id },
      include: invitationInclude,
    });
  });
  if (
    updated.applicantId &&
    ["approve", "reject", "revoke"].includes(data.action)
  )
    await temporaryConversations.purgeUser(
      updated.applicantId,
      updated.applicant?.sessionVersion,
    );
  scheduleMailDelivery();
  return privateJson({
    invitation: serialize(updated),
    ...(link ? { invitationUrl: link } : {}),
  });
}
