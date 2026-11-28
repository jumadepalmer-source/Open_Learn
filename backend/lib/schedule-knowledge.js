import { after } from "next/server";
import { prisma } from "./db.js";
import { indexResource } from "./knowledge.js";
export function scheduleKnowledge(id) {
  after(async () => {
    await indexResource(prisma, id).catch(() => {});
  });
}
