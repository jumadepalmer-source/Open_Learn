import { z } from "zod";
import { requirePermission, httpError } from "@backend/lib/auth";
import {
  canManageSubject,
  STAFF_PERMISSIONS,
  hasPermission,
} from "@backend/lib/permissions";
import { prisma } from "@backend/lib/db";
import { api, readJson, privateJson } from "@backend/lib/api";
import { hit, tooManyAttempts } from "@backend/lib/rateLimit";
export const runtime = "nodejs";
export const maxDuration = 80;
export const POST = api(async (request) => {
  const user = await requirePermission("resources");
  const limit = hit(`staff-writing:${user.id}`, { max: 12, windowMs: 600000 });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  const data = z
    .object({
      subjectId: z.string().min(1).max(100),
      mode: z.enum(["draft", "improve", "summary"]),
      instruction: z.string().trim().min(3).max(2000),
      title: z.string().max(180),
      description: z.string().max(5000),
      educationLevel: z.string().max(100),
      curriculum: z.string().max(100),
      topic: z.string().max(150),
      content: z.string().max(20000),
    })
    .parse(await readJson(request, 120000));
  if (!canManageSubject(user, data.subjectId))
    throw httpError(403, "Choose a subject assigned to your role.");
  const subject = await prisma.category.findFirst({
    where: { id: data.subjectId, kind: "subject" },
    select: { name: true },
  });
  if (!subject)
    throw httpError(400, "Choose a subject before using writing help.");
  if (data.mode !== "draft" && !data.content.trim())
    throw httpError(
      400,
      "Add some written content before improving or summarizing it.",
    );
  if (!process.env.AI_SERVICE_TOKEN)
    throw httpError(
      503,
      "AI writing help is waiting for its service connection.",
    );
  let result;
  try {
    const response = await fetch(
      `${process.env.AI_ENGINE_URL || "http://127.0.0.1:8001"}/v1/staff/compose`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.AI_SERVICE_TOKEN}`,
        },
        body: JSON.stringify({
          ...data,
          subject: subject.name,
          education_level: data.educationLevel,
          actor: {
            id: user.id,
            role: user.role,
            permissions: STAFF_PERMISSIONS.filter((permission) =>
              hasPermission(user, permission),
            ),
          },
        }),
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(65000)]),
        cache: "no-store",
      },
    );
    if (!response.ok) throw new Error("Writing service unavailable");
    result = z
      .object({ draft: z.string().min(1).max(24000) })
      .parse(await response.json());
  } catch {
    throw httpError(
      503,
      "AI writing help is temporarily unavailable. Your existing content has not changed.",
    );
  }
  return privateJson(result);
});
