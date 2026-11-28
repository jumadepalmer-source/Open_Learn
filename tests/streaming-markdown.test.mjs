import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import { streamingMarkdown } from "../src/lib/streaming-markdown.mjs";
const html = (prefix) =>
  renderToStaticMarkup(
    createElement(Markdown, null, streamingMarkdown(prefix)),
  );

test("partial bold list headings stay bold without flashing stars or empty bullets", () => {
  const text = "### Engineering\n* **Differential Equations**\n  * ";
  for (let end = 1; end <= text.length; end++) {
    const output = html(text.slice(0, end));
    assert.ok(!output.includes("**"), output);
    assert.ok(!/<li>\s*<\/li>/.test(output), output);
  }
  assert.ok(
    html("* **Differential Equat").includes(
      "<strong>Differential Equat</strong>",
    ),
  );
  assert.equal(streamingMarkdown("**Hello*"), "**Hello**");
  assert.equal(streamingMarkdown("**Hello**"), "**Hello**");
});

test("code, escaped text and document destinations keep their own literal syntax", () => {
  assert.equal(
    streamingMarkdown("Read `array[0] * value"),
    "Read `array[0] * value`",
  );
  assert.equal(streamingMarkdown("\\*literal\\*"), "\\*literal\\*");
  assert.equal(
    streamingMarkdown("[Notes](/dashboard/library/a_file)"),
    "[Notes](/dashboard/library/a_file)",
  );
  assert.equal(
    streamingMarkdown("```python\na_b = 2 * 3\n"),
    "```python\na_b = 2 * 3\n",
  );
});

test("unfinished equations wait for their closing delimiter rather than displaying broken TeX", () => {
  assert.equal(streamingMarkdown("Force is $F = m"), "Force is ");
  assert.equal(streamingMarkdown("Force is $F = ma$."), "Force is $F = ma$.");
  assert.equal(streamingMarkdown("\n$$\\frac{F}{"), "\n");
  assert.equal(streamingMarkdown("\n$$\\frac{F}{m}$$"), "\n$$\\frac{F}{m}$$");
});
