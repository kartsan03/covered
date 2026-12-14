// A Node import keeps request-time credentials out of browser bundles.
import { setTimeout as wait } from 'node:timers/promises';
import { CheckError, noApiKey, unavailable } from '../engine/errors.mjs';

export const API_BASE = 'https://pro-api.coingecko.com/api/v3';
const memory = new Map();
const LIMIT = 500;
// Spot prices, tickers and token prices change by the minute: 5 minutes. Price histories: until the next UTC midnight.
const LIVE = /^\/simple\/price$|\/tickers$|^\/onchain\/simple\//;
const LIVE_TTL = 5 * 60_000;
// The key's quota is shared with two other projects: one server instance never sends more than this many calls a minute.
export const CALLS_PER_MINUTE = 120;
// Per-attempt deadlines. A wallet's balances get 20 s first (a big wallet took over 10 s cold, 12-02), every other call
// 10 s, and the one retry 8 s. A client made with a `deadline` (an /api/check request's one budget, CHECK_SERVER_BUDGET_MS
// in lib/server/protect-swap.mjs) gives each attempt only what is left of it and starts none once it has passed, so five
// pages of balances and every call after them end before the browser stops waiting (CHECK_REQUEST_TIMEOUT_MS).
export const BALANCE_TIMEOUT_MS = 20_000;
export const CALL_TIMEOUT_MS = 10_000;
export const RETRY_TIMEOUT_MS = 8_000;
const windows = new WeakMap(); // one call window per cache, i.e. per server instance in production

export function createClient({
  fetchImpl = globalThis.fetch,
  getApiKey = () => process.env.COINGECKO_API_KEY,
  now = () => Date.now(),
  cache = memory,
  retryWait = () => wait(100),
  callsPerMinute = CALLS_PER_MINUTE,
  deadline = Infinity,
} = {}) {
  const stats = { calls: 0, historyCalls: 0, balanceCalls: 0 };
  if (!windows.has(cache)) windows.set(cache, []);
  const recent = windows.get(cache);
  async function get(path, query = {}, { balances = false, fresh = false } = {}) {
    try {
      if (!path.startsWith('/') || path.includes('?') || Object.keys(query).some(k => /key/i.test(k))) throw unavailable();
      const params = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]));
      params.sort();
      const resource = `${path}?${params}`;
      const time = Number(now());
      const live = LIVE.test(path);
      const key = `${resource}|${balances ? 'balances' : live ? 'live' : new Date(time).toISOString().slice(0, 10)}`;
      const hit = cache.get(key);
      if (!(balances && fresh) && hit?.expires > time) return structuredClone(await hit.value);
      let why = 'no key';
      const value = (async () => {
        const apiKey = getApiKey();
        if (typeof apiKey !== 'string' || !apiKey) throw noApiKey();
        for (let attempt = 0; attempt < 2; attempt++) {
          const t = Number(now());
          const left = deadline - t;
          if (!(left > 0)) { why = 'deadline'; throw unavailable(); }
          while (recent.length && t - recent[0] >= 60_000) recent.shift();
          if (recent.length >= callsPerMinute) { why = 'call ceiling'; throw unavailable(); }
          recent.push(t);
          stats.calls++;
          if (balances) stats.balanceCalls++;
          if (/market_chart|\/ohlcv\//.test(path)) stats.historyCalls++;
          let response;
          try {
            // On-chain endpoints sometimes take 6-10 s or hang; a big wallet's balances took over 10 s cold (12-02).
            // One retry after a thrown error (timeout, network).
            response = await fetchImpl(`${API_BASE}${resource}`, {
              headers: { 'x-cg-pro-api-key': apiKey, accept: 'application/json' },
              cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(Math.max(1, Math.min(left, attempt ? RETRY_TIMEOUT_MS : balances ? BALANCE_TIMEOUT_MS : CALL_TIMEOUT_MS))),
            });
          } catch (error) {
            why = error?.name || 'fetch error';
            if (attempt) throw error;
            await retryWait();
            continue;
          }
          if (!response.ok) {
            why = `HTTP ${response.status}`;
            if (!attempt && (response.status === 429 || (response.status >= 500 && response.status < 600))) {
              await retryWait();
              continue;
            }
            throw unavailable();
          }
          why = 'bad body';
          const body = await response.json();
          if (!body || typeof body !== 'object' || JSON.stringify(body).includes(apiKey)) throw unavailable();
          return body;
        }
        throw unavailable();
      })().catch(error => {
        // One line per failed call: the path with addresses masked, the reason; never the key, query or a wallet.
        console.warn(`coingecko ${path.replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, ':addr')} failed: ${why}`);
        throw error;
      });
      const entry = { expires: balances ? time + 60_000 : live ? time + LIVE_TTL
        : Date.parse(new Date(time).toISOString().slice(0, 10)) + 86_400_000, value };
      cache.delete(key);
      cache.set(key, entry);
      // A wallet's balances leave memory after 60 s, not just stop being served.
      if (balances) setTimeout(() => { if (cache.get(key) === entry) cache.delete(key); }, 60_000).unref?.();
      while (cache.size > LIMIT) cache.delete(cache.keys().next().value);
      try {
        return structuredClone(await value);
      } catch (error) {
        if (cache.get(key) === entry) cache.delete(key);
        if (error instanceof CheckError && error.code === 'no_api_key') throw error;
        throw unavailable();
      }
    } catch (error) {
      if (error instanceof CheckError && error.code === 'no_api_key') throw error;
      throw unavailable();
    }
  }
  return { get, stats };
}
