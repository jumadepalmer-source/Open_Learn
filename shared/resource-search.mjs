const STOP = new Set(
  "a an and are can could do does find for from how i in is it learning look material materials me my of on or please resource resources show the to what where with you your document documents doc docs get need want".split(
    " ",
  ),
);
const ALIASES = {
  math: "mathematics",
  maths: "mathematics",
  mathematical: "mathematics",
  pdfs: "pdf",
  powerpoint: "presentationml",
  ppt: "presentationml",
  pptx: "presentationml",
  excel: "spreadsheetml",
  xlsx: "spreadsheetml",
  word: "wordprocessingml",
  docx: "wordprocessingml",
  mp4: "mp4",
};
export function normalizeSearch(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\b(grade|form|class)(\d+)\b/g, "$1 $2");
}
export function resourceSearchPlan(value) {
  let text = normalizeSearch(value);
  let types = [];
  if (/\b(mock|practice) exams?\b|\bmock papers?\b/.test(text)) {
    types = ["mock_exam"];
    text = text.replace(/\b(mock|practice) (exams?|papers?)\b/g, "");
  } else if (/\b(predicted|prediction|predictions)\b/.test(text)) {
    types = ["predicted_exam"];
    text = text.replace(
      /\b(predicted|prediction|predictions|exams?|papers?)\b/g,
      "",
    );
  } else if (/\bexams?\b/.test(text)) {
    types = ["mock_exam", "predicted_exam"];
    text = text.replace(/\b(exams?|papers?)\b/g, "");
  } else if (/\bvideos?\b/.test(text)) {
    types = ["video"];
    text = text.replace(/\bvideos?\b/g, "");
  }
  const terms = [
    ...new Set(
      text
        .split(/\s+/)
        .filter((term) => term && !STOP.has(term))
        .map((term) => ALIASES[term] || term),
    ),
  ].slice(0, 12);
  return { terms, types };
}
export function relevanceScore(row, query) {
  const { terms } = resourceSearchPlan(query);
  const title = normalizeSearch(row.title),
    titleWords = title.split(/\s+/);
  let score = title === normalizeSearch(query) ? 30 : 0;
  const meta = normalizeSearch(
    [
      row.subject?.name,
      row.grade,
      row.educationLevel,
      row.curriculum,
      row.course,
      row.topic,
      row.subtopic,
      row.targetGroup,
      row.educationalCategory,
      row.fileName,
      row.mimeType,
    ]
      .filter(Boolean)
      .join(" "),
  );
  const body = normalizeSearch(row.description || "");
  for (const term of terms) {
    if (titleWords.includes(term)) score += 9;
    else if (titleWords.some((word) => word.startsWith(term))) score += 6;
    else if (title.includes(term)) score += 4;
    if (meta.split(/\s+/).includes(term)) score += 5;
    else if (meta.includes(term)) score += 3;
    if (body.includes(term)) score += 1;
  }
  return score;
}
export function searchExcerpt(row, query) {
  const { terms } = resourceSearchPlan(query);
  const text = [row.description, row.extractedText].filter(Boolean).join(" ");
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .filter(Boolean)
    .map((sentence) => ({
      sentence,
      score: terms.reduce(
        (sum, term) => sum + (normalizeSearch(sentence).includes(term) ? 1 : 0),
        0,
      ),
    }));
  sentences.sort((a, b) => b.score - a.score);
  const best = sentences[0]?.sentence || row.description || "";
  return best.length > 220 ? best.slice(0, 217) + "…" : best;
}
export function resourceSuggestions(catalog, query) {
  const q = String(query || "")
    .trim()
    .slice(0, 200);
  if (q.length < 2) return [];
  const { terms, types } = resourceSearchPlan(q);
  const rows = catalog
    .filter((row) => {
      if (types.length && !types.includes(row.type)) return false;
      const text = normalizeSearch(
        [
          row.title,
          row.description,
          row.subject?.name,
          row.grade,
          row.educationLevel,
          row.curriculum,
          row.course,
          row.topic,
          row.subtopic,
          row.targetGroup,
          row.educationalCategory,
          row.fileName,
          row.mimeType,
        ]
          .filter(Boolean)
          .join(" "),
      );
      return terms.every((term) => text.includes(term));
    })
    .sort((a, b) => relevanceScore(b, q) - relevanceScore(a, q));
  const suggestions = [],
    seen = new Set();
  for (const [field, kind, param] of [
    ["subject", "Subject", "subjectId"],
    ["course", "Course", "course"],
    ["topic", "Topic", "topic"],
  ])
    for (const row of rows) {
      const label = field === "subject" ? row.subject?.name : row[field];
      const value = field === "subject" ? row.subject?.id : label;
      if (
        !label ||
        !terms.some((term) => normalizeSearch(label).includes(term)) ||
        seen.has(`${kind}:${value}`)
      )
        continue;
      seen.add(`${kind}:${value}`);
      suggestions.push({
        id: `${kind}:${value}`,
        kind,
        label,
        href: `/dashboard/library?${new URLSearchParams({ [param]: value })}`,
      });
      if (suggestions.filter((item) => item.kind === kind).length >= 2) break;
    }
  suggestions.push(
    ...rows.slice(0, 6).map((row) => ({
      id: row.id,
      kind: "Resource",
      label: row.title,
      fileName: row.fileName,
      mimeType: row.mimeType,
      detail: [
        row.subject?.name,
        row.grade,
        row.fileName?.split(".").at(-1).toUpperCase(),
      ]
        .filter(Boolean)
        .join(" · "),
      excerpt: searchExcerpt(row, q),
      href: `/dashboard/library/${encodeURIComponent(row.id)}`,
    })),
  );
  return suggestions.slice(0, 10);
}
