"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowUpLeft, FileText } from "lucide-react";
import LoadingSpinner from "./LoadingSpinner";
import {
  resourceSearchPlan,
  resourceSuggestions,
} from "@shared/resource-search.mjs";
import { useResourceCatalog } from "./ResourceCatalogProvider";
import FileTypeIcon from "./FileTypeIcon";
function Highlight({ text, query }) {
  const terms = resourceSearchPlan(query).terms.map((term) =>
    term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  );
  if (!terms.length) return text;
  const pattern = new RegExp(`(${terms.join("|")})`, "ig");
  return text
    .split(pattern)
    .map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part));
}
export default function ResourceSearch({
  value,
  onChange,
  label = "Search learning resources",
  placeholder = "Find a learning resource…",
  className = "",
}) {
  const router = useRouter(),
    id = useId(),
    host = useRef(null);
  const { load, revision } = useResourceCatalog();
  const [items, setItems] = useState([]),
    [open, setOpen] = useState(false),
    [active, setActive] = useState(-1),
    [loading, setLoading] = useState(false);
  useEffect(() => {
    let disposed = false;
    setItems([]);
    setActive(-1);
    if (value.trim().length < 2) {
      setItems([]);
      setLoading(false);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await load();
        if (!disposed) {
          setItems(resourceSuggestions(data.resources, value));
          setActive(-1);
        }
      } catch {
      } finally {
        if (!disposed) setLoading(false);
      }
    }, 70);
    return () => {
      clearTimeout(timer);
      disposed = true;
    };
  }, [value, load, revision]);
  useEffect(() => {
    const outside = (event) => {
      if (!host.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  const visible = open && value.trim().length >= 2 && items.length > 0;
  const choose = (item) => {
    setOpen(false);
    router.push(item.href);
  };
  return (
    <div className={`resource-search-host ${className}`} ref={host}>
      <div className="search-control">
        <Search size={17} aria-hidden="true" />
        <input
          className="control"
          role="combobox"
          aria-label={label}
          aria-autocomplete="list"
          aria-expanded={!!visible}
          aria-controls={id}
          aria-activedescendant={
            visible && active >= 0 ? `${id}-${active}` : undefined
          }
          autoComplete="off"
          placeholder={placeholder}
          value={value}
          maxLength={200}
          onChange={(event) => {
            onChange(event.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => {
            setOpen(true);
            load().catch(() => {});
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
              return;
            }
            if (!visible) return;
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setActive(
                (index) =>
                  (index +
                    (event.key === "ArrowDown" ? 1 : -1) +
                    items.length) %
                  items.length,
              );
            } else if (event.key === "Enter" && active >= 0) {
              event.preventDefault();
              event.stopPropagation();
              choose(items[active]);
            } else if (event.key === "Enter") setOpen(false);
          }}
        />
        {loading && (
          <span className="search-loading">
            <LoadingSpinner size={14} />
          </span>
        )}
      </div>
      {visible && (
        <div
          id={id}
          role="listbox"
          aria-label="Suggested learning resources"
          className="resource-search-suggestions"
        >
          {items.map((item, index) => (
            <button
              id={`${id}-${index}`}
              role="option"
              aria-selected={active === index}
              key={item.id}
              type="button"
              onPointerMove={() => setActive(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(item)}
            >
              <span className="search-suggestion-icon">
                {item.kind === "Resource" ? (
                  <FileTypeIcon file={item} size={26} />
                ) : (
                  <Search size={17} />
                )}
              </span>
              <span>
                <strong>
                  <Highlight text={item.label} query={value} />
                </strong>
                <small>
                  {item.kind}
                  {item.detail ? ` · ${item.detail}` : ""}
                </small>
                {item.fileName && (
                  <span className="search-suggestion-filename">
                    {item.fileName}
                  </span>
                )}
                {item.excerpt && (
                  <span className="search-suggestion-excerpt">
                    <Highlight text={item.excerpt} query={value} />
                  </span>
                )}
              </span>
              <ArrowUpLeft size={15} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
