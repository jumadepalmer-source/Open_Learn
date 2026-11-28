import {
  renderTransactionalEmail,
  emailSubject,
  emailUrl,
} from "./email-layout.js";
import { fileTypeInfo } from "../../shared/file-types.mjs";
import {
  RESOURCE_TYPE_LABELS,
  STAFF_PERMISSION_LABELS,
} from "../../shared/learning.mjs";
const message = (subject, body) => ({
  subject: emailSubject(subject),
  ...renderTransactionalEmail(body),
});
const dateLabel = (value) =>
  new Intl.DateTimeFormat("en", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value)) + " UTC";
export function welcomeEmail(user) {
  return message("Welcome to OpenLearn", {
    title: "A good place to keep learning.",
    preheader:
      "Your learning space is ready. Find useful resources and make yourself at home.",
    eyebrow: "WELCOME TO OPENLEARN",
    greeting: `Hi ${user.name},`,
    paragraphs: [
      "Your account is ready. Explore the library, save useful material, and ask Cyiper about the documents you’re reading.",
      "Start with your subjects and grade. A few learning preferences help you find the resources that matter to you.",
    ],
    action: { href: "/dashboard", label: "Open your learning space" },
    note: "This welcome is sent once, when you first sign in. New-resource emails are optional and can be enabled in your profile.",
  });
}
export function resourcePublishedEmail(resource) {
  const info = fileTypeInfo(resource);
  return message(`New learning resource: ${resource.title}`, {
    title: "Something new in your library.",
    preheader: `${RESOURCE_TYPE_LABELS[resource.type] || "Learning resource"}: ${resource.title}`,
    eyebrow: "NEW LEARNING MATERIAL",
    paragraphs: [
      "A new resource is available. Open it when you’re ready, or save it for your next study session.",
    ],
    resource: {
      title: resource.title,
      description: resource.description,
      label: RESOURCE_TYPE_LABELS[resource.type] || "Learning resource",
      fileName: resource.fileName,
      extension: info.extension,
    },
    details: [
      { label: "Subject", value: resource.subject?.name },
      { label: "Academic level", value: resource.educationLevel },
      { label: "Grade or class", value: resource.grade },
      { label: "Topic", value: resource.topic },
    ],
    action: {
      href: `/dashboard/library/${encodeURIComponent(resource.id)}`,
      label: "Explore the resource",
    },
    preferences: true,
    note: "Your resource access and download settings are available on the resource page.",
  });
}
export function contactReceiptEmail(contact) {
  return message("We received your OpenLearn message", {
    title: "Thanks for reaching out.",
    preheader: "Your message has been saved for the OpenLearn team to review.",
    eyebrow: "YOUR MESSAGE IS WITH US",
    greeting: `Hi ${contact.name},`,
    paragraphs: [
      "We received your message. An administrator will review it and can respond to the email address you provided.",
    ],
    details: [{ label: "Subject", value: contact.subject }],
    action: { href: "/contact", label: "Visit OpenLearn support" },
    note: "This is a receipt for your submission. It does not mean that your request has already been resolved.",
  });
}
export function contactAlertEmail(contact) {
  return message(`OpenLearn contact: ${contact.subject}`, {
    title: "A new message to look after.",
    preheader: `A contact request about ${contact.subject} is ready to review.`,
    eyebrow: "CONTACT INBOX",
    paragraphs: [
      "Someone has contacted OpenLearn. Review the request in your private administrator inbox.",
    ],
    details: [
      { label: "From", value: contact.name },
      { label: "Email", value: contact.email },
      { label: "Subject", value: contact.subject },
    ],
    callout: { label: "Their message", text: contact.message },
    action: {
      href: "/dashboard/admin/activity",
      label: "Review contact message",
    },
  });
}
export function staffInvitationEmail(invitation, token) {
  const href = emailUrl(`/invite/${token}`);
  return message("You’re invited to join OpenLearn administration", {
    title: "A place for you on the team.",
    preheader: "Create your administrator profile, then submit it for review.",
    eyebrow: "AN INVITATION TO OPENLEARN",
    paragraphs: [
      "You’ve been invited to help look after OpenLearn. Create your own profile and password, then submit your application for an authorized administrator to review.",
    ],
    details: [
      {
        label: "Role",
        value:
          invitation.role === "super_admin"
            ? "Super administrator"
            : "Administrator",
      },
      {
        label: "Responsibilities",
        value: invitation.permissions
          ?.map((key) => STAFF_PERMISSION_LABELS[key] || key)
          .join(", "),
      },
      { label: "Link expires", value: dateLabel(invitation.expiresAt) },
    ],
    action: { href, label: "Create your administrator profile" },
    note: "This is a private, single-use link. Access begins after your profile is approved. If you weren’t expecting an invitation, you can ignore this message.",
  });
}
export function staffApplicationEmail(applicant, invitation) {
  return message("An OpenLearn administrator profile is ready to review", {
    title: "Your next teammate is ready.",
    preheader:
      "An invited administrator has submitted their profile for review.",
    eyebrow: "ADMINISTRATOR PROFILE REVIEW",
    paragraphs: [
      "An invited staff member has created a profile. Review their details and assigned responsibilities before approving access.",
    ],
    details: [
      { label: "Name", value: applicant.name },
      {
        label: "Role",
        value:
          invitation.role === "super_admin"
            ? "Super administrator"
            : "Administrator",
      },
      { label: "Job title", value: applicant.staffTitle },
      { label: "Institution", value: applicant.institution },
    ],
    action: {
      href: "/dashboard/admin/invitations",
      label: "Review administrator profile",
    },
    note: "A submitted profile cannot sign in until an authorized administrator approves it.",
  });
}
export function staffApplicationReceiptEmail(applicant) {
  return message("Your OpenLearn administrator profile has been submitted", {
    title: "Your profile is in good hands.",
    preheader:
      "Your application has been received and is awaiting an administrator’s review.",
    eyebrow: "PROFILE SUBMITTED",
    greeting: `Hi ${applicant.name},`,
    paragraphs: [
      "Your administrator profile has been received. The team will review it and email you when a decision is made.",
      "You can sign in after approval. There is no need to submit the same profile again.",
    ],
    action: { href: "/", label: "Return to OpenLearn" },
    note: "If you need to update something, contact the administrator who invited you.",
  });
}
export function staffDecisionEmail({ name, approved, note }) {
  return message(
    approved
      ? "Your OpenLearn administrator profile is approved"
      : "Your OpenLearn administrator profile has been reviewed",
    {
      title: approved
        ? "You’re part of the team."
        : "An update on your profile.",
      preheader: approved
        ? "Your administrator profile is approved. You can now sign in."
        : "The administrator has completed the review of your application.",
      eyebrow: approved ? "PROFILE APPROVED" : "PROFILE REVIEW",
      greeting: name ? `Hi ${name},` : null,
      paragraphs: approved
        ? [
            "Your profile has been approved. Sign in with the email address from your invitation and the password you chose.",
            "Once you’re in, connect Google Authenticator from Security to add a second step to your administrator sign-in.",
          ]
        : [
            "Your administrator profile has been reviewed and has not been approved. Contact the person who invited you if you would like more information.",
          ],
      callout:
        !approved && note
          ? { label: "A note from your reviewer", text: note }
          : null,
      action: {
        href: approved ? "/admin/login" : "/contact",
        label: approved ? "Sign in to administration" : "Contact OpenLearn",
      },
      note: approved
        ? "Your access follows the responsibilities and subjects assigned by your administrator."
        : "This decision does not give access to administrator tools.",
    },
  );
}
export function passwordResetEmail({ name, token, expiresAt }) {
  return message("Reset your OpenLearn administrator password", {
    title: "A fresh start for your sign-in.",
    preheader:
      "Use your private link to reset your administrator password within 30 minutes.",
    eyebrow: "ADMINISTRATOR ACCOUNT SECURITY",
    greeting: name ? `Hi ${name},` : null,
    paragraphs: [
      "We received a request to reset your administrator password. Use the private link below to choose a new one.",
      "This link expires in 30 minutes and can be used once.",
    ],
    details: [{ label: "Link expires", value: dateLabel(expiresAt) }],
    action: {
      href: `/reset-password?token=${encodeURIComponent(token)}`,
      label: "Reset administrator password",
    },
    note: "If you did not request a reset, ignore this message. Your password will stay the same. Google Authenticator remains connected if you already enabled it. Never share this private reset link.",
  });
}
export function supportReceiptEmail({ user, contribution }) {
  const amount = new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: contribution.currency,
  }).format(contribution.amount / 100);
  return message("Thank you for supporting OpenLearn", {
    title: "A little support. A shared purpose.",
    preheader: `Your ${amount} contribution to OpenLearn has been confirmed. Thank you.`,
    eyebrow: "SUPPORT RECEIVED",
    greeting: `Hi ${user.name},`,
    paragraphs: [
      "Thank you for choosing to support OpenLearn. Your contribution helps us maintain the platform and its learning resources.",
      "We appreciate you being part of this space. Your contribution is voluntary and does not change your learning access.",
    ],
    details: [
      { label: "Contribution", value: amount },
      { label: "Payment reference", value: contribution.reference },
    ],
    action: { href: "/dashboard/support", label: "View your contribution" },
    note: "This confirmation is sent after the payment provider verifies your payment. Keep your reference if you need to contact us about it.",
  });
}
