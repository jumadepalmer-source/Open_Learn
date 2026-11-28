import test from "node:test";
import assert from "node:assert/strict";
import {
  paginationInput,
  paginationRange,
  paginationItems,
} from "../shared/pagination.mjs";
import { createApiDataCache } from "../src/lib/api-data-cache.mjs";

test("page and page-size parameters are bounded and reject malformed, fractional and unsupported values", () => {
  const read = (value) => paginationInput(new URLSearchParams(value));
  assert.deepEqual(read(""), { requestedPage: 1, pageSize: 12 });
  assert.deepEqual(read("page=2&pageSize=6"), {
    requestedPage: 2,
    pageSize: 6,
  });
  for (const page of ["0", "-4", "2.5", "2abc", "Infinity", "NaN"])
    assert.equal(read(`page=${page}`).requestedPage, 1);
  assert.equal(read("page=9999999999999999999999999").requestedPage, 10000);
  for (const size of ["0", "100000", "12.5", "6a", "18", "NaN"])
    assert.equal(read(`pageSize=${size}`).pageSize, 12);
  assert.equal(paginationInput(new URLSearchParams(), 6).pageSize, 6);
});

test("ranges never create an empty trailing page after deletion and include the true last partial page", () => {
  assert.deepEqual(paginationRange(13, 6, 3), {
    total: 13,
    page: 3,
    pageSize: 6,
    pages: 3,
    start: 13,
    end: 13,
    skip: 12,
  });
  assert.deepEqual(paginationRange(12, 6, 3), {
    total: 12,
    page: 2,
    pageSize: 6,
    pages: 2,
    start: 7,
    end: 12,
    skip: 6,
  });
  assert.deepEqual(paginationRange(0, 6, 999), {
    total: 0,
    page: 1,
    pageSize: 6,
    pages: 1,
    start: 0,
    end: 0,
    skip: 0,
  });
});

test("compact page navigation retains the first, current, adjacent and last pages without duplicates", () => {
  assert.deepEqual(paginationItems(1, 1), [1]);
  assert.deepEqual(paginationItems(1, 2), [1, 2]);
  assert.deepEqual(paginationItems(1, 1000), [1, 2, 3, "gap-3", 1000]);
  assert.deepEqual(paginationItems(500, 1000), [
    1,
    "gap-1",
    499,
    500,
    501,
    "gap-501",
    1000,
  ]);
  assert.deepEqual(paginationItems(1000, 1000), [1, "gap-1", 998, 999, 1000]);
});

test("confirmed resource creation respects each cached list's selected page size", async () => {
  const cache = createApiDataCache({
    fetcher: async (url) => {
      const size = Number(
        new URL(url, "http://cache.test").searchParams.get("pageSize"),
      );
      return {
        resources: Array.from({ length: size }, (_, index) => ({
          id: `row-${index}`,
        })),
        total: size,
        page: 1,
        pageSize: size,
        pages: 1,
      };
    },
  });
  cache.retain();
  for (const size of [6, 24])
    await cache.load(`/api/resources?pageSize=${size}`);
  cache.mutate({
    url: "/api/resources",
    method: "POST",
    data: { resource: { id: "confirmed", title: "Saved resource" } },
  });
  for (const size of [6, 24]) {
    const value = cache.snapshot(`/api/resources?pageSize=${size}`).data;
    assert.equal(value.resources.length, size);
    assert.equal(value.resources[0].id, "confirmed");
    assert.equal(value.total, size + 1);
    assert.equal(value.pages, 2);
    assert.equal(value.end, size);
  }
  cache.clear();
});
