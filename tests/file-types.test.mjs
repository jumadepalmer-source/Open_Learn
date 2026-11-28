import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileTypeInfo } from "../shared/file-types.mjs";
test("file metadata resolves the actual supported format and preserves captions, Markdown, and links", () => {
  for (const [name, icon] of [
    ["PAPER.PDF", "pdf"],
    ["lesson.docx", "docx"],
    ["deck.pptx", "pptx"],
    ["data.xlsx", "xlsx"],
    ["results.csv", "csv"],
    ["clip.mp4", "video"],
    ["clip.webm", "video"],
    ["image.webp", "photo"],
    ["notes.md", "code"],
    ["captions.vtt", "txt"],
  ])
    assert.equal(fileTypeInfo({ fileName: name }).icon, icon);
  assert.equal(
    fileTypeInfo({
      fileName: "misnamed.pdf",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }).extension,
    "DOCX",
  );
  assert.equal(fileTypeInfo({ externalUrl: "https://example.com" }).icon, null);
  assert.equal(
    fileTypeInfo({ fileName: "notes.md", mimeType: "text/plain" }).extension,
    "MD",
  );
});
test("every resolved file-format icon is bundled locally as an unmodified SVG asset", async () => {
  for (const icon of [
    "pdf",
    "docx",
    "pptx",
    "xlsx",
    "video",
    "photo",
    "txt",
    "code",
    "genericfile",
    "csv",
  ]) {
    const content = await readFile(`public/file-icons/${icon}.svg`, "utf8");
    assert.match(content, /<svg/);
    assert.doesNotMatch(content, /<script|<foreignObject|\son[a-z]+\s*=/i);
  }
  assert.match(
    await readFile("public/file-icons/NOTICE.txt", "utf8"),
    /Microsoft/,
  );
});
