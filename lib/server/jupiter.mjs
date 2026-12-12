// Jupiter's Swap API. The keyless lite host is being retired; the main host serves quotes and swaps, with an optional
// key for higher limits. JUPITER_API_BASE overrides the host (a trailing slash is dropped).
export const JUPITER_BASE = (process.env.JUPITER_API_BASE?.trim() || 'https://api.jup.ag/swap/v1').replace(/\/+$/, '');

/** Request headers for Jupiter, with the server-side key only when JUPITER_API_KEY is set. */
export function jupiterHeaders(extra = {}) {
  const key = process.env.JUPITER_API_KEY?.trim();
  return key ? { ...extra, 'x-api-key': key } : { ...extra };
}
