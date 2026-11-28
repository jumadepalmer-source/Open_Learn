export default function ResourceSkeleton({ view = "cards", manage = false }) {
  return (
    <div
      role="status"
      aria-label="Loading learning resources"
      className={
        manage
          ? "panel resource-management-skeleton"
          : `resource-grid resource-view-${view}`
      }
    >
      <span className="sr-only">Finding your learning resources…</span>
      {Array.from({ length: 6 }, (_, index) =>
        manage ? (
          <div key={index} className="resource-row-skeleton" aria-hidden="true">
            <span className="skeleton h-9 w-9 shrink-0" />
            <span className="skeleton h-4 flex-1" />
            <span className="skeleton h-5 w-16" />
          </div>
        ) : (
          <article
            key={index}
            className={`resource-card panel resource-card-${view} resource-skeleton-card`}
            aria-hidden="true"
          >
            <div className="resource-art resource-skeleton-art">
              <span className="skeleton resource-skeleton-icon" />
            </div>
            <div className="resource-card-body">
              <div className="skeleton h-3 w-28" />
              <div className="skeleton mt-5 h-5 w-5/6" />
              <div className="skeleton mt-2 h-5 w-3/5" />
              <div className="skeleton mt-5 h-3 w-full" />
              <div className="skeleton mt-2 h-3 w-4/5" />
              <div className="resource-card-footer">
                <span className="skeleton h-7 w-7" />
                <span className="skeleton h-3 w-24" />
                <span className="skeleton ml-auto h-7 w-7" />
              </div>
            </div>
          </article>
        ),
      )}
    </div>
  );
}
