import { createHash, randomUUID } from "node:crypto";
import { readStoredFile } from "./storage.js";
import { readPublicDocument } from "./public-document.js";
import { queueCyiperReady } from "./notifications.js";
import { dataCache } from "./data-cache.js";
const sha = (value) => createHash("sha256").update(value).digest("hex");
export const knowledgeFingerprint = (resource) =>
  sha(
    JSON.stringify([
      resource.title,
      resource.content,
      resource.description,
      resource.fileKey,
      resource.externalUrl,
      resource.subjectId,
      resource.educationLevel,
      resource.topic,
      resource.subtopic,
    ]),
  );
export async function callKnowledge(
  path,
  body,
  { mimeType = "application/json", signal, timeout = 90000 } = {},
) {
  if (!process.env.AI_SERVICE_TOKEN)
    throw new Error("The document service is not configured.");
  const response = await fetch(
    `${process.env.AI_ENGINE_URL || "http://127.0.0.1:8001"}${path}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.AI_SERVICE_TOKEN}`,
        "Content-Type": mimeType,
      },
      body: mimeType === "application/json" ? JSON.stringify(body) : body,
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(timeout)])
        : AbortSignal.timeout(timeout),
      cache: "no-store",
    },
  );
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Document service unavailable (${response.status}).`);
  }
  return response.json();
}
export async function invalidateKnowledge(tx, id) {
  await tx.resourceChunk.deleteMany({ where: { resourceId: id } });
  await tx.resource.update({
    where: { id },
    data: {
      indexStatus: "pending",
      indexError: null,
      indexedAt: null,
      indexContentHash: null,
      indexLeaseId: null,
      indexLeaseUntil: null,
    },
  });
}
async function extract(buffer, mimeType) {
  const result = await callKnowledge("/v1/extract", buffer, {
    mimeType,
    timeout: 45000,
  });
  return {
    text: String(result.text || "").slice(0, 300000),
    sections: Array.isArray(result.sections)
      ? result.sections.slice(0, 300)
      : [],
  };
}
export async function indexResource(db, id) {
  const leaseId = randomUUID(),
    now = new Date();
  const claimed = await db.resource.updateMany({
    where: {
      id,
      OR: [
        {
          indexStatus: { in: ["pending", "failed"] },
          OR: [{ indexLeaseUntil: null }, { indexLeaseUntil: { lte: now } }],
        },
        { indexStatus: "indexing", indexLeaseUntil: { lte: now } },
      ],
    },
    data: {
      indexStatus: "indexing",
      indexLeaseId: leaseId,
      indexLeaseUntil: new Date(Date.now() + 240000),
      indexError: null,
    },
  });
  if (!claimed.count) return { skipped: true };
  const resource = await db.resource.findUnique({ where: { id } });
  if (!resource) return { skipped: true };
  const fingerprint = knowledgeFingerprint(resource);
  try {
    let extracted = {
      text: resource.extractedText || "",
      sections: Array.isArray(resource.extractionSections)
        ? resource.extractionSections
        : [],
    };
    let extractionStatus = resource.extractionStatus;
    if (
      resource.fileKey &&
      resource.extractionStatus !== "unsupported" &&
      (resource.extractionStatus !== "ready" || !extracted.sections.length)
    ) {
      try {
        extracted = await extract(
          await readStoredFile(resource.fileKey),
          resource.mimeType,
        );
        extractionStatus = extracted.text ? "ready" : "unsupported";
      } catch {
        extractionStatus = "failed";
        extracted = { text: "", sections: [] };
      }
    } else if (!resource.fileKey && resource.externalUrl) {
      const host = new URL(resource.externalUrl).hostname.toLowerCase();
      // Video pages are not transcripts. Administrators can supply captions as a file.
      if (!/(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/.test(host)) {
        try {
          const linked = await readPublicDocument(resource.externalUrl);
          extracted = await extract(linked.buffer, linked.mimeType);
          extractionStatus = extracted.text ? "ready" : "unsupported";
        } catch {
          extractionStatus = "failed";
        }
      } else extractionStatus = "unsupported";
    }
    const sections = [
      ...(resource.content
        ? [
            {
              text: resource.content.slice(0, 50000),
              section: "Resource notes",
              page: null,
            },
          ]
        : []),
      ...extracted.sections,
    ].slice(0, 300);
    const readable = sections.some((item) => item.text?.trim());
    if (!readable) {
      await db.resource.updateMany({
        where: { id, indexLeaseId: leaseId },
        data: {
          indexStatus: extractionStatus === "failed" ? "failed" : "unsupported",
          extractionStatus,
          extractedText: extracted.text || null,
          extractionSections: extracted.sections,
          indexError:
            extractionStatus === "failed"
              ? "The document could not be read yet. It will retry automatically."
              : "No readable text is available. Add a transcript for scans, images, or video.",
          indexLeaseId: null,
          indexLeaseUntil:
            extractionStatus === "failed"
              ? new Date(Date.now() + 300000)
              : null,
          indexContentHash: fingerprint,
        },
      });
      return { unsupported: true };
    }
    const indexed = await callKnowledge("/v1/knowledge/index", {
      title: resource.title,
      sections,
    });
    if (
      !Array.isArray(indexed.chunks) ||
      !indexed.chunks.length ||
      indexed.chunks.length > 200 ||
      typeof indexed.model !== "string" ||
      indexed.chunks.some(
        (chunk) =>
          !Array.isArray(chunk.embedding) ||
          chunk.embedding.length !== 768 ||
          chunk.embedding.some((value) => !Number.isFinite(value)),
      )
    )
      throw new Error("Incomplete document embeddings.");
    const saved = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Resource" WHERE "id"=${id} FOR UPDATE`;
      const current = await tx.resource.findUnique({ where: { id } });
      if (
        !current ||
        current.indexLeaseId !== leaseId ||
        knowledgeFingerprint(current) !== fingerprint
      )
        return false;
      await tx.resourceChunk.deleteMany({ where: { resourceId: id } });
      await tx.resourceChunk.createMany({
        data: indexed.chunks.map((chunk, ordinal) => ({
          id: randomUUID(),
          resourceId: id,
          ordinal,
          content: String(chunk.content).slice(0, 4000),
          page: chunk.page || null,
          section: chunk.section?.slice(0, 300) || null,
          embedding: chunk.embedding,
          embeddingModel: indexed.model,
          contentHash: chunk.contentHash || sha(chunk.content),
        })),
      });
      const updated = await tx.resource.update({
        where: { id },
        data: {
          extractedText: extracted.text || null,
          extractionSections: extracted.sections,
          extractionStatus,
          indexStatus: "ready",
          indexedAt: new Date(),
          indexContentHash: fingerprint,
          indexLeaseId: null,
          indexLeaseUntil: null,
          indexError: null,
        },
      });
      await queueCyiperReady(tx, updated);
      return true;
    });
    return saved
      ? { indexed: true, chunks: indexed.chunks.length }
      : { skipped: true };
  } catch {
    await db.resource.updateMany({
      where: { id, indexLeaseId: leaseId },
      data: {
        indexStatus: "failed",
        indexError:
          "Document indexing is temporarily unavailable. It will retry automatically, or you can retry from resource management.",
        indexLeaseId: null,
        indexLeaseUntil: new Date(Date.now() + 300000),
      },
    });
    return { failed: true };
  } finally {
    // Background indexing changes the visible processing status after the
    // original upload request has already finished.
    await dataCache.invalidate();
  }
}
export async function indexKnowledgeBatch(db, { limit = 2 } = {}) {
  const now = new Date();
  const resources = await db.resource.findMany({
    where: {
      OR: [
        {
          indexStatus: { in: ["pending", "failed"] },
          OR: [{ indexLeaseUntil: null }, { indexLeaseUntil: { lte: now } }],
        },
        { indexStatus: "indexing", indexLeaseUntil: { lte: now } },
      ],
    },
    orderBy: { updatedAt: "asc" },
    take: limit,
    select: { id: true },
  });
  const result = { indexed: 0, failed: 0, unsupported: 0 };
  for (const resource of resources) {
    const item = await indexResource(db, resource.id);
    for (const key of Object.keys(result)) if (item[key]) result[key]++;
  }
  return result;
}
