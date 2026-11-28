"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { RESOURCE_PAGE_SIZES, paginationItems } from "@shared/pagination.mjs";

export default function ResourcePagination({
  data,
  onPage,
  onPageSize,
  disabled = false,
}) {
  return (
    <nav className="resource-pagination" aria-label="Resource pages">
      <div
        className="resource-pagination-summary"
        aria-live="polite"
        aria-atomic="true"
      >
        <span>
          {data.total
            ? `Showing ${data.start}–${data.end} of ${data.total}`
            : "0 resources"}
        </span>
        <label>
          <span>Per page</span>
          <select
            className="control"
            aria-label="Resources per page"
            value={data.pageSize}
            disabled={disabled}
            onChange={(event) => onPageSize(Number(event.target.value))}
          >
            {RESOURCE_PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="resource-pagination-controls">
        <button
          type="button"
          className="icon-button"
          aria-label="Previous resource page"
          title="Previous page"
          disabled={disabled || data.page <= 1}
          onClick={() => onPage(data.page - 1)}
        >
          <ChevronLeft size={18} />
        </button>
        {paginationItems(data.page, data.pages).map((item) =>
          typeof item === "number" ? (
            <button
              type="button"
              className="resource-page-number"
              key={item}
              aria-label={`Resource page ${item}`}
              aria-current={item === data.page ? "page" : undefined}
              disabled={disabled}
              onClick={() => onPage(item)}
            >
              {item}
            </button>
          ) : (
            <span className="resource-page-gap" aria-hidden="true" key={item}>
              …
            </span>
          ),
        )}
        <button
          type="button"
          className="icon-button"
          aria-label="Next resource page"
          title="Next page"
          disabled={disabled || data.page >= data.pages}
          onClick={() => onPage(data.page + 1)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
      <span className="sr-only">
        Page {data.page} of {data.pages}
      </span>
    </nav>
  );
}
