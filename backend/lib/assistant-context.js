import { prisma } from "./db.js";
import { accessibleResource, resourceScope } from "./auth.js";
import { callKnowledge } from "./knowledge.js";
const pgArray = (items) =>
  `{${items.map((item) => JSON.stringify(item)).join(",")}}`;
export async function assistantResources(user, message, currentPath, signal) {
  const scope = resourceScope(user);
  const match =
    /^\/dashboard\/library\/([^/?#]+)$/.exec(currentPath) ||
    (user.role !== "student"
      ? /^\/dashboard\/admin\/resources\/([^/?#]+)\/edit$/.exec(currentPath)
      : null);
  const selected = match
    ? await accessibleResource(user, decodeURIComponent(match[1]))
    : null;
  let vector = null,
    model = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";
  try {
    const embedded = await callKnowledge(
      "/v1/knowledge/query",
      { query: message },
      { signal, timeout: 16000 },
    );
    if (
      embedded.embedding?.length === 768 &&
      embedded.embedding.every(Number.isFinite)
    ) {
      vector = pgArray(embedded.embedding);
      model = embedded.model;
    }
  } catch {
    if (signal?.aborted) throw new Error("Request stopped");
  }
  const terms = [...new Set(message.match(/[\p{L}\p{N}]{3,}/gu) || [])].slice(
    0,
    12,
  );
  const lexical = terms.length
    ? {
        OR: terms.flatMap((term) =>
          [
            "title",
            "description",
            "topic",
            "subtopic",
            "course",
            "extractedText",
          ].map((field) => ({
            [field]: { contains: term, mode: "insensitive" },
          })),
        ),
      }
    : {};
  // Scope is enforced in SQL before ranking; no unauthorized chunk can enter context.
  const restricted = user.role === "admin" && user.managedSubjectIds.length;
  const ranked = await prisma.$queryRawUnsafe(
    `SELECT c."id",c."resourceId",c."content",c."page",c."section",c."ordinal",
  (CASE WHEN $1::double precision[] IS NOT NULL AND c."embeddingModel"=$2 AND cardinality(c."embedding")=768 THEN COALESCE((SELECT SUM(e.value*q.value) FROM unnest(c."embedding") WITH ORDINALITY e(value,n) JOIN unnest($1::double precision[]) WITH ORDINALITY q(value,n) USING(n)),0) ELSE 0 END
   + ts_rank_cd(to_tsvector('simple',c."content"),plainto_tsquery('simple',$5))*0.2) AS score
  FROM "ResourceChunk" c JOIN "Resource" r ON r."id"=c."resourceId"
  WHERE r."indexStatus"='ready' AND ($3::boolean OR r."status"='published') AND ($4::text[] IS NULL OR r."subjectId"=ANY($4::text[]))
  ORDER BY score DESC,c."ordinal" ASC LIMIT 24`,
    vector,
    model,
    user.role !== "student",
    restricted ? pgArray(user.managedSubjectIds) : null,
    message,
  );
  const [relevant, latest] = await Promise.all([
    prisma.resource.findMany({
      where: {
        AND: [
          scope,
          {
            OR: [
              ...(ranked.length
                ? [
                    {
                      id: {
                        in: [
                          ...new Set(ranked.map((chunk) => chunk.resourceId)),
                        ],
                      },
                    },
                  ]
                : []),
              ...(terms.length ? [lexical] : []),
            ],
          },
        ],
      },
      include: { subject: true },
      take: 20,
      orderBy: { updatedAt: "desc" },
    }),
    prisma.resource.findMany({
      where: scope,
      include: { subject: true },
      take: 8,
      orderBy: { updatedAt: "desc" },
    }),
  ]);
  let overview = [];
  if (selected?.indexStatus === "ready") {
    const chunks = await prisma.resourceChunk.findMany({
      where: { resourceId: selected.id },
      orderBy: { ordinal: "asc" },
      select: {
        id: true,
        resourceId: true,
        content: true,
        page: true,
        section: true,
        ordinal: true,
      },
    });
    // Broad summaries sample across the entire document, alongside semantic matches.
    overview =
      chunks.length <= 8
        ? chunks
        : Array.from(
            { length: 8 },
            (_, i) => chunks[Math.round((i * (chunks.length - 1)) / 7)],
          );
  }
  const ids = [...new Set(ranked.map((chunk) => chunk.resourceId))];
  const resources = [
    ...new Map(
      [
        ...(selected ? [selected] : []),
        ...relevant.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)),
        ...latest,
      ].map((resource) => [resource.id, resource]),
    ).values(),
  ].slice(0, 30);
  let budget = 130000;
  return resources.map((resource) => {
    const chunks = [
      ...new Map(
        [...overview, ...ranked]
          .filter((chunk) => chunk.resourceId === resource.id)
          .map((chunk) => [chunk.id, chunk]),
      ).values(),
    ].slice(0, 12);
    const citations = chunks.map((chunk) => ({
      id: chunk.id,
      title: `${resource.title} · ${chunk.section || "Document excerpt"}`,
      href: `/dashboard/library/${resource.id}#source-${chunk.id}`,
      page: chunk.page,
      section: chunk.section,
    }));
    let text = chunks
      .map(
        (chunk, index) =>
          `[Source ${citations[index].id}: ${chunk.section || "Document excerpt"}${chunk.page ? `, page ${chunk.page}` : ""}; ${citations[index].href}]\n${chunk.content}`,
      )
      .join("\n\n");
    // A readable unindexed resource remains available; never claim semantic retrieval for it.
    if (!text)
      text = [resource.content, resource.extractedText]
        .filter(Boolean)
        .join("\n\n")
        .slice(0, 20000);
    text = text.slice(0, Math.min(25000, Math.max(0, budget)));
    budget -= text.length;
    return {
      id: resource.id,
      title: resource.title,
      description: resource.description,
      subject: resource.subject.name,
      topic: resource.topic,
      type: resource.type,
      status: resource.status,
      fileName: resource.fileName,
      mimeType: resource.mimeType,
      fileSize: resource.fileSize,
      educationLevel: resource.educationLevel,
      curriculum: resource.curriculum,
      grade: resource.grade,
      course: resource.course,
      indexStatus: resource.indexStatus,
      updatedAt: resource.updatedAt.toISOString(),
      href:
        user.role === "student"
          ? `/dashboard/library/${resource.id}`
          : `/dashboard/admin/resources/${resource.id}/edit`,
      text,
      citations,
      retrieval: vector ? "semantic_and_text" : "text",
      indexStatus: resource.indexStatus,
    };
  });
}
