import { decryptTotpSecret } from "./mfa-crypto.js";
import { staffInvitationEmail } from "./email-templates.js";
export function invitationDelivery(invitation) {
  if (!process.env.APP_URL)
    throw Object.assign(
      new Error("Invitation delivery is awaiting platform configuration."),
      { code: "setup_required" },
    );
  const token = decryptTotpSecret(
    invitation.encryptedToken,
    `invitation:${invitation.id}`,
  );
  return staffInvitationEmail(invitation, token);
}
