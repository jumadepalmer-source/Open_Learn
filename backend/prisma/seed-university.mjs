import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import {
  UNIVERSITY_RESOURCES,
  LEGACY_RESOURCE_IDS,
} from "../../shared/university-catalog.mjs";
import { UNIVERSITY_CONTENT } from "./university-content.mjs";
import { storeFile, removeStoredFile } from "../lib/storage.js";
import { dataCache } from "../lib/data-cache.js";

export async function seedUniversity(db, author, { planOnly = false } = {}) {
  const previous = await db.resource.findMany({
    where: { id: { in: LEGACY_RESOURCE_IDS } },
    include: { subject: true },
  });
  const existing = await db.resource.findMany({
    where: { id: { in: UNIVERSITY_RESOURCES.map((row) => row.id) } },
    select: { id: true, fileKey: true },
  });
  if (planOnly)
    return {
      remove: previous.map((row) => ({ id: row.id, title: row.title })),
      add: UNIVERSITY_RESOURCES.filter(
        (row) => !existing.some((old) => old.id === row.id),
      ).map((row) => ({
        id: row.id,
        title: row.title,
        grade: row.grade,
        subject: row.subject.name,
      })),
    };
  if (author.role !== "super_admin" || author.status !== "active")
    throw Error("An active seed super administrator is required.");
  const run = randomUUID(),
    directory = resolve(".tmp", "university-seed", run);
  await mkdir(directory, { recursive: true });
  await writeFile(
    resolve(directory, "previous-resources.json"),
    JSON.stringify(previous, null, 2),
  );
  const missing = UNIVERSITY_RESOURCES.filter(
    (row) => !existing.some((old) => old.id === row.id),
  );
  const manifest = resolve(directory, "manifest.json");
  await writeFile(
    manifest,
    JSON.stringify(
      missing.map((row) => ({ ...row, content: UNIVERSITY_CONTENT[row.id] })),
      null,
      2,
    ),
  );
  const python =
    process.env.PYTHON_EXECUTABLE ||
    (existsSync(".venv/Scripts/python.exe")
      ? resolve(".venv/Scripts/python.exe")
      : existsSync(".venv/bin/python")
        ? resolve(".venv/bin/python")
        : "python");
  await new Promise((done, fail) => {
    const child = spawn(
      python,
      ["backend/prisma/create-university-files.py", manifest, directory],
      { stdio: "inherit", windowsHide: true },
    );
    child.on("error", fail);
    child.on("exit", (code) =>
      code === 0 ? done() : fail(Error("University file generation failed.")),
    );
  });
  const prepared = new Map();
  let committed = false;
  try {
    for (const row of missing) {
      const bytes = await readFile(resolve(directory, row.fileName));
      prepared.set(
        row.id,
        await storeFile(
          new File([bytes], row.fileName, { type: row.mimeType }),
        ),
      );
    }
    await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${author.id} FOR UPDATE`;
        const currentAuthor = await tx.user.findUnique({
          where: { id: author.id },
        });
        if (
          currentAuthor?.role !== "super_admin" ||
          currentAuthor.status !== "active"
        )
          throw Error("Seed administrator access changed.");
        const ids = JSON.stringify(previous.map((row) => row.id));
        await tx.$queryRaw`SELECT "id" FROM "Resource" WHERE "id" IN (SELECT jsonb_array_elements_text(${ids}::jsonb)) ORDER BY "id" FOR UPDATE`;
        const current = await tx.resource.findMany({
          where: { id: { in: previous.map((row) => row.id) } },
        });
        if (
          current.length !== previous.length ||
          current.some(
            (row) =>
              row.updatedAt.getTime() !==
              previous.find((old) => old.id === row.id).updatedAt.getTime(),
          )
        )
          throw Error(
            "A legacy resource changed during preparation. Rerun the seed to review its current version.",
          );
        const subjects = {};
        for (const [name, color] of [
          ["Mathematics", "blue"],
          ["Statistics", "purple"],
          ["Engineering", "teal"],
        ]) {
          const category = await tx.category.upsert({
            where: { kind_name: { kind: "subject", name } },
            update: {},
            create: { kind: "subject", name, color },
          });
          subjects[name] = category.id;
        }
        for (const [kind, names] of [
          ["level", ["University"]],
          ["curriculum", ["University curriculum"]],
          ["grade", ["Bachelor's degree", "Master's degree"]],
          [
            "course",
            [...new Set(UNIVERSITY_RESOURCES.map((row) => row.course))],
          ],
          ["topic", [...new Set(UNIVERSITY_RESOURCES.map((row) => row.topic))]],
        ])
          for (const name of names)
            await tx.category.upsert({
              where: { kind_name: { kind, name } },
              update: {},
              create: { kind, name },
            });
        for (const row of missing) {
          await tx.resource.create({
            data: {
              id: row.id,
              title: row.title,
              description: row.description,
              type: row.type,
              subjectId: subjects[row.subject.name],
              authorId: author.id,
              educationLevel: row.educationLevel,
              curriculum: row.curriculum,
              grade: row.grade,
              course: row.course,
              topic: row.topic,
              targetGroup: row.grade + " learners",
              educationalCategory: "OpenLearn university collection",
              learningObjectives:
                "Develop and verify " +
                row.topic.toLowerCase() +
                " calculations; interpret worked examples and state modelling assumptions.",
              content: UNIVERSITY_CONTENT[row.id],
              status: "published",
              publishedAt: new Date(),
              allowDownload: true,
              ...prepared.get(row.id),
              ...(row.type === "mock_exam"
                ? {
                    examYear: new Date().getUTCFullYear(),
                    examDurationMinutes:
                      row.subject.name === "Engineering" ? 60 : 45,
                    totalMarks: row.subject.name === "Engineering" ? 40 : 30,
                  }
                : {}),
            },
          });
          await tx.auditLog.create({
            data: {
              actorId: author.id,
              action: "resource.created",
              entityType: "resource",
              entityId: row.id,
              detail: row.title + " | University collection seed",
            },
          });
        }
        if (previous.length) {
          await tx.auditLog.createMany({
            data: previous.map((row) => ({
              actorId: author.id,
              action: "resource.deleted",
              entityType: "resource",
              entityId: row.id,
              detail:
                row.title +
                " | Replaced school orientation seed with university collection",
            })),
          });
          await tx.mailJob.updateMany({
            where: {
              resourceId: { in: previous.map((row) => row.id) },
              status: { in: ["queued", "processing"] },
            },
            data: { status: "cancelled", leaseId: null, leaseUntil: null },
          });
          await tx.resource.deleteMany({
            where: { id: { in: previous.map((row) => row.id) } },
          });
        }
        const notice = await tx.notice.findUnique({
          where: { id: "welcome-notice" },
        });
        if (!notice)
          await tx.notice.create({
            data: {
              id: "welcome-notice",
              title: "Your next step at university",
              body: "Explore bachelor's and master's materials in mathematics, statistics and engineering. Filter by degree and course, save useful resources, and ask Cyiper about your reading.",
              authorId: author.id,
            },
          });
        else if (/sample collection/.test(notice.body))
          await tx.notice.update({
            where: { id: "welcome-notice" },
            data: {
              title: "Your next step at university",
              body: "Explore bachelor's and master's materials in mathematics, statistics and engineering. Filter by degree and course, save useful resources, and ask Cyiper about your reading.",
            },
          });
      },
      { maxWait: 30000, timeout: 120000 },
    );
    committed = true;
    await dataCache.invalidate();
    const cleanup = [];
    for (const row of previous)
      if (row.fileKey)
        try {
          await removeStoredFile(row.fileKey);
        } catch {
          cleanup.push(row.id);
          await db.auditLog.create({
            data: {
              actorId: author.id,
              action: "resource.file_cleanup_pending",
              entityType: "resource",
              entityId: row.id,
              detail: row.title,
            },
          });
        }
    return {
      removed: previous.length,
      created: missing.length,
      universityResources: UNIVERSITY_RESOURCES.length,
      cleanupPending: cleanup,
    };
  } finally {
    if (!committed)
      for (const item of prepared.values())
        await removeStoredFile(item.fileKey).catch(() => {});
  }
}
