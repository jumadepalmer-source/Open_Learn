"use client";
import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown, WandSparkles, X } from "lucide-react";
import { apiFetch } from "@/lib/client";
import RichText from "./RichText";
import { Button, Field, useToast } from "./ui";

export default function ResourceWritingHelp({ form, onApply }) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [mode, setMode] = useState("draft"),
    [instruction, setInstruction] = useState(""),
    [draft, setDraft] = useState("");
  const request = useRef(null),
    live = useRef(true),
    id = useId(),
    reduced = useReducedMotion(),
    toast = useToast();
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      request.current?.abort();
    };
  }, []);
  return (
    <section
      className="resource-writing-help"
      aria-label="Optional AI writing help"
    >
      <button
        type="button"
        className="resource-writing-toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
      >
        <WandSparkles size={16} />
        <span>AI writing help</span>
        <small>Optional</small>
        <ChevronDown size={14} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={id}
            className="resource-writing-tools"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.18 }}
          >
            <p>
              Prepare a draft, review it, and choose what to insert. Your
              content stays as it is until you apply a suggestion.
            </p>
            <div className="resource-writing-inputs">
              <Field label="Writing task">
                <select
                  className="control"
                  value={mode}
                  disabled={busy}
                  onChange={(event) => setMode(event.target.value)}
                >
                  <option value="draft">Draft learning content</option>
                  <option value="improve">Improve my writing</option>
                  <option value="summary">Summarize my content</option>
                </select>
              </Field>
              <Field label="What would you like help with?">
                <textarea
                  className="control"
                  value={instruction}
                  rows={3}
                  maxLength={2000}
                  disabled={busy}
                  onChange={(event) => setInstruction(event.target.value)}
                  placeholder="For example, introduce Newton’s second law with a short worked example for Grade 10."
                />
              </Field>
            </div>
            <Button
              type="button"
              busy={busy}
              onClick={async () => {
                if (busy) return;
                if (!form.subjectId) {
                  toast.info(
                    "Choose a subject first",
                    "This keeps the writing help relevant to your resource and assigned subjects.",
                  );
                  return;
                }
                if (mode !== "draft" && !form.content.trim()) {
                  toast.info(
                    "Add your writing first",
                    "Then choose Improve or Summarize to work with that content.",
                  );
                  return;
                }
                const task =
                  instruction.trim() ||
                  `Help me ${mode === "draft" ? "draft learning content" : mode === "summary" ? "summarize the supplied content" : "improve the supplied writing"} for ${form.title || form.topic || "this resource"}.`;
                const controller = new AbortController();
                request.current = controller;
                setBusy(true);
                try {
                  const data = await apiFetch("/api/admin/resources/compose", {
                    method: "POST",
                    signal: controller.signal,
                    body: JSON.stringify({
                      mode,
                      instruction: task,
                      subjectId: form.subjectId,
                      title: form.title,
                      description: form.description,
                      educationLevel: form.educationLevel,
                      curriculum: form.curriculum,
                      topic: form.topic,
                      content: form.content.slice(0, 20000),
                    }),
                  });
                  if (live.current && !controller.signal.aborted)
                    setDraft(data.draft);
                } catch (error) {
                  if (live.current && !controller.signal.aborted)
                    toast.error("Writing help couldn’t finish", error.message);
                } finally {
                  if (live.current) setBusy(false);
                }
              }}
            >
              {busy ? "Preparing draft" : "Generate a draft"}
            </Button>
            {draft && (
              <div className="resource-writing-result">
                <div>
                  <strong>Review this draft</strong>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Dismiss AI draft"
                    onClick={() => setDraft("")}
                  >
                    <X size={15} />
                  </button>
                </div>
                <div className="resource-writing-preview scrollbar-thin">
                  <RichText text={draft} />
                </div>
                <p>
                  Check the facts, examples and suitability for your learners
                  before publishing.
                </p>
                <div className="resource-writing-actions">
                  <Button
                    type="button"
                    onClick={() => {
                      onApply(draft);
                      setDraft("");
                      toast.success(
                        "Draft inserted",
                        "Review your written content before saving or publishing.",
                      );
                    }}
                  >
                    {form.content.trim()
                      ? "Replace written content"
                      : "Insert draft"}
                  </Button>
                  {form.content.trim() && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        onApply(`${form.content.trim()}\n\n${draft}`);
                        setDraft("");
                      }}
                    >
                      Add after my writing
                    </Button>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
