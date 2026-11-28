import { after } from "next/server";
import { prisma } from "./db.js";
import { pushConfigured } from "./push-security.js";
import { deliverPushBatch } from "./push-outbox.js";
export function schedulePushDelivery() {
  if (pushConfigured())
    after(async () => {
      try {
        await deliverPushBatch(prisma);
      } catch {
        console.error("Push delivery is waiting for a later retry.");
      }
    });
}
