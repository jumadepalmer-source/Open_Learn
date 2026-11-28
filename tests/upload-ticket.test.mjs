import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  createUploadTicket,
  verifyUploadTicket,
} from "../backend/lib/upload-ticket.js";
import { fileMetadata } from "../backend/lib/storage.js";
import { invalidatesReadCache } from "../backend/lib/data-cache.js";

test("direct upload grants are bound to the actor, login, resource and unchanged version", async () => {
  process.env.AUTH_SECRET = randomBytes(48).toString("hex");
  const user = { id: "staff-a", sessionId: "login-a", sessionVersion: 2 };
  const resource = { id: "resource-a", updatedAt: new Date() };
  const upload = {
    key: "pending/resources/00000000-0000-4000-8000-000000000000.pdf",
    fileName: "notes.pdf",
    size: 120,
  };
  const token = await createUploadTicket(user, resource, upload);
  assert.deepEqual(await verifyUploadTicket(token, user, resource), {
    key: upload.key,
    fileName: upload.fileName,
    size: upload.size,
  });
  for (const actor of [
    { ...user, id: "other" },
    { ...user, sessionId: "login-b" },
    { ...user, sessionVersion: 3 },
  ])
    await assert.rejects(verifyUploadTicket(token, actor, resource), {
      status: 403,
    });
  await assert.rejects(
    verifyUploadTicket(token, user, { ...resource, id: "other" }),
    { status: 403 },
  );
  await assert.rejects(
    verifyUploadTicket(token, user, {
      ...resource,
      updatedAt: new Date(resource.updatedAt.getTime() + 1),
    }),
    { status: 409 },
  );
  await assert.rejects(
    verifyUploadTicket(token.slice(0, -10) + "0000000000", user, resource),
    { status: 400 },
  );
});

test("upload size limits and filenames are checked before issuing storage grants", () => {
  assert.equal(
    fileMetadata("C:\\files\\math.pdf", 4000000).fileName,
    "math.pdf",
  );
  assert.equal(
    fileMetadata("lecture.mp4", 100 * 1024 * 1024).mimeType,
    "video/mp4",
  );
  for (const [name, size] of [
    ["notes.pdf", 21 * 1024 * 1024],
    ["lecture.mp4", 101 * 1024 * 1024],
    ["notes.docx", 0],
    ["script.html", 100],
    ["file.txt", -1],
  ])
    assert.throws(() => fileMetadata(name, size));
  assert.equal(invalidatesReadCache("/api/resources/a/file/initiate"), false);
  assert.equal(invalidatesReadCache("/api/resources/a/file/complete"), true);
});
