import test from "node:test";
import assert from "node:assert/strict";
import { assistantFor } from "../shared/assistant-personas.mjs";

test("students get Cyiper and staff get the resource-management Atlas persona", () => {
  const cyiper = assistantFor({ role: "student" });
  assert.equal(cyiper.name, "Cyiper");
  assert.deepEqual(cyiper.prompts, [
    "Help me find a resource in the library",
    "How do I open and download a learning resource?",
    "Where can I find my recently opened resources?",
    "How do I save a resource for later?",
    "How do I send feedback to my administrators?",
  ]);
  for (const role of ["admin", "super_admin"]) {
    const assistant = assistantFor({ role });
    assert.equal(assistant.name, "Atlas");
    assert.equal(assistant.kind, "administration");
    assert.ok(
      assistant.prompts.some((prompt) => /resource|draft/i.test(prompt)),
    );
    assert.ok(
      !assistant.prompts.some((prompt) =>
        /learning resource in the library/i.test(prompt),
      ),
    );
  }
});
