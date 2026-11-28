import { z } from "zod";
import { currentUser, requireUser, USER_SELECT } from "@backend/lib/auth";
import { api, readJson, privateJson } from "@backend/lib/api";
import { prisma } from "@backend/lib/db";
import { googleConfigured } from "@backend/lib/google-auth";
import { RESOURCE_TYPES } from "@shared/learning.mjs";
export const dynamic = "force-dynamic";
export const GET = api(async () =>
  privateJson({
    user: await currentUser(),
    googleConfigured: googleConfigured(),
  }),
);
export const PATCH = api(async (request) => {
  const user = await requireUser();
  const data = z
    .object({
      name: z.string().trim().min(2).max(120),
      bio: z.string().trim().max(1000).nullable().optional(),
      educationLevel: z.string().trim().max(100).nullable().optional(),
      curriculum: z.string().trim().max(100).nullable().optional(),
      emailResourceUpdates: z.boolean().optional(),
      grade: z.string().trim().max(100).nullable().optional(),
      course: z.string().trim().max(120).nullable().optional(),
      topic: z.string().trim().max(150).nullable().optional(),
      preferredSubjectIds: z.array(z.string().max(100)).max(100).optional(),
      preferredResourceTypes: z
        .array(z.enum(RESOURCE_TYPES))
        .max(RESOURCE_TYPES.length)
        .optional(),
    })
    .parse(await readJson(request));
  if (
    data.preferredSubjectIds &&
    (await prisma.category.count({
      where: {
        id: { in: [...new Set(data.preferredSubjectIds)] },
        kind: "subject",
      },
    })) !== new Set(data.preferredSubjectIds).size
  )
    throw Object.assign(
      new Error("Choose existing subjects for your learning preferences."),
      { status: 400 },
    );
  return privateJson({
    user: await prisma.user.update({
      where: { id: user.id },
      data,
      select: USER_SELECT,
    }),
  });
});
