// Batch provider bursts into short readable frames without changing the answer
// or treating display speed as model throughput. The caller owns cancellation.
import { streamingMarkdown } from "./streaming-markdown.mjs";
export function createTextStream({
  onText,
  requestFrame = (callback) => requestAnimationFrame(callback),
  cancelFrame = (id) => cancelAnimationFrame(id),
  immediate = () => false,
}) {
  let content = "",
    shown = 0,
    rendered = "",
    emittedRaw = "",
    activeLink = null,
    frame = null,
    lastFrame = null,
    credit = 0;
  let ended = false,
    disposed = false,
    resolveDrain;
  const drained = new Promise((resolve) => {
    resolveDrain = resolve;
  });
  const segmenter =
    typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
      : null;
  const settle = () => {
    if (ended && shown === content.length) resolveDrain();
  };
  const emit = (end, suffix = "") => {
    if (disposed) return;
    shown = end;
    const raw = content.slice(0, shown);
    const next =
      (!ended || shown < content.length ? streamingMarkdown(raw) : raw) +
      suffix;
    if (next === rendered && raw === emittedRaw) return;
    rendered = next;
    emittedRaw = raw;
    onText(next, raw);
  };
  const nextBoundary = (budget) => {
    const remaining = content.slice(shown);
    let size = 0,
      count = 0,
      waiting = false;
    const segments = segmenter
      ? segmenter.segment(remaining)
      : (() => {
          let index = 0;
          return Array.from(remaining, (segment) => {
            const item = { segment, index };
            index += segment.length;
            return item;
          });
        })();
    for (const { segment, index } of segments) {
      if (index < size) continue;
      if (size >= remaining.length) break;
      const position = shown + size;
      if (activeLink && position === activeLink.labelEnd) {
        size = activeLink.end - shown;
        activeLink = null;
        continue;
      }
      // Keep the destination complete, but reveal its label at the same pace
      // as ordinary text. Waiting for the entire label made each document row
      // pop into the answer at once.
      if (!activeLink && remaining[size] === "[") {
        const rest = remaining.slice(size);
        const link = rest.match(/^\[([^\]\n]+)\]\(([^\s)]+)\)/);
        if (link) {
          if (count >= budget) break;
          activeLink = {
            labelEnd: position + 1 + link[1].length,
            end: position + link[0].length,
          };
          size++;
          continue;
        }
        if (
          !ended &&
          !rest.includes("\n") &&
          !rest.includes(")") &&
          rest.length < 2400
        ) {
          waiting = true;
          break;
        }
      }
      if (count >= budget) break;
      size += segment.length;
      count++;
    }
    // A UTF-16 surrogate may straddle two network deltas.
    if (
      !ended &&
      size === remaining.length &&
      /[\uD800-\uDBFF]$/.test(remaining)
    )
      size--;
    if (activeLink && shown + size === activeLink.labelEnd) {
      size = activeLink.end - shown;
      activeLink = null;
    }
    return {
      end: shown + size,
      suffix: activeLink
        ? content.slice(activeLink.labelEnd, activeLink.end)
        : "",
      cost: count,
      waiting,
    };
  };
  const schedule = () => {
    if (frame === null && !disposed && shown < content.length)
      frame = requestFrame(tick);
    else settle();
  };
  const tick = (time) => {
    frame = null;
    if (disposed) return;
    if (immediate()) {
      activeLink = null;
      emit(content.length);
    } else if (lastFrame === null || time - lastFrame >= 24) {
      const elapsed = lastFrame === null ? 24 : Math.min(64, time - lastFrame);
      const remaining = content.length - shown;
      const speed = Math.min(480, 240 + Math.max(0, remaining - 800) / 8);
      credit = Math.min(24, credit + (speed * elapsed) / 1000);
      const boundary = nextBoundary(Math.floor(credit));
      emit(boundary.end, boundary.suffix);
      credit = Math.max(0, credit - boundary.cost);
      lastFrame = time;
      if (boundary.waiting) {
        credit = 0;
        return;
      }
      // Wait for the next delta rather than spin on a partial surrogate.
      if (
        boundary.end === content.length - 1 &&
        /[\uD800-\uDBFF]$/.test(content) &&
        !ended
      )
        return;
    }
    schedule();
  };
  return {
    append(text) {
      if (disposed || ended || typeof text !== "string" || !text) return;
      content += text;
      if (immediate()) this.flush();
      else schedule();
    },
    finish() {
      ended = true;
      if (immediate()) this.flush();
      else schedule();
      settle();
      return drained;
    },
    flush() {
      if (frame !== null) cancelFrame(frame);
      frame = null;
      activeLink = null;
      emit(content.length);
      settle();
    },
    cancel() {
      disposed = true;
      if (frame !== null) cancelFrame(frame);
      frame = null;
      resolveDrain();
    },
  };
}
