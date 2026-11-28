"use client";
import Link from "next/link";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { Check, Copy } from "lucide-react";
import { createContext, useContext, useMemo, useState } from "react";
import FileTypeIcon from "./FileTypeIcon";
import { fileTypeInfo } from "@shared/file-types.mjs";
import { sourceForLink } from "@shared/assistant-links.mjs";
function CodeBlock({ children }) {
  const [copied, setCopied] = useState(false);
  const code = children?.props?.children || "";
  return (
    <div className="code-block">
      <div>
        <span>Code</span>
        <button
          aria-label={copied ? "Code copied" : "Copy code"}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(String(code));
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch {}
          }}
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
        </button>
      </div>
      <pre>{children}</pre>
    </div>
  );
}
const EMPTY_SOURCES = [];
const LinkContext = createContext({ sources: EMPTY_SOURCES });
function MarkdownLink({ href, children }) {
  const { sources, onNavigate } = useContext(LinkContext);
  if (!href) return <span>{children}</span>;
  const source = sourceForLink(
    href,
    sources,
    typeof window === "undefined" ? undefined : window.location.origin,
  );
  if (source) {
    const info = fileTypeInfo(source);
    return (
      <Link
        href={href}
        onClick={onNavigate}
        className="cyiper-inline-resource"
        title={source.fileName || source.title}
      >
        <FileTypeIcon file={source} size={17} />
        <span>{children}</span>
        {info.extension && <small>{info.extension}</small>}
      </Link>
    );
  }
  if (href.startsWith("/dashboard"))
    return (
      <Link href={href} onClick={onNavigate}>
        {children}
      </Link>
    );
  if (/^https?:\/\//.test(href))
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  return <span>{children}</span>;
}
function MarkdownImage({ alt }) {
  return <span>{alt || "Image"}</span>;
}
// Component identities stay fixed even when a later citation arrives. Defining
// the anchor renderer inside a memo remounted every file icon on that update.
const COMPONENTS = { pre: CodeBlock, a: MarkdownLink, img: MarkdownImage };
export default function RichText({
  text,
  onNavigate,
  sources = EMPTY_SOURCES,
}) {
  const context = useMemo(
    () => ({ sources, onNavigate }),
    [onNavigate, sources],
  );
  return (
    <div className="rich-text">
      <LinkContext.Provider value={context}>
        <Markdown
          remarkPlugins={[remarkGfm, remarkMath]}
          rehypePlugins={[
            [
              rehypeKatex,
              {
                trust: false,
                throwOnError: false,
                maxSize: 10,
                maxExpand: 1000,
                strict: "ignore",
                output: "htmlAndMathml",
              },
            ],
          ]}
          components={COMPONENTS}
        >
          {text || ""}
        </Markdown>
      </LinkContext.Provider>
    </div>
  );
}
