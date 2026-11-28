import test from "node:test";
import assert from "node:assert/strict";
import { createTextStream } from "../src/lib/streamed-text.js";
function fixture(extra = {}) {
  let id = 0,
    time = 0;
  const frames = new Map(),
    values = [];
  const stream = createTextStream({
    onText: (value) => values.push(value),
    requestFrame: (callback) => {
      frames.set(++id, callback);
      return id;
    },
    cancelFrame: (key) => frames.delete(key),
    ...extra,
  });
  const step = () => {
    time += 34;
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((callback) => callback(time));
  };
  const drain = () => {
    let count = 0;
    while (frames.size && count++ < 300) step();
    assert.ok(count < 300, "display should settle promptly");
  };
  return { stream, values, step, drain, frames };
}
test("provider bursts reveal steadily, preserve Markdown and Unicode, and finish without losing content", async () => {
  const f = fixture();
  const text =
    "## Your next step\n\n" +
    "Learn café, 数学 and 👩🏽‍💻 together. ".repeat(24) +
    "\n[Read the notes](/dashboard/library/test)";
  f.stream.append(text.slice(0, 91));
  f.stream.append(text.slice(91));
  assert.equal(f.values.length, 0);
  f.step();
  assert.ok(f.values[0].length > 0 && f.values[0].length < text.length);
  const finished = f.stream.finish();
  f.drain();
  await finished;
  assert.equal(f.values.at(-1), text);
  const prose = text.slice(0, text.indexOf("["));
  for (const value of f.values)
    assert.ok(prose.startsWith(value) || value.startsWith(prose));
  assert.ok(
    f.values.length < 200,
    "readable reveal must still settle within a bounded interval",
  );
});

test("long provider bursts advance in small frames and document link syntax is never exposed partially", async () => {
  const f = fixture();
  f.stream.append("Hello, Emmanuel. Here are your resources. ".repeat(14));
  f.step();
  assert.ok(
    f.values[0].length <= 16,
    "the first provider burst must not dump a paragraph",
  );
  f.stream.append(
    "\n[Linear algebra notes](/dashboard/library/uni-bsc-linear-algebra)",
  );
  const done = f.stream.finish();
  f.drain();
  await done;
  for (const value of f.values) {
    const bracket = value.lastIndexOf("[");
    if (bracket >= 0) assert.ok(value.slice(bracket).includes(")"));
  }
  assert.ok(f.values.length > 20);
});
test("document labels reveal progressively inside a complete link rather than appearing as a whole row", async () => {
  const f = fixture();
  const label = "Linear algebra: systems, projections and least squares";
  f.stream.append("- [" + label.slice(0, 12));
  f.drain();
  assert.ok(f.values.every((value) => !value.includes("[")));
  assert.ok(f.values.every((value) => !/^\s*-\s*$/.test(value)));
  f.stream.append(
    label.slice(12) + "](/dashboard/library/linear-algebra#source-first)",
  );
  const finished = f.stream.finish();
  f.drain();
  await finished;
  const labels = f.values
    .map((value) => /\[([^\]]*)\]\(([^)]+)\)/.exec(value))
    .filter(Boolean);
  assert.ok(labels.length > 3);
  assert.ok(labels[0][1].length < label.length / 2);
  assert.ok(
    labels.every(
      (match) => match[2] === "/dashboard/library/linear-algebra#source-first",
    ),
  );
  for (let index = 1; index < labels.length; index++)
    assert.ok(labels[index][1].startsWith(labels[index - 1][1]));
  assert.equal(
    f.values.at(-1),
    `- [${label}](/dashboard/library/linear-algebra#source-first)`,
  );
});
test("a delayed document destination cannot bank a large burst of ordinary prose", async () => {
  const f = fixture();
  f.stream.append("[Notes");
  f.drain();
  f.stream.append(
    "](/dashboard/library/notes) " +
      "Clear examples for university students. ".repeat(20),
  );
  const finished = f.stream.finish();
  f.drain();
  await finished;
  const plain = f.values.map((value) =>
    value.replace(/\[([^\]]*)\]\([^)]+\)/g, "$1"),
  );
  for (let index = 1; index < plain.length; index++)
    assert.ok(plain[index].length - plain[index - 1].length <= 24);
});
test("UTF-16 pairs split between provider deltas never display a lone high surrogate", async () => {
  const f = fixture();
  f.stream.append("Hello \uD83D");
  f.drain();
  assert.equal(f.values.at(-1), "Hello ");
  f.stream.append("\uDE03, keep going.");
  const finished = f.stream.finish();
  f.drain();
  await finished;
  assert.equal(f.values.at(-1), "Hello 😃, keep going.");
});
test("Stop flushes already received text and cancellation prevents stale frames", async () => {
  const f = fixture(),
    text = "Useful notes. ".repeat(40);
  f.stream.append(text);
  f.step();
  f.stream.flush();
  assert.equal(f.values.at(-1), text);
  assert.equal(f.frames.size, 0);
  f.stream.cancel();
  const count = f.values.length;
  f.stream.append("stale");
  f.step();
  await f.stream.finish();
  assert.equal(f.values.length, count);
});
test("reduced motion and hidden pages show received text immediately without animation timers", async () => {
  let immediate = true;
  const f = fixture({ immediate: () => immediate });
  f.stream.append("Clear and immediate.");
  assert.deepEqual(f.values, ["Clear and immediate."]);
  assert.equal(f.frames.size, 0);
  immediate = false;
  f.stream.append(" More useful detail. ".repeat(10));
  assert.ok(f.frames.size);
  immediate = true;
  f.stream.flush();
  await f.stream.finish();
  assert.equal(f.frames.size, 0);
  assert.ok(f.values.at(-1).endsWith("More useful detail. "));
});
