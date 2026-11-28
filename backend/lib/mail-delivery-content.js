import { invitationDelivery } from "./invitation-mail.js";
import { hasPermission } from "./permissions.js";
import {
  welcomeEmail,
  resourcePublishedEmail,
  contactReceiptEmail,
  contactAlertEmail,
  staffApplicationEmail,
  staffApplicationReceiptEmail,
  staffDecisionEmail,
  supportReceiptEmail,
} from "./email-templates.js";
const cancelled = { cancelled: true };
function staffCanStillInvite(inviter, invitation) {
  if (
    !inviter ||
    inviter.status !== "active" ||
    !hasPermission(inviter, "invitations")
  )
    return false;
  if (inviter.role === "super_admin") return true;
  return (
    invitation.role === "admin" &&
    invitation.permissions.every((key) => hasPermission(inviter, key)) &&
    (!inviter.managedSubjectIds.length ||
      (invitation.managedSubjectIds.length > 0 &&
        invitation.managedSubjectIds.every((id) =>
          inviter.managedSubjectIds.includes(id),
        )))
  );
}
// Rebuild at delivery, rather than sending old layouts or stale approval text.
export async function resolveQueuedMail(
  db,
  job,
  { env = process.env, now = new Date() } = {},
) {
  const ready = (content) => ({
    cancelled: false,
    message: { to: job.recipient, ...content },
  });
  if (job.type === "support_receipt") {
    const contribution = await db.supportContribution.findUnique({
      where: { id: job.contributionId },
    });
    const user = job.userId
      ? await db.user.findUnique({ where: { id: job.userId } })
      : null;
    return user?.status === "active" &&
      user.email === job.recipient &&
      contribution?.userId === user.id &&
      contribution.payerEmail === user.email &&
      contribution.status === "paid" &&
      contribution.mode === "live"
      ? ready(supportReceiptEmail({ user, contribution }))
      : cancelled;
  }
  if (job.type === "resource") {
    const [user, resource] = await Promise.all([
      db.user.findUnique({ where: { id: job.userId } }),
      db.resource.findUnique({
        where: { id: job.resourceId },
        include: { subject: true },
      }),
    ]);
    if (
      !user ||
      user.role !== "student" ||
      user.status !== "active" ||
      !user.emailResourceUpdates ||
      user.email !== job.recipient ||
      resource?.status !== "published"
    )
      return cancelled;
    return ready(resourcePublishedEmail(resource));
  }
  if (job.type === "staff_invitation") {
    const invitation = await db.staffInvitation.findUnique({
      where: { id: job.invitationId },
      include: { invitedBy: true },
    });
    if (
      !invitation ||
      invitation.status !== "pending" ||
      invitation.expiresAt <= now ||
      !invitation.encryptedToken ||
      invitation.email !== job.recipient ||
      !staffCanStillInvite(invitation.invitedBy, invitation)
    )
      return cancelled;
    return ready(invitationDelivery(invitation));
  }
  if (job.type === "welcome" || job.type.startsWith("staff_")) {
    const user = job.userId
      ? await db.user.findUnique({ where: { id: job.userId } })
      : null;
    if (!user || user.email !== job.recipient) return cancelled;
    if (job.type === "welcome")
      return user.role === "student" && user.status === "active"
        ? ready(welcomeEmail(user))
        : cancelled;
    const invitation = await db.staffInvitation.findUnique({
      where: { id: job.invitationId },
      include: { applicant: true },
    });
    if (!invitation) return cancelled;
    if (job.type === "staff_application")
      return user.status === "active" &&
        hasPermission(user, "invitations") &&
        invitation.status === "submitted" &&
        invitation.invitedById === user.id &&
        invitation.applicant
        ? ready(staffApplicationEmail(invitation.applicant, invitation))
        : cancelled;
    if (job.type === "staff_application_receipt")
      return user.status === "pending_review" &&
        invitation.status === "submitted" &&
        invitation.applicantId === user.id
        ? ready(staffApplicationReceiptEmail(user))
        : cancelled;
    if (job.type === "staff_decision") {
      const approved =
          invitation.status === "approved" && user.status === "active",
        rejected =
          invitation.status === "rejected" && user.status === "rejected";
      return invitation.applicantId === user.id && (approved || rejected)
        ? ready(
            staffDecisionEmail({
              name: user.name,
              approved,
              note: invitation.reviewNote,
            }),
          )
        : cancelled;
    }
  }
  if (job.contactId) {
    const contact = await db.contactMessage.findUnique({
      where: { id: job.contactId },
    });
    if (!contact) return cancelled;
    if (job.dedupeKey === `contact:${contact.id}:receipt`)
      return contact.email === job.recipient
        ? ready(contactReceiptEmail(contact))
        : cancelled;
    const configured = (env.MAIL_CONTACT_RECIPIENT || "")
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
    const allowed = configured.length
      ? configured
      : (
          await db.user.findMany({
            where: { role: "super_admin", status: "active" },
            select: { email: true },
          })
        )
          .map((user) => user.email.toLowerCase())
          .filter((value) => !/\.(local|test)$/i.test(value));
    return allowed.includes(job.recipient.toLowerCase())
      ? ready(contactAlertEmail(contact))
      : cancelled;
  }
  return ready({ subject: job.subject, text: job.text, html: job.html });
}
