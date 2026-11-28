// Complete presentation-only inline delimiters while a Markdown prefix is
// arriving. The original provider text is kept separately for copy/history.
export function streamingMarkdown(prefix) {
  const emphasis = [];
  let fence = null,
    code = null,
    math = null;
  let result = "";
  for (let index = 0; index < prefix.length;) {
    const rest = prefix.slice(index);
    const lineStart = index === 0 || prefix[index - 1] === "\n";
    const fenceRun = lineStart && rest.match(/^ {0,3}(`{3,}|~{3,})/);
    if (fenceRun) {
      const marker = fenceRun[1];
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length)
        fence = null;
      result += fenceRun[0];
      index += fenceRun[0].length;
      continue;
    }
    if (fence) {
      result += prefix[index++];
      continue;
    }
    if (prefix[index] === "\\") {
      result += prefix.slice(index, index + 2);
      index += 2;
      continue;
    }
    // The destination of a complete link is syntax, not emphasis or math.
    if (!code && !math && rest.startsWith("](")) {
      const destination = rest.match(/^\]\([^\s)]+\)/);
      if (destination) {
        result += destination[0];
        index += destination[0].length;
        continue;
      }
    }
    const ticks = rest.match(/^`+/)?.[0];
    if (ticks && !math) {
      if (!code) code = ticks;
      else if (code === ticks) code = null;
      result += ticks;
      index += ticks.length;
      continue;
    }
    if (code) {
      result += prefix[index++];
      continue;
    }
    const dollars = rest.match(/^\${1,2}/)?.[0];
    if (dollars) {
      if (!math) math = { marker: dollars, start: result.length };
      else if (math.marker === dollars) math = null;
      result += dollars;
      index += dollars.length;
      continue;
    }
    if (math) {
      result += prefix[index++];
      continue;
    }
    const stars = rest.match(/^(\*{1,3}|_{1,3})/)?.[0];
    if (stars) {
      const before = prefix[index - 1] || "",
        after = prefix[index + stars.length] || "";
      const bullet =
        stars === "*" &&
        /^[ \t]*$/.test(
          prefix.slice(prefix.lastIndexOf("\n", index - 1) + 1, index),
        ) &&
        /\s/.test(after);
      const wordUnderscore =
        stars[0] === "_" &&
        /[\p{L}\p{N}]/u.test(before) &&
        /[\p{L}\p{N}]/u.test(after);
      const open = emphasis.at(-1);
      if (!bullet && !wordUnderscore) {
        if (open === stars && before && !/\s/.test(before)) emphasis.pop();
        else if (!after && open?.startsWith(stars))
          break; // half of a closing **
        else if (after && !/\s/.test(after)) emphasis.push(stars);
        else if (!after) break; // opening delimiter has no visible text yet
      }
      result += stars;
      index += stars.length;
      continue;
    }
    result += prefix[index++];
  }
  if (math) result = result.slice(0, math.start);
  else if (code) result += code;
  if (!fence && emphasis.length) {
    const trailing = result.match(/\s*$/)[0];
    result =
      result.slice(0, result.length - trailing.length) +
      emphasis.reverse().join("") +
      trailing;
  }
  return result.replace(/(^|\n)[ \t]*(?:[-+*]|\d+[.)]|#{1,6})[ \t]*$/, "$1");
}
