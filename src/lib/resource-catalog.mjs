export function createResourceCatalog({
  fetchCatalog,
  now = Date.now,
  ttl = 60000,
}) {
  let value = null,
    until = 0,
    pending = null,
    generation = 0;
  return {
    load() {
      if (value && now() < until) return Promise.resolve(value);
      if (pending) return pending;
      const current = generation;
      const request = Promise.resolve()
        .then(fetchCatalog)
        .then((result) => {
          if (current === generation) {
            value = result;
            until = now() + ttl;
          }
          return result;
        })
        .finally(() => {
          if (pending === request) pending = null;
        });
      pending = request;
      return request;
    },
    clear() {
      generation++;
      value = null;
      until = 0;
      pending = null;
    },
  };
}
