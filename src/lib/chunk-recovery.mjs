function recoverApplicationChunk() {
  let recovering = false;
  function recover() {
    if (recovering || !navigator.onLine) return;
    try {
      const key = "openlearn:chunk-recovery";
      const previous = Number(sessionStorage.getItem(key) || 0);
      if (previous && Date.now() - previous < 300000) return;
      sessionStorage.setItem(key, String(Date.now()));
    } catch {
      return;
    }
    recovering = true;
    const clearing =
      "caches" in window
        ? caches
            .keys()
            .then((names) =>
              Promise.all(
                names
                  .filter((name) => /^openlearn-public-/.test(name))
                  .map((name) => caches.delete(name)),
              ),
            )
        : Promise.resolve();
    const deadline = new Promise((resolve) => setTimeout(resolve, 1500));
    Promise.race([clearing.catch(() => {}), deadline]).then(() =>
      location.reload(),
    );
  }
  window.addEventListener(
    "error",
    (event) => {
      const script = event.target;
      if (script?.tagName === "SCRIPT" && script.src) {
        const url = new URL(script.src, location.href);
        if (
          url.origin === location.origin &&
          url.pathname.startsWith("/_next/static/") &&
          url.pathname.endsWith(".js")
        )
          recover();
      } else if (event.error?.name === "ChunkLoadError") recover();
    },
    true,
  );
  window.addEventListener("unhandledrejection", (event) => {
    if (
      event.reason?.name === "ChunkLoadError" ||
      /Loading chunk .+ failed/.test(event.reason?.message || "")
    )
      recover();
  });
}

export const CHUNK_RECOVERY_SCRIPT = `(${recoverApplicationChunk.toString()})();`;
