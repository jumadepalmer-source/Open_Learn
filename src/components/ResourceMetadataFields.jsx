"use client";
import { Field } from "./ui";
function localTime(value) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export default function ResourceMetadataFields({ form, change }) {
  const exam = ["mock_exam", "predicted_exam"].includes(form.type);
  return (
    <>
      {[
        ["subtopic", "Subtopic", 150],
        ["targetGroup", "Target group", 150],
        ["educationalCategory", "Learning category", 120],
      ].map(([key, label, max]) => (
        <Field key={key} label={label}>
          <input
            className="control"
            value={form[key] || ""}
            maxLength={max}
            onChange={(event) => change(key, event.target.value)}
            placeholder={
              key === "targetGroup"
                ? "For example, Form 4 revision group"
                : "Optional"
            }
          />
        </Field>
      ))}
      <Field
        label="Learning objectives"
        className="form-full"
        hint="Help students understand the skills and topics this material covers."
      >
        <textarea
          className="control"
          rows={3}
          maxLength={3000}
          value={form.learningObjectives || ""}
          onChange={(event) => change("learningObjectives", event.target.value)}
        />
      </Field>
      {exam && (
        <div className="exam-metadata form-full">
          <div>
            <h3>Exam information</h3>
            <p>
              Label mock papers and predictions clearly. Predictions are
              practice material, with no guarantee about an actual examination.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              ["examYear", "Exam year", 2000, 2100],
              ["examDurationMinutes", "Duration (minutes)", 1, 600],
              ["totalMarks", "Total marks", 1, 10000],
            ].map(([key, label, min, max]) => (
              <Field label={label} key={key}>
                <input
                  className="control"
                  type="number"
                  min={min}
                  max={max}
                  value={form[key] ?? ""}
                  onChange={(event) =>
                    change(
                      key,
                      event.target.value ? Number(event.target.value) : null,
                    )
                  }
                />
              </Field>
            ))}
          </div>
        </div>
      )}
      {form.type === "assignment" && (
        <Field
          label="Assignment deadline"
          hint="Optional. A reminder can be sent before this deadline."
        >
          <input
            className="control"
            type="datetime-local"
            value={localTime(form.dueAt)}
            onChange={(event) =>
              change(
                "dueAt",
                event.target.value
                  ? new Date(event.target.value).toISOString()
                  : null,
              )
            }
          />
        </Field>
      )}
    </>
  );
}
