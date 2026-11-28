import { ZodError } from "zod";
import { currentUser, httpError } from "./auth.js";
import {
  dataCache,
  readCacheTtl,
  invalidatesReadCache,
  actorCacheKey,
} from "./data-cache.js";
export { readJson, readFormData } from "./request-body.js";

export function checkOrigin(request) {
  const origin = request.headers.get("origin");
  const allowed = new Set([new URL(request.url).origin]);
  if (process.env.APP_URL) allowed.add(new URL(process.env.APP_URL).origin);
  if (
    request.headers.get("sec-fetch-site") === "cross-site" ||
    (origin && !allowed.has(origin))
  )
    throw httpError(403, "This request must come from the learning platform.");
}

export function api(handler) {
  return async (request, context) => {
    try {
      if (!["GET", "HEAD", "OPTIONS"].includes(request.method))
        checkOrigin(request);
      const url = new URL(request.url);
      const ttl = request.method === "GET" ? readCacheTtl(url.pathname) : 0;
      if (ttl) {
        // Authenticate freshly before reading a scoped entry. No authentication,
        // one-time challenge, conversation, or binary response is cached.
        const user = await currentUser();
        if (user) {
          const result = await dataCache.remember(
            actorCacheKey(user, url.href),
            async () => {
              const response = await handler(request, context);
              if (
                response.status !== 200 ||
                !response.headers
                  .get("content-type")
                  ?.includes("application/json") ||
                response.headers.has("set-cookie")
              )
                return { cacheable: false, response };
              return {
                body: await response.text(),
                type: response.headers.get("content-type"),
              };
            },
            {
              ttl,
              group: ["/api/dashboard", "/api/admin/overview"].includes(
                url.pathname,
              )
                ? "analytics"
                : "data",
            },
          );
          if (result.value.cacheable === false) return result.value.response;
          return new Response(result.value.body, {
            headers: {
              "Content-Type": result.value.type,
              "Cache-Control": "private, no-store",
              "X-OpenLearn-Cache": result.source,
            },
          });
        }
      }
      const response = await handler(request, context);
      if (
        response.ok &&
        request.method === "POST" &&
        /^\/api\/resources\/[^/]+\/activity$/.test(url.pathname)
      )
        await dataCache.invalidate("analytics");
      if (
        response.ok &&
        !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
        invalidatesReadCache(url.pathname)
      )
        await dataCache.invalidate();
      return response;
    } catch (error) {
      if (error instanceof ZodError)
        return Response.json(
          { error: error.issues[0]?.message || "Please check the form." },
          { status: 400 },
        );
      const status =
        error.status ||
        (error.code === "P2002"
          ? 409
          : error.code === "P2003"
            ? 409
            : error.code === "P2025"
              ? 404
              : error.code === "P2034"
                ? 409
                : 500);
      if (status >= 500)
        console.error("Platform request failed:", error.code || error.name);
      return Response.json(
        {
          error:
            status >= 500
              ? "The service is temporarily unavailable. Please try again."
              : error.code === "P2002"
                ? "This record already exists."
                : error.code === "P2003"
                  ? "This item is still in use."
                  : error.code === "P2025"
                    ? "This item no longer exists."
                    : error.code === "P2034"
                      ? "The data changed while saving. Please try again."
                      : error.message,
        },
        { status },
      );
    }
  };
}

export const privateJson = (data, init = {}) =>
  Response.json(data, {
    ...init,
    headers: { "Cache-Control": "private, no-store", ...init.headers },
  });
export const audit = (tx, user, action, entityType, entityId, detail) =>
  tx.auditLog.create({
    data: { actorId: user.id, action, entityType, entityId, detail },
  });
