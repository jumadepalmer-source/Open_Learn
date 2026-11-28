import test from "node:test";
import assert from "node:assert/strict";
import {
  resourceSearchPlan,
  relevanceScore,
  searchExcerpt,
} from "../shared/resource-search.mjs";
import { mediaRange } from "../backend/lib/media-range.js";
import { validateFile } from "../backend/lib/storage.js";
test("natural resource searches keep grade metadata and meaningful terms without generic request words", () => {
  assert.deepEqual(resourceSearchPlan("please find grade10 resources for me"), {
    terms: ["grade", "10"],
    types: [],
  });
  assert.deepEqual(resourceSearchPlan("maths prediction exam papers"), {
    terms: ["mathematics"],
    types: ["predicted_exam"],
  });
  assert.deepEqual(resourceSearchPlan("MP4 videos"), {
    terms: ["mp4"],
    types: ["video"],
  });
});
test("help-centre style relevance prefers exact titles, matching metadata, and relevant excerpts", () => {
  const exact = {
    title: "Force and motion",
    description: "Science material.",
    subject: { name: "Physics" },
  };
  assert.ok(
    relevanceScore(exact, "force") >
      relevanceScore(
        {
          ...exact,
          title: "Science material",
          description: "A force is discussed.",
        },
        "force",
      ),
  );
  assert.match(
    searchExcerpt(
      { description: "Introduction. How force changes motion. A final note." },
      "force",
    ),
    /force/,
  );
});
test("video seeking accepts a single bounded range, including suffixes, and rejects invalid ranges", () => {
  assert.deepEqual(mediaRange("bytes=4-12", 100), { start: 4, end: 12 });
  assert.deepEqual(mediaRange("bytes=-10", 100), { start: 90, end: 99 });
  assert.deepEqual(mediaRange("bytes=90-", 100), { start: 90, end: 99 });
  for (const value of ["bytes=200-", "bytes=2-1", "bytes=0-1,4-5", "bytes=-0"])
    assert.equal(mediaRange(value, 100), false);
});
test("video uploads validate media signatures and reject a renamed document", () => {
  const mp4 = Buffer.concat([
    Buffer.from([0, 0, 0, 24]),
    Buffer.from("ftypisom"),
    Buffer.alloc(12),
  ]);
  assert.equal(validateFile("lesson.mp4", mp4).mimeType, "video/mp4");
  assert.throws(() =>
    validateFile("lesson.mp4", Buffer.from("this is a renamed text document")),
  );
});
