import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clientIp, createRateLimiter, withRateLimit } from '../lib/server/rate-limit.mjs';
import * as checkRoute from '../app/api/check/route.js';
import * as protectRoute from '../app/api/protect/route.js';
import * as txRoute from '../app/api/tx/route.js';
import * as actionRoute from '../app/api/actions/protect/route.js';
import * as cardRoute from '../app/card/route.js';
import nextConfig from '../next.config.mjs';

const ORIGIN = 'https://covered.test';
const from = (ip, path, init = {}) => new Request(`${ORIGIN}${path}`, { ...init, headers: { 'x-forwarded-for': `${ip}, 10.0.0.1`, ...init.headers } });

test('the limiter allows the limit within a sliding minute, then refuses until the oldest hit leaves the window', () => {
  let t = 1_000_000;
  const check = createRateLimiter({ limit: 3, now: () => t });
  assert.deepEqual([check('a'), check('a'), check('a')].map(r => [r.ok, r.remaining]), [[true, 2], [true, 1], [true, 0]]);
  assert.deepEqual(check('a'), { ok: false, limit: 3, remaining: 0, retryAfter: 60 });
  t += 30_000;
  assert.equal(check('a').retryAfter, 30);
  t += 29_500;
  assert.deepEqual(check('a'), { ok: false, limit: 3, remaining: 0, retryAfter: 1 });
  t += 500; // the three hits are exactly a minute old: out of the window
  assert.deepEqual(check('a'), { ok: true, limit: 3, remaining: 2, retryAfter: 0 });
  // Refused requests are not counted, so a steady poller below the limit is never locked out.
  let polls = 0;
  const poll = createRateLimiter({ limit: 30, now: () => t });
  for (let i = 0; i < 300; i++, t += 2_000) polls += poll('poller').ok;
  assert.equal(polls, 300);
});

test('each IP has its own window, and the key store stays bounded', () => {
  let t = 0;
  const check = createRateLimiter({ limit: 1, now: () => t, maxKeys: 2 });
  assert.equal(check('203.0.113.1').ok, true);
  assert.equal(check('203.0.113.1').ok, false);
  assert.equal(check('203.0.113.2').ok, true);
  assert.equal(check('203.0.113.3').ok, true); // evicts the least recent key
  assert.equal(check('203.0.113.2').ok, false);
});

test('clientIp reads the first X-Forwarded-For entry, then X-Real-IP', () => {
  assert.equal(clientIp(new Request(ORIGIN, { headers: { 'x-forwarded-for': ' 198.51.100.7 , 10.0.0.1' } })), '198.51.100.7');
  assert.equal(clientIp(new Request(ORIGIN, { headers: { 'x-real-ip': '198.51.100.8' } })), '198.51.100.8');
  assert.equal(clientIp(new Request(ORIGIN)), 'unknown');
});

test('withRateLimit answers 429 with Retry-After and X-RateLimit-Remaining, without calling the handler', async () => {
  let t = 0;
  let calls = 0;
  const handler = withRateLimit(async () => { calls += 1; return Response.json({ ok: true }); }, { limit: 2, now: () => t, headers: { 'Access-Control-Allow-Origin': '*' } });
  const first = await handler(from('203.0.113.9', '/api/x'));
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('x-ratelimit-limit'), '2');
  assert.equal(first.headers.get('x-ratelimit-remaining'), '1');
  assert.equal((await handler(from('203.0.113.9', '/api/x'))).headers.get('x-ratelimit-remaining'), '0');
  t = 59_000;
  const refused = await handler(from('203.0.113.9', '/api/x'));
  assert.equal(refused.status, 429);
  assert.equal(refused.headers.get('retry-after'), '1');
  assert.equal(refused.headers.get('x-ratelimit-remaining'), '0');
  assert.equal(refused.headers.get('cache-control'), 'no-store');
  assert.equal(refused.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual(await refused.json(), { code: 'RATE_LIMITED', message: 'Too many requests. Try again in 1 second.' });
  assert.equal(calls, 2);
  assert.equal((await handler(from('203.0.113.10', '/api/x'))).status, 200);
});

// Each request below fails validation before any upstream call, so the routes answer offline.
async function limitOf(send, ip) {
  for (let n = 1; n <= 100; n++) {
    const res = await send(ip);
    if (res.status === 429) {
      assert.match(res.headers.get('retry-after') || '', /^[1-9]\d*$/);
      assert.equal(res.headers.get('x-ratelimit-remaining'), '0');
      assert.equal((await send('198.51.100.200')).status === 429, false, 'another IP is still served');
      return { allowed: n - 1, res };
    }
    assert.notEqual(res.headers.get('x-ratelimit-remaining'), null);
  }
  return { allowed: Infinity };
}

test('/api/check allows 20 a minute per IP; /api/protect, /api/tx and the Blink POST allow 30', async () => {
  assert.equal((await limitOf(ip => checkRoute.GET(from(ip, '/api/check?c=ARS')), '203.0.113.20')).allowed, 20);
  assert.equal((await limitOf(ip => protectRoute.POST(from(ip, '/api/protect', { method: 'POST', body: 'not json' })), '203.0.113.21')).allowed, 30);
  assert.equal((await limitOf(ip => txRoute.GET(from(ip, '/api/tx?sig=bad')), '203.0.113.22')).allowed, 30);
  const action = await limitOf(ip => actionRoute.POST(from(ip, '/api/actions/protect?currency=ARS&currency=EUR', { method: 'POST', body: '{}' })), '203.0.113.23');
  assert.equal(action.allowed, 30);
  assert.equal(action.res.headers.get('access-control-allow-origin'), '*');
  assert.equal(action.res.headers.get('x-action-version'), '2.3');
  // The Blink metadata and preflight make no upstream call and stay unlimited for Blink clients behind one proxy IP.
  for (let i = 0; i < 40; i++) {
    assert.equal((await actionRoute.GET(from('203.0.113.23', '/api/actions/protect'))).status, 200);
    assert.equal((await actionRoute.OPTIONS(from('203.0.113.23', '/api/actions/protect'))).status, 204);
  }
});

test('the CDN keeps / and /example for 5 minutes; /check and /api stay dynamic and uncached', async () => {
  const rules = await nextConfig.headers();
  assert.deepEqual(rules, ['/', '/example'].map(source => ({
    source, headers: [{ key: 'Vercel-CDN-Cache-Control', value: 'max-age=300, stale-while-revalidate=600' }],
  })));
  for (const page of ['../app/page.jsx', '../app/example/page.jsx', '../app/check/page.jsx']) {
    assert.match(readFileSync(new URL(page, import.meta.url), 'utf8'), /export const dynamic = 'force-dynamic';/, page);
  }
  const card = await cardRoute.GET(new Request(`${ORIGIN}/card?c=ARS&b=450000&d=2026-12-23&short=62000`));
  assert.equal(card.status, 200);
  assert.equal(card.headers.get('cache-control'), 'public, max-age=300, s-maxage=300, stale-while-revalidate=600');
});
