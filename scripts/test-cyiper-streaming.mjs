import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { SignJWT } from "jose";
import { loadEnvironment } from "../backend/lib/environment.mjs";
import { createDatabaseClient } from "../backend/lib/database-client.js";
import { UNIVERSITY_RESOURCES } from "../shared/university-catalog.mjs";

loadEnvironment({ local: true });
assert.ok(
  ["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  ),
);
const base = process.env.TEST_STREAM_URL || "http://127.0.0.1:3214";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const live = process.argv.includes("--live");
const db = createDatabaseClient();
const checks = [],
  errors = [];
let browser, user;

// Sample inside the browser's animation frames: taking Playwright screenshots
// between every sample would hide exactly the short-lived reflows under test.
function observeAnswer() {
  const original = window.fetch;
  window.__wireEvents = [];
  window.fetch = async (...args) => {
    const response = await original(...args);
    if (String(args[0]).includes("/api/chat") && response.body) {
      const copy = response.clone();
      (async () => {
        const reader = copy.body.getReader(),
          decoder = new TextDecoder();
        let buffer = "";
        try {
          while (true) {
            const { value, done } = await reader.read();
            buffer += done
              ? decoder.decode()
              : decoder.decode(value, { stream: true });
            let end;
            while ((end = buffer.indexOf("\n")) >= 0) {
              const line = buffer.slice(0, end);
              buffer = buffer.slice(end + 1);
              if (line.trim()) {
                const event = JSON.parse(line);
                window.__wireEvents.push({ ...event, at: performance.now() });
              }
            }
            if (done) break;
          }
        } finally {
          reader.releaseLock();
        }
      })();
    }
    return response;
  };
  window.__answerFrames = [];
  window.__anchorReplacements = 0;
  window.__iconReplacements = 0;
  const anchors = new Map(),
    icons = new Map();
  let previous = "";
  function sample() {
    const answer = document.querySelector("article[aria-busy]");
    if (answer) {
      const body = answer.querySelector(".cyiper-answer-body");
      const links = Array.from(body?.querySelectorAll("a") || []).map(
        (link) => {
          const href = link.getAttribute("href");
          if (anchors.has(href) && anchors.get(href) !== link)
            window.__anchorReplacements++;
          anchors.set(href, link);
          const icon = link.querySelector(".file-type-icon");
          if (icon) {
            if (icons.has(href) && icons.get(href) !== icon)
              window.__iconReplacements++;
            icons.set(href, icon);
          }
          return {
            href,
            label:
              link.querySelector(":scope > span:not(.file-type-icon)")
                ?.textContent || link.textContent,
            branded: Boolean(icon),
            image: icon?.querySelector("img")?.getAttribute("src"),
          };
        },
      );
      const frame = {
        text: body?.textContent || "",
        links,
        pending: answer.getAttribute("aria-busy") === "true",
        footers: answer.querySelectorAll(".cyiper-sources").length,
        emptyItems: Array.from(body?.querySelectorAll("li") || []).filter(
          (item) => !item.textContent.trim(),
        ).length,
      };
      const encoded = JSON.stringify(frame);
      if (encoded !== previous) {
        window.__answerFrames.push({ ...frame, at: performance.now() });
        previous = encoded;
      }
    }
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
}

function providerFixture({ sources, answer }) {
  const original = window.fetch;
  window.fetch = async (...args) => {
    if (!String(args[0]).includes("/api/chat")) return original(...args);
    const encoder = new TextEncoder();
    return new Response(
      new ReadableStream({
        start(controller) {
          const send = (event) =>
            controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
          send({
            type: "meta",
            conversationId: "streaming-regression-fixture",
          });
          send({ type: "resource_catalog", resources: sources });
          send({
            type: "activity",
            stage: "retrieval",
            label: "Learning resources found",
            state: "complete",
            durationMs: 12,
          });
          send({ type: "delta", text: answer });
          // A later citation must update context without remounting earlier icons.
          setTimeout(
            () => send({ type: "sources", sources: sources.slice(0, 1) }),
            900,
          );
          setTimeout(() => {
            send({ type: "sources", sources });
            send({
              type: "metrics",
              metrics: { totalMs: 1300, outputTokens: 180 },
            });
            send({ type: "done", messageId: "display-regression" });
            controller.close();
          }, 1300);
        },
      }),
      { headers: { "Content-Type": "application/x-ndjson" } },
    );
  };
}

try {
  await mkdir("test-results", { recursive: true });
  user = await db.user.create({
    data: {
      name: "Learner Verification",
      email: `streaming-${randomUUID()}@example.test`,
      role: "student",
    },
  });
  const token = await new SignJWT({ version: user.sessionVersion })
    .setSubject(user.id)
    .setJti(randomUUID())
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn")
    .setAudience("openlearn-web")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const sources = [
    UNIVERSITY_RESOURCES[0],
    UNIVERSITY_RESOURCES[3],
    UNIVERSITY_RESOURCES[5],
  ].map((item) => ({
    id: item.id,
    title: item.title,
    href: `/dashboard/library/${item.id}`,
    fileName: item.fileName,
    mimeType: item.mimeType,
  }));
  const answer =
    "Hello, Learner. Here are three documents you can explore at your own pace.\n\n" +
    sources
      .map(
        (source, index) =>
          `- [${source.title}](${source.href}${index === 0 ? "#source-first" : ""})`,
      )
      .join("\n") +
    "\n\n" +
    "Open a document to read the examples and keep useful materials for later. ".repeat(
      6,
    );
  for (const width of [1440, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    context.setDefaultTimeout(30000);
    await context.addCookies([
      { name: "openlearn_session", value: token, url: base, httpOnly: true },
    ]);
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    if (!live) await page.addInitScript(providerFixture, { sources, answer });
    await page.addInitScript(observeAnswer);
    await page.goto(`${base}/dashboard?assistant=open`, {
      waitUntil: "networkidle",
    });
    const prompt = live
      ? "Hello. Find mathematics, statistics and engineering resources for bachelor and master study. List the available documents as compact clickable links grouped by subject."
      : "Find three university documents for me.";
    await page.getByLabel("Message Cyiper").fill(prompt);
    await page
      .getByRole("button", { name: "Send message", exact: true })
      .click();
    await page.locator(".cyiper-answer-body").waitFor({ timeout: 90000 });
    await page.locator(".cyiper-activity summary").click();
    await page
      .getByRole("button", { name: "Copy answer", exact: true })
      .waitFor({ timeout: 90000 });
    await page.waitForTimeout(100);
    const result = await page.evaluate(() => ({
      frames: window.__answerFrames,
      events: window.__wireEvents,
      anchorReplacements: window.__anchorReplacements,
      iconReplacements: window.__iconReplacements,
      activityOpen: document.querySelector(".cyiper-activity").open,
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
      html: document.querySelector(".cyiper-answer-body").innerHTML,
    }));
    const last = result.frames.at(-1);
    const wireText = result.events
      .filter((event) => event.type === "delta")
      .map((event) => event.text)
      .join("");
    await writeFile(
      `test-results/cyiper-streaming-${live ? "live" : "fixture"}-${width}-diagnostics.json`,
      JSON.stringify(result, null, 2),
    );
    assert.ok(last && !last.pending);
    assert.ok(new Set(result.frames.map((frame) => frame.text)).size > 18);
    assert.ok(last.links.length >= 3);
    assert.ok(
      last.links
        .filter((link) => /\/dashboard\/library\/[^/#?]+/.test(link.href))
        .every(
          (link) => link.branded && link.image?.startsWith("/file-icons/"),
        ),
    );
    assert.equal(
      result.anchorReplacements,
      0,
      "existing document links must retain their DOM identity",
    );
    assert.equal(
      result.iconReplacements,
      0,
      "existing file icons must not remount as citations arrive",
    );
    assert.ok(
      result.activityOpen,
      "a user-opened execution trace must not collapse when the response finishes",
    );
    assert.equal(result.horizontalOverflow, false);
    assert.ok(
      result.frames.every(
        (frame) =>
          !frame.text.includes("](/dashboard") && frame.emptyItems === 0,
      ),
    );
    assert.ok(
      result.frames
        .filter((frame) => frame.pending)
        .every((frame) => frame.footers === 0),
    );
    assert.ok(
      result.events.findIndex((event) => event.type === "resource_catalog") <
        result.events.findIndex((event) => event.type === "delta"),
    );
    const firstHref = last.links[0].href;
    const firstLabels = result.frames.flatMap((frame) =>
      frame.links
        .filter((link) => link.href === firstHref)
        .map((link) => link.label),
    );
    assert.ok(
      new Set(firstLabels).size > 3,
      "the first document title must reveal over several frames",
    );
    assert.ok(firstLabels[0].length < firstLabels.at(-1).length / 2);
    await page
      .getByRole("button", { name: "Copy answer", exact: true })
      .click();
    assert.equal(
      (await page.evaluate(() => navigator.clipboard.readText())).replace(
        /\r\n/g,
        "\n",
      ),
      wireText,
      "copy must preserve the complete original Markdown",
    );
    if (!live) assert.equal(wireText, answer);
    await page.screenshot({
      path: `test-results/cyiper-streaming-${live ? "live" : "fixture"}-${width}.png`,
      animations: "disabled",
    });
    checks.push({
      width,
      mode: live ? "real Gemini" : "delayed citation fixture",
      distinctFrames: result.frames.length,
      links: last.links.length,
      ...result,
    });
    console.log(
      `PASS ${width}px ${live ? "real Gemini" : "delayed citation"}: ${result.frames.length} display frames, ${last.links.length} branded links, no replaced anchors or icons`,
    );
    await context.close();
  }
  assert.deepEqual(errors, []);
  await writeFile(
    `test-results/cyiper-streaming-${live ? "live" : "fixture"}-verification.json`,
    JSON.stringify(
      {
        checks,
        browserErrors: errors,
        realGemini: live,
        externalEmailsSent: false,
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  if (user) await db.user.delete({ where: { id: user.id } });
  await db.$disconnect();
}
