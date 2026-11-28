"use client";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Mail,
  Monitor,
  Smartphone,
  Sun,
  Moon,
  Check,
} from "lucide-react";
import { useApi } from "@/lib/client";
import { PageLoader, LoadError } from "./ui";
export default function EmailDesigns() {
  const { data, loading, error, refresh } = useApi("/api/admin/mail/previews");
  const [selected, setSelected] = useState("welcome"),
    [width, setWidth] = useState("fit"),
    [dark, setDark] = useState(false);
  const item =
    data?.previews.find((preview) => preview.id === selected) ||
    data?.previews[0];
  if (loading) return <PageLoader />;
  if (error) return <LoadError onRetry={refresh} />;
  // Sandboxed, non-interactive samples: no live links, recipient data, or one-time secrets.
  const frameHtml = ((dark ? item?.darkHtml : item?.lightHtml) || "").replace(
    "</style>",
    "a{pointer-events:none!important;cursor:default!important}</style>",
  );
  return (
    <>
      <Link
        href="/dashboard/admin/activity#mail-delivery"
        className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-brand"
      >
        <ArrowLeft size={15} />
        Back to email status
      </Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow !mb-2 !mt-0 !text-brand">
            Your learning community, in their inbox
          </p>
          <h1>Thoughtful emails. At every size.</h1>
          <p>
            Review the messages students and staff receive, with your OpenLearn
            branding.
          </p>
        </div>
      </div>
      <div className="email-designs-grid">
        <section
          className="panel email-design-selector"
          aria-label="Choose an email design"
        >
          <h2>
            <Mail size={17} />
            Email designs
          </h2>
          <div
            role="tablist"
            aria-orientation="vertical"
            aria-label="Transactional email types"
          >
            {data.previews.map((preview) => (
              <button
                id={`email-tab-${preview.id}`}
                aria-controls="email-design-panel"
                key={preview.id}
                role="tab"
                aria-selected={preview.id === item.id}
                tabIndex={preview.id === item.id ? 0 : -1}
                onKeyDown={(event) => {
                  if (
                    !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)
                  )
                    return;
                  event.preventDefault();
                  const index = data.previews.findIndex(
                    (value) => value.id === item.id,
                  );
                  const target =
                    data.previews[
                      event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? data.previews.length - 1
                          : (index +
                              (event.key === "ArrowDown" ? 1 : -1) +
                              data.previews.length) %
                            data.previews.length
                    ];
                  setSelected(target.id);
                  document.getElementById(`email-tab-${target.id}`)?.focus();
                }}
                onClick={() => setSelected(preview.id)}
              >
                <span>{preview.name}</span>
                {preview.id === item.id && <Check size={15} />}
              </button>
            ))}
          </div>
          <p>
            These examples use sample names and inactive links. Opening a
            preview never sends an email.
          </p>
        </section>
        <section
          id="email-design-panel"
          role="tabpanel"
          aria-labelledby={`email-tab-${item.id}`}
          className="email-design-preview"
        >
          <div className="email-design-preview-heading">
            <div>
              <h2>{item.name}</h2>
              <p>{item.description}</p>
            </div>
          </div>
          <div className="email-preview-toolbar">
            <div role="group" aria-label="Email preview width">
              {[
                ["fit", "Fit", Monitor],
                ["600", "Desktop", Monitor],
                ["390", "390 px", Smartphone],
                ["320", "320 px", Smartphone],
              ].map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  aria-label={`${label} email preview`}
                  aria-pressed={width === value}
                  onClick={() => setWidth(value)}
                >
                  <Icon size={14} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-label={dark ? "Preview light email" : "Preview dark email"}
              aria-pressed={dark}
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun size={16} /> : <Moon size={16} />}
              <span>{dark ? "Light" : "Dark"}</span>
            </button>
          </div>
          <div className="email-preview-subject">
            <span>Subject</span>
            <strong>{item.subject}</strong>
          </div>
          <div className="email-preview-canvas">
            <iframe
              key={`${item.id}-${dark}`}
              sandbox=""
              srcDoc={frameHtml}
              title={`${item.name} email preview`}
              style={{ width: width === "fit" ? "100%" : `${width}px` }}
            />
          </div>
          <details className="panel email-plain-preview">
            <summary>Plain-text version</summary>
            <pre>{item.text}</pre>
          </details>
        </section>
      </div>
    </>
  );
}
