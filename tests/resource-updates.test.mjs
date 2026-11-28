import test from "node:test";
import assert from "node:assert/strict";
import {
  parseResourceChanges,
  resourceInput,
} from "../backend/lib/validation.js";
test("partial resource edits preserve publication and download settings unless explicitly changed", () => {
  assert.deepEqual(parseResourceChanges({ allowDownload: false }), {
    allowDownload: false,
  });
  assert.deepEqual(parseResourceChanges({ title: "A clearer title" }), {
    title: "A clearer title",
  });
  const previous = {
    title: "Published notes",
    description: "An educational learning resource.",
    subjectId: "physics",
    educationLevel: "Secondary",
    curriculum: "CBC",
    type: "notes",
    status: "published",
    allowDownload: false,
    topic: "Mechanics",
  };
  const changed = resourceInput.parse({
    ...previous,
    ...parseResourceChanges({
      description: "An updated description for these notes.",
    }),
  });
  assert.equal(changed.status, "published");
  assert.equal(changed.allowDownload, false);
  assert.equal(changed.topic, "Mechanics");
  assert.equal(parseResourceChanges({ status: "draft" }).status, "draft");
  assert.throws(() => parseResourceChanges({ status: "public" }));
});
