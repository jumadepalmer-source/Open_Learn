export function resourceLinkKey(href, origin = "https://openlearn.invalid") {
  if (typeof href !== "string" || href.includes("\\")) return null;
  try {
    const url = new URL(href, origin);
    return url.origin === origin &&
      !url.username &&
      !url.password &&
      /^\/dashboard\/library\/[^/]+$/.test(url.pathname)
      ? url.pathname
      : null;
  } catch {
    return null;
  }
}
export function sourceForLink(href, sources, origin) {
  const key = resourceLinkKey(href, origin);
  return key
    ? sources.find((source) => resourceLinkKey(source.href, origin) === key) ||
        null
    : null;
}
function linkedKeys(text, origin) {
  return new Set(
    [
      ...String(text || "").matchAll(
        /\[[^\]]*\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)/g,
      ),
    ]
      .map((match) => resourceLinkKey(match[1], origin))
      .filter(Boolean),
  );
}
function distinctSources(sources, include, origin) {
  const seen = new Set();
  return sources.filter((source) => {
    const key = resourceLinkKey(source.href, origin);
    if (!key || !include(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
export function unlinkedSources(text, sources = [], origin) {
  const linked = linkedKeys(text, origin);
  return distinctSources(sources, (key) => !linked.has(key), origin);
}
export function linkedSources(text, sources = [], origin) {
  const linked = linkedKeys(text, origin);
  return distinctSources(sources, (key) => linked.has(key), origin);
}
