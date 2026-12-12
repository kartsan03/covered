// Per-IP sliding-window rate limit for the /api routes that call Solana, Jupiter or CoinGecko.
// Counts live in this server instance's memory, so each instance limits on its own: enough to stop one client from
// hammering the upstream APIs without a shared store. Only allowed requests are counted, so a client polling at a
// steady pace under the limit (the 2 s transaction poll, the 5 s balance poll) is never refused.

export const WINDOW_MS = 60_000;

/** The caller's IP: the first X-Forwarded-For entry (Vercel sets this header itself), then X-Real-IP. */
export function clientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0].trim();
  return forwarded || request.headers.get('x-real-ip')?.trim() || 'unknown';
}

/** check(key) -> { ok, limit, remaining, retryAfter }, retryAfter in whole seconds (0 when allowed). */
export function createRateLimiter({ limit, windowMs = WINDOW_MS, now = () => Date.now(), maxKeys = 5_000 }) {
  const hits = new Map(); // key -> times of allowed requests still in the window, oldest first; least recent key first
  return function check(key) {
    const t = now();
    const times = (hits.get(key) || []).filter(at => at > t - windowMs);
    hits.delete(key);
    if (times.length >= limit) {
      hits.set(key, times);
      return { ok: false, limit, remaining: 0, retryAfter: Math.max(1, Math.ceil((times[0] + windowMs - t) / 1000)) };
    }
    times.push(t);
    hits.set(key, times);
    if (hits.size > maxKeys) hits.delete(hits.keys().next().value);
    return { ok: true, limit, remaining: limit - times.length, retryAfter: 0 };
  };
}

/** Wrap a route handler: over the limit it answers 429 with Retry-After; every answer carries X-RateLimit-Remaining.
 * `headers` go on the 429 too (the Blink route needs its CORS headers there). */
export function withRateLimit(handler, { limit, windowMs, now, headers = {} }) {
  const check = createRateLimiter({ limit, windowMs, now });
  return async (request, context) => {
    const result = check(clientIp(request));
    const counts = { 'X-RateLimit-Limit': String(limit), 'X-RateLimit-Remaining': String(result.remaining) };
    if (!result.ok) {
      const wait = result.retryAfter === 1 ? '1 second' : `${result.retryAfter} seconds`;
      return Response.json({ code: 'RATE_LIMITED', message: `Too many requests. Try again in ${wait}.` }, {
        status: 429,
        headers: { ...headers, ...counts, 'Cache-Control': 'no-store', 'Retry-After': String(result.retryAfter) },
      });
    }
    const response = await handler(request, context);
    for (const [name, value] of Object.entries(counts)) response.headers.set(name, value);
    return response;
  };
}
