"use client";
import { useApi } from "@/lib/client";
import { Field } from "./ui";
import { RESOURCE_TYPES, RESOURCE_TYPE_LABELS } from "@shared/learning.mjs";
export default function LearningPreferences({ user, categories, formId }) {
  const { data } = useApi("/api/resources/facets");
  return (
    <div className="learning-preferences">
      <h3>Make the library feel closer.</h3>
      <p className="text-sm leading-7 text-muted">
        Use these choices to filter your library and match updates to the
        material you need.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {[
          ["grade", "Grade or class"],
          ["course", "Course"],
          ["topic", "Topic"],
        ].map(([key, label]) => {
          const options = [
            ...new Set(
              [
                ...(data?.facets[key] || []),
                ...categories
                  .filter((item) => item.kind === key)
                  .map((item) => item.name),
                user[key],
              ].filter(Boolean),
            ),
          ];
          return (
            <Field label={label} key={key}>
              <select
                className="control"
                name={key}
                form={formId}
                defaultValue={user[key] || ""}
              >
                <option value="">All {label.toLowerCase()}s</option>
                {options.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </Field>
          );
        })}
      </div>
      <div className="learning-preference-groups grid gap-4 md:grid-cols-2">
        <fieldset className="permission-options min-w-0">
          <legend>Subjects you’re interested in</legend>
          {categories
            .filter((item) => item.kind === "subject")
            .map((subject) => (
              <label key={subject.id} className="checkbox-row">
                <input
                  type="checkbox"
                  name="preferredSubjectIds"
                  value={subject.id}
                  form={formId}
                  defaultChecked={user.preferredSubjectIds?.includes(
                    subject.id,
                  )}
                />
                {subject.name}
              </label>
            ))}
        </fieldset>
        <fieldset className="permission-options min-w-0">
          <legend>Useful resource types</legend>
          {RESOURCE_TYPES.map((type) => (
            <label key={type} className="checkbox-row">
              <input
                type="checkbox"
                name="preferredResourceTypes"
                value={type}
                form={formId}
                defaultChecked={user.preferredResourceTypes?.includes(type)}
              />
              {RESOURCE_TYPE_LABELS[type]}
            </label>
          ))}
        </fieldset>
      </div>
      <p className="text-xs leading-6 text-muted">
        Leave subjects or types unselected to include all of them.
      </p>
    </div>
  );
}
