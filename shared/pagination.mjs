export const RESOURCE_PAGE_SIZES = Object.freeze([6, 12, 24, 48]);

export function paginationInput(params, defaultPageSize = 12) {
  const rawPage = params.get("page") || "1";
  const requestedPage = /^\d+$/.test(rawPage)
    ? Math.max(1, Math.min(10000, Number(rawPage)))
    : 1;
  const rawSize = params.get("pageSize");
  const parsedSize = rawSize && /^\d+$/.test(rawSize) ? Number(rawSize) : null;
  const pageSize = RESOURCE_PAGE_SIZES.includes(parsedSize)
    ? parsedSize
    : defaultPageSize;
  return { requestedPage, pageSize };
}

export function paginationRange(total, pageSize, requestedPage = 1) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(pages, requestedPage));
  const skip = (page - 1) * pageSize;
  return {
    total,
    page,
    pageSize,
    pages,
    start: total ? skip + 1 : 0,
    end: Math.min(total, skip + pageSize),
    skip,
  };
}

export function paginationItems(page, pages) {
  const numbers = new Set([1, pages, page - 1, page, page + 1]);
  if (page <= 2) numbers.add(3);
  if (page >= pages - 1) numbers.add(pages - 2);
  const sorted = [...numbers]
    .filter((number) => number >= 1 && number <= pages)
    .sort((a, b) => a - b);
  const result = [];
  for (const number of sorted) {
    const previous = result.at(-1);
    if (typeof previous === "number" && number - previous > 1)
      result.push(`gap-${previous}`);
    result.push(number);
  }
  return result;
}
