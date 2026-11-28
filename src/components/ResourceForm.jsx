"use client";
import ResourceMetadataFields from "./ResourceMetadataFields";
import ResourceWritingHelp from "./ResourceWritingHelp";
import FileTypeIcon from "./FileTypeIcon";
import { RESOURCE_TYPES, RESOURCE_TYPE_LABELS } from "@shared/learning.mjs";
import Link from "next/link";
import { useContext, useEffect, useRef, useState } from "react";
import { ApiCacheContext } from "@/lib/api-cache-context";
import { useRouter } from "next/navigation";
import { UploadCloud, FileText, Save, Send, X } from "lucide-react";
import { apiFetch, useApi } from "@/lib/client";
import { uploadResourceFile } from "@/lib/resource-upload.mjs";
import { usePlatform } from "./PlatformContext";
import {
  LoadError,
  Button,
  EmptyState,
  Field,
  PageLoader,
  formatBytes,
  useToast,
} from "./ui";
const INITIAL = {
  title: "",
  description: "",
  subjectId: "",
  educationLevel: "",
  curriculum: "",
  grade: "",
  course: "",
  topic: "",
  subtopic: "",
  targetGroup: "",
  educationalCategory: "",
  learningObjectives: "",
  examYear: null,
  examDurationMinutes: null,
  totalMarks: null,
  dueAt: null,
  type: "notes",
  status: "draft",
  content: "",
  externalUrl: "",
  allowDownload: true,
};
export default function ResourceForm({ id }) {
  const { user } = usePlatform();
  return (
    <ResourceEditor
      key={`${user.id}:${user.sessionVersion}:${id || "new"}`}
      id={id}
    />
  );
}
function ResourceEditor({ id }) {
  const memory = useContext(ApiCacheContext);
  const draftKey = `resource-form:${id || "new"}`;
  const remembered = useRef(memory?.readDraft(draftKey));
  const categories = useApi("/api/categories");
  const existing = useApi(id ? `/api/resources/${id}` : null);
  const { user } = usePlatform();
  const toast = useToast();
  const router = useRouter();
  const [form, setForm] = useState(() => remembered.current?.form || INITIAL);
  const [file, setFile] = useState(() => remembered.current?.file || null);
  const [progress, setProgress] = useState(null);
  const [pendingAction, setPendingAction] = useState(null);
  const [savedId, setSavedId] = useState(
    () => id || remembered.current?.savedId || null,
  );
  const loaded = useRef(null);
  const fileRef = useRef(null);
  const saving = useRef(false);
  const completed = useRef(false);
  useEffect(() => {
    if (existing.data && loaded.current !== id) {
      const r = existing.data.resource;
      setForm(
        remembered.current?.form ||
          Object.fromEntries(
            Object.keys(INITIAL).map((key) => [key, r[key] ?? INITIAL[key]]),
          ),
      );
      loaded.current = id;
    }
  }, [existing.data, id]);
  useEffect(() => {
    if (completed.current || (id && loaded.current !== id)) return;
    memory?.saveDraft(draftKey, { form, file, savedId });
  }, [form, file, savedId, draftKey, memory, id]);
  const change = (key, value) => setForm((old) => ({ ...old, [key]: value }));
  const all = categories.data?.categories || [];
  const options = (kind) =>
    all.filter(
      (item) =>
        item.kind === kind &&
        (kind !== "subject" ||
          user.role === "super_admin" ||
          !user.managedSubjectIds.length ||
          user.managedSubjectIds.includes(item.id)),
    );
  const save = async (event) => {
    event.preventDefault();
    if (saving.current) return;
    saving.current = true;
    const action =
      event.nativeEvent.submitter?.value === "draft" ? "draft" : "selected";
    const desired = action === "draft" ? "draft" : form.status;
    let currentId = savedId;
    try {
      if (
        desired === "published" &&
        !form.content.trim() &&
        !form.externalUrl.trim() &&
        !file &&
        !existing.data?.resource.hasFile
      )
        throw new Error(
          "Add learning content, a file, or a learning link before publishing.",
        );
      setPendingAction(action);
      setProgress(id ? "Saving your changes…" : "Saving resource details…");
      const payload = {
        ...form,
        status: file && !currentId ? "draft" : desired,
      };
      const data = await apiFetch(
        currentId ? `/api/resources/${currentId}` : "/api/resources",
        { method: currentId ? "PATCH" : "POST", body: JSON.stringify(payload) },
      );
      currentId = data.resource.id;
      setSavedId(currentId);
      if (file) {
        setProgress("Uploading your learning material…");
        await uploadResourceFile(currentId, file);
      }
      if (data.resource.status !== desired) {
        setProgress(
          desired === "published"
            ? "Publishing the resource…"
            : "Updating the resource…",
        );
        await apiFetch(`/api/resources/${currentId}`, {
          method: "PATCH",
          body: JSON.stringify({ status: desired }),
        });
      }
      toast(
        desired === "published"
          ? "Learning resource published."
          : "Resource saved.",
      );
      completed.current = true;
      memory?.removeDraft(draftKey);
      router.push("/dashboard/admin/resources");
    } catch (error) {
      toast.error(
        `${error.message}${!id && currentId ? " The resource details have been saved. You can retry the upload without creating another resource." : ""}`,
      );
    } finally {
      setProgress(null);
      setPendingAction(null);
      saving.current = false;
    }
  };
  if (categories.loading || (id && existing.loading)) return <PageLoader />;
  if (categories.error || existing.error)
    return (
      <LoadError
        onRetry={() => {
          categories.refresh();
          existing.refresh();
        }}
      />
    );
  if (!options("subject").length)
    return (
      <div className="panel">
        <EmptyState title="A subject is needed first">
          Ask a super administrator to create or assign a subject before adding
          resources.
        </EmptyState>
      </div>
    );
  return (
    <>
      <Link
        href="/dashboard/admin/resources"
        className="mb-6 inline-block text-sm font-semibold text-brand"
      >
        Back to resource management
      </Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow !mb-2 !mt-0 !text-brand">
            Content administration
          </p>
          <h1>
            {id
              ? "A little refinement goes a long way."
              : "Make room for something useful."}
          </h1>
          <p>
            {id
              ? "Update the resource, its learning material, and publication settings."
              : "Add a learning resource. Give it context so students can find and understand it."}
          </p>
        </div>
      </div>
      <form onSubmit={save} aria-busy={Boolean(pendingAction) || undefined}>
        <fieldset disabled={Boolean(progress)} className="panel form-panel">
          <legend className="sr-only">Learning resource details</legend>
          <div className="form-grid">
            <Field label="Resource title" required className="form-full">
              <input
                className="control"
                required
                minLength={3}
                maxLength={180}
                value={form.title}
                placeholder="Give this resource a clear, helpful name"
                onChange={(event) => change("title", event.target.value)}
              />
            </Field>
            <Field
              label="Description"
              required
              className="form-full"
              hint="Help students understand what they’ll learn and when this material is useful."
            >
              <textarea
                className="control"
                required
                minLength={10}
                maxLength={5000}
                rows={3}
                value={form.description}
                onChange={(event) => change("description", event.target.value)}
              />
            </Field>
            <Field label="Subject" required>
              <select
                className="control"
                value={form.subjectId}
                required
                onChange={(event) => change("subjectId", event.target.value)}
              >
                <option value="">Choose a subject</option>
                {options("subject").map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Resource type" required>
              <select
                className="control"
                value={form.type}
                onChange={(event) => change("type", event.target.value)}
              >
                {RESOURCE_TYPES.map((v) => (
                  <option key={v} value={v}>
                    {RESOURCE_TYPE_LABELS[v]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Academic level" required>
              <select
                className="control"
                value={form.educationLevel}
                required
                onChange={(event) =>
                  change("educationLevel", event.target.value)
                }
              >
                <option value="">Choose a level</option>
                {options("level").map((item) => (
                  <option key={item.id} value={item.name}>
                    {item.name}
                  </option>
                ))}
                {form.educationLevel &&
                  !options("level").some(
                    (c) => c.name === form.educationLevel,
                  ) && <option>{form.educationLevel}</option>}
              </select>
            </Field>
            <Field label="Curriculum or programme" required>
              <select
                className="control"
                value={form.curriculum}
                required
                onChange={(event) => change("curriculum", event.target.value)}
              >
                <option value="">Choose a curriculum</option>
                {options("curriculum").map((item) => (
                  <option key={item.id} value={item.name}>
                    {item.name}
                  </option>
                ))}
                {form.curriculum &&
                  !options("curriculum").some(
                    (c) => c.name === form.curriculum,
                  ) && <option>{form.curriculum}</option>}
              </select>
            </Field>
            <Field label="Grade or class">
              <select
                className="control"
                value={form.grade}
                onChange={(event) => change("grade", event.target.value)}
              >
                <option value="">Not specified</option>
                {options("grade").map((item) => (
                  <option key={item.id} value={item.name}>
                    {item.name}
                  </option>
                ))}
                {form.grade &&
                  !options("grade").some((c) => c.name === form.grade) && (
                    <option>{form.grade}</option>
                  )}
              </select>
            </Field>
            <Field label="Course">
              <input
                className="control"
                list="course-options"
                maxLength={120}
                value={form.course}
                onChange={(event) => change("course", event.target.value)}
                placeholder="Optional course name or code"
              />
              <datalist id="course-options">
                {options("course").map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </Field>
            <Field label="Topic">
              <input
                className="control"
                list="topic-options"
                maxLength={150}
                value={form.topic}
                onChange={(event) => change("topic", event.target.value)}
                placeholder="For example, Cell biology"
              />
              <datalist id="topic-options">
                {options("topic").map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </Field>
            <Field label="Publication status">
              <select
                className="control"
                value={form.status}
                onChange={(event) => change("status", event.target.value)}
              >
                <option value="draft">Draft · Staff only</option>
                <option value="published">
                  Published · Available to students
                </option>
                <option value="archived">
                  Archived · Hidden from students
                </option>
              </select>
            </Field>
            <ResourceMetadataFields form={form} change={change} />
            <div className="form-full border-t border-edge pt-5">
              <h2 className="text-lg">The learning material</h2>
              <p className="mt-2 text-sm leading-6 text-muted">
                Add an attachment, a learning link, written content, or a
                combination of these.
              </p>
            </div>
            <div className="form-full">
              <label className="upload-zone">
                {file ? (
                  <FileTypeIcon
                    file={{ fileName: file.name, mimeType: file.type }}
                    size={48}
                  />
                ) : (
                  <UploadCloud size={29} className="text-brand" />
                )}
                <strong>
                  {file ? file.name : "Choose a learning material to upload"}
                </strong>
                <small>
                  MP4 or WebM video up to 100 MB · Documents, captions, and
                  images up to 20 MB
                </small>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.docx,.pptx,.xlsx,.csv,.txt,.md,.vtt,.srt,.mp4,.webm,.png,.jpg,.jpeg,.webp"
                  onChange={(event) => {
                    const selected = event.target.files?.[0];
                    const video = /\.(mp4|webm)$/i.test(selected?.name || "");
                    if (
                      selected &&
                      selected.size > (video ? 100 : 20) * 1024 * 1024
                    ) {
                      toast.error(
                        video
                          ? "Choose a video no larger than 100 MB."
                          : "Choose a document no larger than 20 MB.",
                      );
                      event.target.value = "";
                      return;
                    }
                    if (video) change("type", "video");
                    setFile(selected || null);
                  }}
                />
                {file && (
                  <small>{formatBytes(file.size)} · Ready to upload</small>
                )}
              </label>
              {existing.data?.resource.hasFile && (
                <p className="mt-3 flex items-center gap-2 text-sm text-muted">
                  <FileTypeIcon file={existing.data.resource} size={25} />
                  Current attachment: {existing.data.resource.fileName}. A new
                  upload replaces this file.
                </p>
              )}
            </div>
            <Field
              label={form.type === "video" ? "Video link" : "Learning link"}
              className="form-full"
              hint="Use a full http or https URL. The link opens in a new tab."
            >
              <input
                type="url"
                className="control"
                value={form.externalUrl}
                maxLength={2000}
                placeholder="https://…"
                onChange={(event) => change("externalUrl", event.target.value)}
              />
            </Field>
            <Field
              label="Written learning content"
              className="form-full"
              hint="You can use Markdown for headings, lists, examples, and code."
            >
              <textarea
                className="control font-mono text-sm"
                rows={11}
                maxLength={100000}
                value={form.content}
                placeholder="## Start with the key idea…"
                onChange={(event) => change("content", event.target.value)}
              />
            </Field>
            <label className="checkbox-row form-full">
              <input
                type="checkbox"
                checked={form.allowDownload}
                onChange={(event) =>
                  change("allowDownload", event.target.checked)
                }
              />
              Allow students to download the attached file
            </label>
            <div className="form-full">
              <ResourceWritingHelp
                form={form}
                onApply={(content) => change("content", content)}
              />
            </div>
          </div>
          {progress && (
            <p className="mt-5 text-sm text-muted" role="status">
              {progress}
            </p>
          )}
          <div className="form-actions">
            <Link href="/dashboard/admin/resources" className="btn btn-ghost">
              Cancel
            </Link>
            <Button
              type="submit"
              value="draft"
              variant="secondary"
              busy={pendingAction === "draft"}
              disabled={Boolean(pendingAction)}
            >
              {pendingAction !== "draft" && <Save size={16} />}
              {pendingAction === "draft" ? "Saving draft" : "Save as draft"}
            </Button>
            <Button
              type="submit"
              value="selected"
              busy={pendingAction === "selected"}
              disabled={Boolean(pendingAction) || !options("subject").length}
            >
              {pendingAction === "selected" ? null : form.status ===
                "published" ? (
                <Send size={16} />
              ) : (
                <Save size={16} />
              )}
              {pendingAction === "selected"
                ? form.status === "published"
                  ? "Publishing resource"
                  : "Saving resource"
                : form.status === "published"
                  ? "Publish resource"
                  : "Save resource"}
            </Button>
          </div>
        </fieldset>
      </form>
    </>
  );
}
