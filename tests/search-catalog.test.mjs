import test from "node:test";
import assert from "node:assert/strict";
import { createResourceCatalog } from "../src/lib/resource-catalog.mjs";
import {
  searchCatalog,
  invalidateSearchCatalog,
} from "../backend/lib/search-catalog.js";
import { resourceSuggestions } from "../shared/resource-search.mjs";
test("typing and concurrent search fields share one fetch until expiry, and invalidation cannot let an old response replace fresh data", async () => {
  let calls = 0,
    clock = 0,
    release;
  const cache = createResourceCatalog({
    now: () => clock,
    ttl: 100,
    fetchCatalog: async () => {
      calls++;
      return { resources: [calls] };
    },
  });
  await Promise.all(Array.from({ length: 20 }, () => cache.load()));
  assert.equal(calls, 1);
  clock = 99;
  await cache.load();
  assert.equal(calls, 1);
  clock = 101;
  await cache.load();
  assert.equal(calls, 2);
  let first = true;
  const race = createResourceCatalog({
    fetchCatalog: () =>
      first
        ? ((first = false),
          new Promise((resolve) => {
            release = resolve;
          }))
        : Promise.resolve({ resources: ["fresh"] }),
  });
  const old = race.load();
  await Promise.resolve();
  race.clear();
  await race.load();
  release({ resources: ["stale"] });
  await old;
  assert.deepEqual((await race.load()).resources, ["fresh"]);
});
test("server catalog caching coalesces database reads, separates staff subject scopes and never selects private storage or document text", async () => {
  await invalidateSearchCatalog();
  let calls = 0;
  const queries = [];
  const db = {
    resource: {
      findMany: async (query) => {
        calls++;
        queries.push(query);
        return [
          {
            id: "one",
            title: "Revision notes",
            description: "D".repeat(1000),
            subject: { id: "physics", name: "Physics" },
          },
        ];
      },
    },
  };
  try {
    const student = { role: "student" };
    await Promise.all([searchCatalog(db, student), searchCatalog(db, student)]);
    assert.equal(calls, 1);
    const first = await searchCatalog(db, student);
    assert.ok(first.resources[0].description.length <= 700);
    await searchCatalog(db, { role: "admin", managedSubjectIds: ["physics"] });
    assert.equal(calls, 2);
    await searchCatalog(db, { role: "admin", managedSubjectIds: ["maths"] });
    assert.equal(calls, 3);
    assert.deepEqual(queries[0].where, { status: "published" });
    assert.deepEqual(queries[1].where, { subjectId: { in: ["physics"] } });
    for (const query of queries)
      for (const key of [
        "fileKey",
        "extractedText",
        "content",
        "author",
        "user",
      ])
        assert.equal(query.select[key], undefined);
    await invalidateSearchCatalog();
    await searchCatalog(db, student);
    assert.equal(calls, 4);
  } finally {
    await invalidateSearchCatalog();
  }
});
test("cached suggestions keep natural searches, type filters, relevance, actual file metadata and subject navigation", () => {
  const rows = [
    {
      id: "physics",
      title: "Forces and motion",
      description: "Understand acceleration",
      subject: { id: "s-physics", name: "Physics" },
      grade: "Grade 10",
      type: "notes",
      fileName: "mechanics.pdf",
      mimeType: "application/pdf",
    },
    {
      id: "prediction",
      title: "Predicted physics exam",
      description: "Mechanics practice",
      subject: { id: "s-physics", name: "Physics" },
      grade: "Grade 10",
      type: "predicted_exam",
      fileName: "exam.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    },
  ];
  assert.equal(
    resourceSuggestions(rows, "find grade10 physics resources").filter(
      (item) => item.kind === "Resource",
    ).length,
    2,
  );
  assert.equal(
    resourceSuggestions(rows, "physics pdf").find(
      (item) => item.kind === "Resource",
    ).fileName,
    "mechanics.pdf",
  );
  assert.deepEqual(
    resourceSuggestions(rows, "physics prediction exam")
      .filter((item) => item.kind === "Resource")
      .map((item) => item.id),
    ["prediction"],
  );
  assert.ok(
    resourceSuggestions(rows, "physics").some(
      (item) => item.kind === "Subject" && item.href.includes("s-physics"),
    ),
  );
  assert.deepEqual(resourceSuggestions(rows, "unknown material"), []);
});
