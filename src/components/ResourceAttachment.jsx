"use client";
import { useEffect, useState } from "react";
import { Download, FileText } from "lucide-react";
import { LoadError, formatBytes, useToast } from "./ui";
import LoadingSpinner from "./LoadingSpinner";
import RichText from "./RichText";
import FileTypeIcon from "./FileTypeIcon";

export default function ResourceAttachment({
  resource,
  canDownload = resource.allowDownload,
}) {
  const [preview, setPreview] = useState(!resource.content);
  const [version, setVersion] = useState(0);
  const toast = useToast();
  const [state, setState] = useState({
    loading: true,
    error: null,
    url: null,
    text: null,
  });
  const word = resource.mimeType.includes("officedocument");
  const video = resource.mimeType.startsWith("video/");
  useEffect(() => {
    if (!preview || word || video) return;
    const abort = new AbortController();
    let objectUrl;
    setState({ loading: true, error: null, url: null, text: null });
    fetch(`/api/resources/${resource.id}/file`, {
      signal: abort.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) {
          let message =
            "The attachment could not be opened. Please try again or report the issue.";
          try {
            message = (await response.json()).error || message;
          } catch {}
          throw new Error(message);
        }
        const blob = await response.blob();
        if (abort.signal.aborted) return;
        if (/^text\/|subrip/.test(resource.mimeType))
          setState({
            loading: false,
            error: null,
            url: null,
            text: (await blob.text()).slice(0, 200000),
          });
        else {
          objectUrl = URL.createObjectURL(blob);
          setState({ loading: false, error: null, url: objectUrl, text: null });
        }
      })
      .catch((error) => {
        if (!abort.signal.aborted) {
          toast.error(error.message);
          setState({
            loading: false,
            error: error.message,
            url: null,
            text: null,
          });
        }
      });
    return () => {
      abort.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [resource.id, resource.mimeType, preview, version, word, video, toast]);
  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-edge p-4">
        <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <FileTypeIcon file={resource} size={30} />
          <span className="break-all">{resource.fileName}</span>
        </span>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted">
            {formatBytes(resource.fileSize)}
          </span>
          {resource.content && (
            <button
              className="text-sm font-semibold text-brand"
              onClick={() => setPreview(!preview)}
              aria-expanded={preview}
            >
              {preview ? "Hide preview" : "Preview attachment"}
            </button>
          )}
        </div>
      </div>
      {preview &&
        (video ? (
          <div className="resource-video-preview">
            <video
              key={resource.id}
              controls
              playsInline
              preload="metadata"
              src={`/api/resources/${resource.id}/file`}
              aria-label={`Video: ${resource.title}`}
              onError={() =>
                toast.error(
                  "The video could not be played. Try downloading it or report this resource.",
                )
              }
            >
              Your browser does not support this video. Use the download button
              to open it.
            </video>
            <p>
              Watch here, or save the resource to come back later.{" "}
              {resource.fileName?.split(".").at(-1).toUpperCase()} video
            </p>
          </div>
        ) : word ? (
          resource.documentText ? (
            <div className="p-5 sm:p-7">
              <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-8">
                {resource.documentText}
              </pre>
            </div>
          ) : (
            <div className="p-7 text-center">
              <FileTypeIcon
                file={resource}
                size={48}
                className="mx-auto mb-4"
              />
              <p className="text-sm leading-7 text-muted">
                A text preview is not available yet. Open the attached file in
                your document reader to use the material.
              </p>
              {canDownload && (
                <a
                  href={`/api/resources/${resource.id}/file?download=true`}
                  className="btn btn-secondary mt-5"
                >
                  <Download size={16} />
                  Open {resource.fileName?.split(".").at(-1).toUpperCase()}{" "}
                  document
                </a>
              )}
            </div>
          )
        ) : state.loading ? (
          <div
            className="flex min-h-44 items-center justify-center gap-2 p-7 text-sm text-muted"
            role="status"
          >
            <LoadingSpinner size={18} />
            Opening your attachment…
          </div>
        ) : state.error ? (
          <LoadError
            title="The attachment couldn’t open."
            onRetry={() => setVersion((value) => value + 1)}
          />
        ) : resource.mimeType === "application/pdf" ? (
          <iframe
            src={state.url}
            title={`Document viewer: ${resource.title}`}
            className="document-viewer"
          />
        ) : resource.mimeType.startsWith("image/") ? (
          <img
            src={state.url}
            alt={resource.title}
            className="mx-auto max-h-[700px] w-auto max-w-full object-contain p-4"
          />
        ) : (
          <div className="p-5 sm:p-7">
            {resource.fileName.toLowerCase().endsWith(".md") ? (
              <RichText text={state.text} />
            ) : (
              <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-7">
                {state.text}
              </pre>
            )}
            {state.text?.length === 200000 && (
              <p className="mt-5 text-sm text-muted">
                This is a preview of the first 200,000 characters. Download the
                file to read the complete material.
              </p>
            )}
          </div>
        ))}
    </section>
  );
}
