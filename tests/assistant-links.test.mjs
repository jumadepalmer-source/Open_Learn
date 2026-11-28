import test from "node:test";
import assert from "node:assert/strict";
import {
  resourceLinkKey,
  sourceForLink,
  unlinkedSources,
  linkedSources,
} from "../shared/assistant-links.mjs";
const origin = "https://learn.example.test",
  sources = [
    {
      id: "p1",
      title: "Physics notes",
      href: "/dashboard/library/physics#page=1",
      fileName: "physics.pdf",
    },
    {
      id: "p2",
      title: "Physics notes",
      href: "/dashboard/library/physics#page=2",
      fileName: "physics.pdf",
    },
    {
      id: "s1",
      title: "Force slides",
      href: "/dashboard/library/slides",
      fileName: "force.pptx",
    },
  ];
test("inline file branding only matches verified own-origin resource links", () => {
  assert.equal(
    sourceForLink(
      "https://learn.example.test/dashboard/library/physics",
      sources,
      origin,
    ).fileName,
    "physics.pdf",
  );
  for (const value of [
    "https://other.example.test/dashboard/library/physics",
    "javascript:alert(1)",
    "//other.example.test/dashboard/library/physics",
    "/dashboard/library/unknown",
    "https://user@learn.example.test/dashboard/library/physics",
  ])
    assert.equal(sourceForLink(value, sources, origin), null);
  assert.equal(
    resourceLinkKey("/dashboard/library/physics#page=2", origin),
    "/dashboard/library/physics",
  );
});
test("only verified linked files become answer citations, with one entry per document", () => {
  const text =
    "Read [the first page](/dashboard/library/physics#page=1), " +
    "[the next page](/dashboard/library/physics#page=2) and " +
    "[an unrelated file](https://other.example.test/dashboard/library/slides).";
  assert.deepEqual(
    linkedSources(text, sources, origin).map((source) => source.id),
    ["p1"],
  );
});
test("cited materials are not repeated as cards and multiple page citations become one compact resource link", () => {
  assert.deepEqual(
    unlinkedSources(
      "Read [the notes](/dashboard/library/physics#page=1).",
      sources,
      origin,
    ).map((item) => item.id),
    ["s1"],
  );
  assert.deepEqual(
    unlinkedSources("Here are useful resources.", sources, origin).map(
      (item) => item.id,
    ),
    ["p1", "s1"],
  );
  assert.equal(
    unlinkedSources(
      "Read [notes](https://other.example.test/dashboard/library/physics).",
      sources,
      origin,
    ).length,
    2,
  );
});
