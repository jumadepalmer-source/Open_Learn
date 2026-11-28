import { emailSubject } from "./email-layout.js";
export const isMailAddress = (value) =>
  typeof value === "string" &&
  value.length <= 254 &&
  /^[^\s<>@"(),;:\x00-\x1f\x7f]+@[^\s<>@"(),;:\x00-\x1f\x7f]+\.[^\s<>@"(),;:\x00-\x1f\x7f]+$/.test(
    value,
  );
export function safeMailMessage({ to, subject, text, html }) {
  const recipients = Array.isArray(to) ? to : [to];
  if (
    !recipients.length ||
    recipients.length > 50 ||
    recipients.some((value) => !isMailAddress(value))
  )
    throw Object.assign(new Error("The email recipient is invalid."), {
      code: "invalid_recipient",
    });
  const safeSubject = emailSubject(subject);
  if (!safeSubject || (!text && !html))
    throw Object.assign(new Error("The email content is incomplete."), {
      code: "invalid_message",
    });
  return {
    to: Array.isArray(to) ? recipients : recipients[0],
    subject: safeSubject,
    ...(text ? { text: String(text).replace(/\u0000/g, "") } : {}),
    ...(html ? { html: String(html).replace(/\u0000/g, "") } : {}),
  };
}
