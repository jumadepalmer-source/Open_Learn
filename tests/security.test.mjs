import test from "node:test";
import assert from "node:assert/strict";
import {
  safeNext,
  safeUrl,
  passwordInput,
  credentialsInput,
  resourceInput,
} from "../backend/lib/validation.js";
import {
  canManageSubject,
  resourceScope,
  isStaff,
} from "../backend/lib/permissions.js";
import { readBody, readJson } from "../backend/lib/request-body.js";
import { validateFile, readStoredFile } from "../backend/lib/storage.js";
import {
  approvedNavigation,
  navigationInAnswer,
} from "../backend/lib/navigation.js";

test("return paths stay inside the authenticated dashboard", () => {
  for (const value of [
    "//evil.example",
    "https://evil.example",
    "/dashboard-evil",
    "/dashboard\\evil",
    "/login",
    null,
  ])
    assert.equal(safeNext(value), "/dashboard");
  assert.equal(
    safeNext("/dashboard/library?q=algebra"),
    "/dashboard/library?q=algebra",
  );
});
test("learning links reject executable protocols and embedded credentials", () => {
  for (const value of [
    "javascript:alert(1)",
    "data:text/html,test",
    "file:///etc/passwd",
    "https://user:password@example.com",
    "not a URL",
    "",
  ])
    assert.equal(safeUrl.safeParse(value).success, false);
  assert.equal(
    safeUrl.parse("https://example.com/lesson"),
    "https://example.com/lesson",
  );
});
test("written resources can be published without an optional external link", () => {
  const resource = resourceInput.parse({
    title: "A written resource",
    description: "Useful original learning notes.",
    subjectId: "subject-a",
    educationLevel: "Secondary",
    curriculum: "CBC",
    type: "notes",
    status: "published",
    content: "## Notes\nWritten learning material.",
    externalUrl: "",
  });
  assert.equal(resource.externalUrl, null);
  assert.equal(resource.status, "published");
});
test("password validation respects bcrypt’s 72-byte limit", () => {
  assert.equal(passwordInput.safeParse("short").success, false);
  assert.equal(passwordInput.safeParse("é".repeat(40)).success, false);
  assert.equal(passwordInput.safeParse("a".repeat(72)).success, true);
});
test("nested objects cannot become database query operators", () => {
  assert.equal(
    credentialsInput.safeParse({
      email: { contains: "" },
      password: "testpassword",
    }).success,
    false,
  );
  assert.equal(
    resourceInput.safeParse({ title: { contains: "" } }).success,
    false,
  );
});
test("students only see published resources and cannot manage subjects", () => {
  const student = { role: "student", managedSubjectIds: [] };
  assert.deepEqual(resourceScope(student), { status: "published" });
  assert.equal(canManageSubject(student, "subject-a"), false);
  assert.equal(isStaff(student), false);
});
test("assistant navigation is constrained by role and known destinations", () => {
  const student = { role: "student", managedSubjectIds: [] };
  assert.equal(
    approvedNavigation(student, "/dashboard/support").href,
    "/dashboard/support",
  );
  assert.equal(
    approvedNavigation({ role: "admin" }, "/dashboard/support"),
    null,
  );
  assert.equal(approvedNavigation(student, "/dashboard/admin/users"), null);
  assert.equal(
    approvedNavigation(student, "https://evil.example/dashboard"),
    null,
  );
  assert.equal(
    approvedNavigation(student, "/dashboard/library/../../admin/users"),
    null,
  );
  assert.equal(
    approvedNavigation(
      student,
      "/dashboard/library?q=biology&redirect=https://evil.example",
    ).href,
    "/dashboard/library?q=biology",
  );
  assert.equal(
    approvedNavigation({ role: "super_admin" }, "/dashboard/admin/users").id,
    "users",
  );
});
test("staff subject assignments limit both reads and writes", () => {
  const scoped = { role: "admin", managedSubjectIds: ["subject-a"] };
  assert.deepEqual(resourceScope(scoped), { subjectId: { in: ["subject-a"] } });
  assert.equal(canManageSubject(scoped, "subject-a"), true);
  assert.equal(canManageSubject(scoped, "subject-b"), false);
  assert.deepEqual(
    resourceScope({ role: "super_admin", managedSubjectIds: [] }),
    {},
  );
  assert.equal(canManageSubject({ role: "super_admin" }, "subject-b"), true);
});
test("assistant text links become deduplicated, role-checked navigation cards", () => {
  const actions = navigationInAnswer(
    { role: "student" },
    "[Library](/dashboard/library) [Again](/dashboard/library) [Support](/dashboard/support) [Accounts](/dashboard/admin/users) [External](https://evil.example/dashboard) [Search](/dashboard/library?q=physics&redirect=evil)",
  );
  assert.deepEqual(
    actions.map((action) => action.href),
    [
      "/dashboard/library",
      "/dashboard/support",
      "/dashboard/library?q=physics",
    ],
  );
});
test("body limits apply to chunked requests without Content-Length", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(9));
      controller.enqueue(new Uint8Array(9));
    },
    cancel() {
      cancelled = true;
    },
  });
  const request = new Request("https://example.test/api", {
    method: "POST",
    body,
    duplex: "half",
  });
  await assert.rejects(readBody(request, 10), (error) => error.status === 413);
  assert.equal(cancelled, true);
});
test("JSON validation distinguishes malformed bodies from oversize bodies", async () => {
  await assert.rejects(
    readJson(
      new Request("https://example.test", { method: "POST", body: "{" }),
    ),
    (error) => error.status === 400,
  );
  await assert.rejects(
    readJson(
      new Request("https://example.test", { method: "POST", body: "123456" }),
      5,
    ),
    (error) => error.status === 413,
  );
  assert.deepEqual(
    await readJson(
      new Request("https://example.test", {
        method: "POST",
        body: '{"ok":true}',
      }),
    ),
    { ok: true },
  );
});
test("uploads validate bytes, extensions, and private storage paths", async () => {
  assert.equal(
    validateFile("lesson.pdf", Buffer.from("%PDF-1.4\n")).mimeType,
    "application/pdf",
  );
  for (const [name, content] of [
    ["fake.pdf", "<html>"],
    ["bad.svg", "<svg>"],
    ["bad.html", "<script>"],
    ["bad.txt", "hello\0world"],
  ])
    assert.throws(
      () => validateFile(name, Buffer.from(content)),
      (error) => error.status === 400,
    );
  await assert.rejects(
    readStoredFile("../.env.local"),
    (error) => error.status === 400,
  );
});
