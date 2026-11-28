/**
 * A small fixed-window rate limiter for the auth routes.
 *
 * Staff sign-in and password recovery use per-account and per-address limits
 * to bound password guessing and recovery requests.
 *
 * Two limits, deliberately:
 *   per account   stops one account being ground down from many addresses.
 *   per address   stops one address spraying one password across many
 *                 accounts, which is what credential stuffing looks like and
 *                 which a per-account limit alone does not catch.
 *
 * Honest about the limits of this: the counters live in this process's memory.
 * That is correct for one Node server, and it resets on deploy. Running
 * several instances behind a load balancer would need a shared store - Redis,
 * or Postgres if the traffic is low - because each instance would otherwise
 * enforce its own share of the budget. For this deployment, in-process is the
 * right amount of machinery.
 */

/** windowMs is how long a window lasts; max is how many tries it allows. */
const buckets = new Map();

/** Stop the map growing without bound on a long-running server. */
const SWEEP_EVERY = 5 * 60 * 1000;
let lastSweep = Date.now();

function sweep(now) {
  if (now - lastSweep < SWEEP_EVERY) return;
  lastSweep = now;
  for (const [key, entry] of buckets) {
    if (entry.resetAt <= now) buckets.delete(key);
  }
}

/**
 * Count one attempt against `key`.
 *
 * Returns { allowed, remaining, retryAfter } where retryAfter is seconds.
 * Call it once per attempt - it is the counter, not a read-only check.
 */
export function hit(key, { max, windowMs }) {
  const now = Date.now();
  sweep(now);

  const entry = buckets.get(key);

  if (!entry || entry.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: max - 1, retryAfter: 0 };
  }

  entry.count += 1;

  if (entry.count > max) {
    return {
      allowed: false,
      remaining: 0,
      retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  return { allowed: true, remaining: max - entry.count, retryAfter: 0 };
}

/** Clear a key. Used after a successful sign-in, so one typo costs nothing. */
export function reset(key) {
  buckets.delete(key);
}

/**
 * Best-effort client address.
 *
 * Behind Render's proxy the socket address is the proxy, so x-forwarded-for is
 * what identifies the client. The header is client-controllable in principle,
 * so this is a rate-limiting signal only - never an authentication one.
 */
export function clientAddress(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

/** A 429 with the header clients and proxies actually read. */
export function tooManyAttempts(retryAfter, message) {
  return Response.json(
    {
      error:
        message || `Too many attempts. Try again in ${retryAfter} seconds.`,
    },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}
