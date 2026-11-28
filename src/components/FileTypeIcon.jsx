"use client";
import { useEffect, useRef, useState } from "react";
import { BookOpen, ExternalLink } from "lucide-react";
import { fileTypeInfo } from "@shared/file-types.mjs";
export default function FileTypeIcon({ file, size = 28, className = "" }) {
  const info = fileTypeInfo(file);
  const source = info.icon ? `/file-icons/${info.icon}.svg` : null;
  const picture = useRef(null);
  const [loaded, setLoaded] = useState(null),
    [failed, setFailed] = useState(null);
  useEffect(() => {
    if (source && picture.current?.complete && picture.current.naturalWidth > 0)
      setLoaded(source);
  }, [source]);
  return info.icon ? (
    <span
      className={`file-type-icon file-icon-host ${className}`}
      style={{ width: size, height: size }}
      title={`${info.extension} · ${info.label}`}
      aria-hidden="true"
    >
      {loaded !== source && failed !== source && (
        <span className="skeleton file-icon-skeleton" />
      )}
      {failed === source ? (
        <span className="file-icon-format-fallback">{info.extension}</span>
      ) : (
        <img
          ref={picture}
          src={source}
          width={size}
          height={size}
          alt=""
          aria-hidden="true"
          className={`file-icon-image ${loaded === source ? "file-icon-ready" : ""}`}
          title={`${info.extension} · ${info.label}`}
          draggable={false}
          onLoad={() => setLoaded(source)}
          onError={() => setFailed(source)}
        />
      )}
    </span>
  ) : file?.externalUrl ? (
    <ExternalLink
      size={size}
      className={`file-type-icon file-type-link ${className}`}
      aria-hidden="true"
    />
  ) : (
    <BookOpen
      size={size}
      className={`file-type-icon file-type-reading ${className}`}
      aria-hidden="true"
    />
  );
}
export function FileIdentity({
  file,
  size = 24,
  compact = false,
  className = "",
}) {
  const info = fileTypeInfo(file);
  return (
    <span
      className={`file-identity ${compact ? "file-identity-compact" : ""} ${className}`}
    >
      <FileTypeIcon file={file} size={size} />
      <span>
        <strong title={info.fileName || info.label}>
          {info.fileName || info.label}
        </strong>
        <small>
          {info.extension && (
            <span className="file-extension-badge">{info.extension}</span>
          )}
          {info.label}
        </small>
      </span>
    </span>
  );
}
