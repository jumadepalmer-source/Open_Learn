import { z } from "zod";
import { RESOURCE_TYPES } from "../../shared/learning.mjs";

export const resourceTypes = RESOURCE_TYPES;
export const resourceStatuses = ["draft", "published", "archived"];
export const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((s) => s || null);
export const safeUrl = z
  .string()
  .trim()
  .url("Enter a valid link.")
  .max(2000)
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        ["http:", "https:"].includes(url.protocol) &&
        !url.username &&
        !url.password
      );
    } catch {
      return false;
    }
  }, "Use an http or https link.");
export const resourceInput = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Give the resource a title of at least 3 characters.")
    .max(180),
  description: z
    .string()
    .trim()
    .min(10, "Add a description of at least 10 characters.")
    .max(5000),
  subjectId: z.string().min(1, "Choose a subject.").max(100),
  educationLevel: z
    .string()
    .trim()
    .min(1, "Choose an education level.")
    .max(100),
  curriculum: z.string().trim().min(1, "Choose a curriculum.").max(100),
  grade: optionalText(100),
  course: optionalText(120),
  topic: optionalText(150),
  subtopic: optionalText(150),
  targetGroup: optionalText(150),
  educationalCategory: optionalText(120),
  learningObjectives: optionalText(3000),
  examYear: z.number().int().min(2000).max(2100).nullish(),
  examDurationMinutes: z.number().int().min(1).max(600).nullish(),
  totalMarks: z.number().int().min(1).max(10000).nullish(),
  dueAt: z
    .preprocess(
      (value) => (value instanceof Date ? value.toISOString() : value),
      z.string().datetime({ offset: true }).nullish(),
    )
    .transform((value) => (value ? new Date(value) : null)),
  type: z.enum(resourceTypes),
  status: z.enum(resourceStatuses).default("draft"),
  content: optionalText(100000),
  externalUrl: z
    .union([safeUrl, z.literal(""), z.null()])
    .optional()
    .transform((s) => s || null),
  allowDownload: z.boolean().default(true),
});
export const credentialsInput = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(200)
    .transform((s) => s.toLowerCase()),
  password: z.string().min(1).max(100),
});
export function parseResourceChanges(input) {
  const parsed = resourceInput.partial().parse(input);
  // Zod defaults also run inside optional fields. Apply only submitted fields
  // so editing downloads or a title cannot silently unpublish a resource.
  return Object.fromEntries(
    Object.entries(parsed).filter(([key]) => Object.hasOwn(input, key)),
  );
}
export const passwordInput = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(72, "Use no more than 72 characters.")
  .refine(
    (s) => Buffer.byteLength(s, "utf8") <= 72,
    "Use no more than 72 UTF-8 bytes.",
  );
export const categoryInput = z.object({
  name: z.string().trim().min(2).max(100),
  kind: z.enum(["subject", "level", "curriculum", "grade", "course", "topic"]),
  color: z
    .enum(["blue", "green", "purple", "amber", "rose", "teal"])
    .default("blue"),
  parentId: z.string().max(100).nullable().optional(),
});
export const safeNext = (value) =>
  typeof value === "string" &&
  /^\/dashboard(?:[/?#]|$)/.test(value) &&
  !value.includes("\\")
    ? value
    : "/dashboard";
