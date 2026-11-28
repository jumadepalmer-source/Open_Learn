import { after } from "next/server";
import { prisma } from "./db.js";
import { mailConfigured } from "./mailer.js";
import { deliverMailBatch } from "./mail-outbox.js";
export function scheduleMailDelivery() {
  if (mailConfigured())
    after(async () => {
      try {
        await deliverMailBatch(prisma);
      } catch {
        console.error("Email delivery is waiting for a later retry.");
      }
    });
}
