import { isMailAddress, safeMailMessage } from "./mail-message.js";
import { emailSubject } from "./email-layout.js";

export function brevoSender(env = process.env) {
  const email = (env.MAIL_FROM_EMAIL || "").trim();
  return isMailAddress(email)
    ? { email, name: emailSubject(env.MAIL_FROM_NAME || "OpenLearn") }
    : null;
}

export async function sendBrevoMail(
  { to, subject, text, html },
  { env = process.env, fetchImpl = fetch } = {},
) {
  const sender = brevoSender(env);
  if (!env.BREVO_API_KEY || !sender) return false;
  ({ to, subject, text, html } = safeMailMessage({ to, subject, text, html }));
  const recipients = (Array.isArray(to) ? to : [to]).map((email) => ({
    email,
  }));
  let response;
  try {
    response = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": env.BREVO_API_KEY,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender,
        to: recipients,
        subject,
        ...(html ? { htmlContent: html } : {}),
        ...(text ? { textContent: text } : {}),
        tags: ["openlearn"],
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    throw Object.assign(
      new Error("The email provider connection was interrupted."),
      {
        code:
          error.name === "TimeoutError" ? "brevo_timeout" : "brevo_connection",
      },
    );
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = /^[a-zA-Z0-9_]{1,40}$/.test(data.code || "")
      ? data.code
      : "rejected";
    throw Object.assign(
      new Error("The email provider could not accept the message."),
      { code: `brevo_${response.status}_${code}` },
    );
  }
  if (!data.messageId && !data.messageIds?.length)
    throw Object.assign(
      new Error("The email provider did not confirm acceptance."),
      { code: "brevo_unconfirmed" },
    );
  return true;
}
