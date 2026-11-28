export async function apiFetch(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      ...options,
      headers: {
        ...(options.body && !(options.body instanceof FormData)
          ? { "Content-Type": "application/json" }
          : {}),
        ...options.headers,
      },
    });
  } catch (error) {
    if (options.signal?.aborted || error.name === "AbortError") throw error;
    throw new Error("The connection was interrupted. Please try again.");
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(
      "The server returned an unreadable response. Please try again.",
    );
  }
  if (!response.ok)
    throw Object.assign(
      new Error(data.error || "Something went wrong. Please try again."),
      { status: response.status, conversationId: data.conversationId },
    );
  if (
    typeof window !== "undefined" &&
    options.method &&
    !/^\/api\/resources\/[^/]+\/file\/initiate$/.test(url) &&
    !["GET", "HEAD"].includes(options.method.toUpperCase())
  ) {
    // Only successful, confirmed changes enter the UI cache. Never distribute
    // login credentials or one-time authentication responses through events.
    if (/^\/api\/auth\/mfa\/(enable|disable|recovery|sessions)$/.test(url))
      window.dispatchEvent(
        new CustomEvent("openlearn:api-mutated", {
          detail: { url, method: options.method.toUpperCase() },
        }),
      );
    if (
      (!/^\/api\/auth(?:\/|$)/.test(url) ||
        (url === "/api/auth/me" && options.method.toUpperCase() === "PATCH")) &&
      !/^\/api\/(admin\/resources\/compose|notifications\/subscriptions\/check)$/.test(
        url,
      )
    )
      window.dispatchEvent(
        new CustomEvent("openlearn:api-mutated", {
          detail: { url, method: options.method.toUpperCase(), data },
        }),
      );
    if (
      /^\/api\/(resources|categories)(?:\/|$)/.test(url) &&
      !/^\/api\/resources\/[^/]+\/activity$/.test(url)
    )
      window.dispatchEvent(
        new CustomEvent("openlearn:resource-catalog-changed", {
          detail: { fromMutation: true },
        }),
      );
  }
  return data;
}
