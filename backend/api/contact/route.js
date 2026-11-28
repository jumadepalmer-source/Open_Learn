import { z } from "zod";
import { prisma } from "@backend/lib/db";
import { api, privateJson, readJson } from "@backend/lib/api";
import { hit, clientAddress, tooManyAttempts } from "@backend/lib/rateLimit";
import { queueContactMail } from "@backend/lib/mail-notifications";
import { scheduleMailDelivery } from "@backend/lib/schedule-mail";
export const dynamic = "force-dynamic";
export const POST = api(async (request) => {
  const limit = hit(`contact:${clientAddress(request)}`, {
    max: 5,
    windowMs: 3600000,
  });
  if (!limit.allowed)
    return tooManyAttempts(
      limit.retryAfter,
      "You have sent several messages. Please try again later.",
    );
  const data = z
    .object({
      name: z.string().trim().min(2).max(120),
      email: z
        .string()
        .trim()
        .email()
        .max(200)
        .transform((value) => value.toLowerCase()),
      subject: z.enum([
        "General question",
        "Student account",
        "Learning resources",
        "Privacy request",
        "Other",
      ]),
      message: z
        .string()
        .trim()
        .min(10, "Add a little more detail so we can help.")
        .max(5000),
    })
    .parse(await readJson(request, 30000));
  await prisma.$transaction(async (tx) => {
    const contact = await tx.contactMessage.create({ data });
    await queueContactMail(tx, contact);
  });
  scheduleMailDelivery();
  return privateJson(
    {
      message:
        "Your message has been received. An administrator will review it and can reply to the email you provided.",
    },
    { status: 202 },
  );
});
