import nodemailer from "nodemailer";
import { brevoSender, sendBrevoMail } from "./brevo.js";
import { safeMailMessage } from "./mail-message.js";

let transport;
let readiness;

function getTransport() {
  if (transport) return transport;
  if (
    !process.env.SMTP_HOST ||
    !process.env.SMTP_USER ||
    !process.env.SMTP_PASSWORD
  )
    return null;
  transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
  return transport;
}

export async function sendMail({ to, subject, text, html }) {
  const provider = mailProvider();
  if (provider === "disabled") return false;
  if (provider === "brevo") return sendBrevoMail({ to, subject, text, html });
  const sender =
    process.env.SMTP_FROM ||
    process.env.MAIL_FROM_EMAIL ||
    process.env.SMTP_USER;
  const client = getTransport();
  if (!client || !sender) return false;
  await client.sendMail({
    from: sender,
    ...safeMailMessage({ to, subject, text, html }),
  });
  return true;
}

export function mailProvider(env = process.env) {
  if (["brevo", "smtp", "disabled"].includes(env.MAIL_PROVIDER))
    return env.MAIL_PROVIDER;
  return env.BREVO_API_KEY ? "brevo" : "smtp";
}

export function mailConfigured(env = process.env) {
  const provider = mailProvider(env);
  if (provider === "disabled") return false;
  if (provider === "brevo")
    return Boolean(env.BREVO_API_KEY && brevoSender(env));
  return Boolean(
    env.SMTP_HOST &&
    env.SMTP_USER &&
    env.SMTP_PASSWORD &&
    (env.SMTP_FROM || env.MAIL_FROM_EMAIL || env.SMTP_USER),
  );
}

export async function verifyMailConnection() {
  if (!mailConfigured())
    return {
      status: "setup_required",
      message: "Email delivery is waiting for configuration.",
    };
  if (readiness && readiness.expires > Date.now()) return readiness.result;
  let result;
  try {
    if (mailProvider() === "brevo") {
      const response = await fetch("https://api.brevo.com/v3/senders", {
        headers: {
          "api-key": process.env.BREVO_API_KEY,
          accept: "application/json",
        },
        signal: AbortSignal.timeout(15000),
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok)
        result = {
          status: "restricted",
          message: /unrecognised IP|unrecognized IP/i.test(data.message || "")
            ? "Brevo is blocking this server’s IP address. Review the authorized IPs in Brevo Security."
            : "Brevo could not authorize the connection. Review the API key and its permissions.",
        };
      else if (
        !data.senders?.some(
          (sender) =>
            sender.email.toLowerCase() ===
              process.env.MAIL_FROM_EMAIL.toLowerCase() && sender.active,
        )
      )
        result = {
          status: "sender_not_verified",
          message:
            "Verify the configured sender address in Brevo before sending messages.",
        };
      else {
        const accountResponse = await fetch(
          "https://api.brevo.com/v3/account",
          {
            headers: {
              "api-key": process.env.BREVO_API_KEY,
              accept: "application/json",
            },
            signal: AbortSignal.timeout(15000),
            cache: "no-store",
          },
        );
        const account = accountResponse.ok
          ? await accountResponse.json()
          : null;
        result =
          account?.relay?.enabled === false
            ? {
                status: "activation_required",
                message:
                  "Brevo accepts this server and the sender is active, but transactional sending is not enabled on the Brevo account. Activate transactional email in Brevo to finish live delivery.",
              }
            : account
              ? {
                  status: "ready",
                  message:
                    "Brevo authorized the connection and the sender is active.",
                }
              : {
                  status: "unavailable",
                  message:
                    "The sender is active, but the account’s sending status could not be verified.",
                };
      }
    } else {
      await getTransport().verify();
      result = {
        status: "ready",
        message: "The SMTP server accepted the connection and credentials.",
      };
    }
  } catch {
    result = {
      status: "unavailable",
      message:
        "The email provider could not be reached. Try checking again shortly.",
    };
  }
  readiness = { expires: Date.now() + 30000, result };
  return result;
}
