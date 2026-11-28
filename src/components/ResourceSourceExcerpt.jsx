"use client";
import { useEffect, useState } from "react";
import { useApi } from "@/lib/client";
import { LoadError } from "./ui";
export default function ResourceSourceExcerpt({ resourceId }) {
  const [source, setSource] = useState(null);
  useEffect(() => {
    const changed = () =>
      setSource(
        /^#source-([A-Za-z0-9-]{1,100})$/.exec(window.location.hash)?.[1] ||
          null,
      );
    changed();
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, [resourceId]);
  const { data, error, refresh } = useApi(
    source ? `/api/resources/${resourceId}/excerpts/${source}` : null,
  );
  useEffect(() => {
    if (data?.excerpt)
      document
        .getElementById(`source-${source}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [data, source]);
  if (!source) return null;
  return (
    <section className="panel source-excerpt" id={`source-${source}`}>
      <h2>{data?.excerpt.section || "Cited document excerpt"}</h2>
      {error ? (
        <LoadError onRetry={refresh} />
      ) : data?.excerpt ? (
        <>
          <p>{data.excerpt.content}</p>
          {data.excerpt.page && (
            <a
              href={`/api/resources/${resourceId}/file#page=${data.excerpt.page}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open page {data.excerpt.page} in the document
            </a>
          )}
        </>
      ) : (
        <p role="status">Opening the cited excerpt…</p>
      )}
    </section>
  );
}
