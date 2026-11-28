import {
  welcomeEmail,
  resourcePublishedEmail,
  contactReceiptEmail,
  contactAlertEmail,
  staffInvitationEmail,
  staffApplicationEmail,
  staffApplicationReceiptEmail,
  staffDecisionEmail,
  passwordResetEmail,
  supportReceiptEmail,
} from "./email-templates.js";
// Illustrative records only. Preview links do not contain live invitation/reset tokens.
import { emailPreviewTheme } from "./email-layout.js";
export function emailPreviews() {
  const learner = { name: "Amina Otieno" };
  const applicant = {
    name: "Daniel Mwangi",
    staffTitle: "Physics educator",
    institution: "OpenLearn sample school",
  };
  const contact = {
    name: learner.name,
    email: "learner@example.test",
    subject: "Finding learning resources",
    message:
      "Hello OpenLearn,\n\nI would like help finding Grade 10 revision notes and mock exams for Physics. Thank you for making the materials easier to find.",
  };
  const invitation = {
    role: "admin",
    permissions: ["resources", "feedback"],
    expiresAt: new Date(Date.now() + 48 * 3600000),
  };
  return [
    [
      "welcome",
      "Student welcome",
      "Sent once on a student’s first Google sign-in.",
      welcomeEmail(learner),
    ],
    [
      "resource",
      "New learning resource",
      "An optional update for students who enabled resource emails.",
      resourcePublishedEmail({
        id: "preview-resource",
        title: "Force and motion: practice for your next step",
        description:
          "A clearly organized mock exam with practice questions about Newton’s laws, force, mass, and acceleration.",
        type: "mock_exam",
        educationLevel: "Secondary",
        grade: "Grade 10",
        topic: "Mechanics",
        subject: { name: "Physics" },
        fileName: "grade-10-physics-mock-exam.pdf",
        mimeType: "application/pdf",
      }),
    ],
    [
      "contact-receipt",
      "Contact receipt",
      "Acknowledges a saved contact request without promising resolution.",
      contactReceiptEmail(contact),
    ],
    [
      "contact-alert",
      "Contact alert for staff",
      "A private notification that directs the team to the contact inbox.",
      contactAlertEmail(contact),
    ],
    [
      "staff-invitation",
      "Staff invitation",
      "An expiring, single-use link to create an administrator profile.",
      staffInvitationEmail(invitation, "preview-only-invitation"),
    ],
    [
      "staff-application",
      "Profile ready for review",
      "Notifies an authorized administrator about a submitted profile.",
      staffApplicationEmail(applicant, invitation),
    ],
    [
      "staff-submitted",
      "Profile submission receipt",
      "Confirms that an invited staff member is awaiting review.",
      staffApplicationReceiptEmail(applicant),
    ],
    [
      "staff-approved",
      "Administrator approved",
      "Explains how to sign in and connect Google Authenticator.",
      staffDecisionEmail({ name: applicant.name, approved: true }),
    ],
    [
      "staff-rejected",
      "Profile review decision",
      "Shares the review outcome and an optional administrator note.",
      staffDecisionEmail({
        name: applicant.name,
        approved: false,
        note: "Thank you for your interest. Please contact the administrator who invited you to clarify the school and subjects you will support.",
      }),
    ],
    [
      "password-reset",
      "Administrator password reset",
      "A private security link that expires after 30 minutes.",
      passwordResetEmail({
        name: applicant.name,
        token: "preview-only-reset",
        expiresAt: new Date(Date.now() + 1800000),
      }),
    ],
    [
      "support-receipt",
      "Support payment confirmation",
      "Sent once after a live contribution is verified by the payment provider.",
      supportReceiptEmail({
        user: learner,
        contribution: {
          amount: 10000,
          currency: "KES",
          reference: "preview-only-support-reference",
        },
      }),
    ],
  ].map(([id, name, description, content]) => ({
    id,
    name,
    description,
    ...content,
    lightHtml: emailPreviewTheme(content.html, "light"),
    darkHtml: emailPreviewTheme(content.html, "dark"),
  }));
}
