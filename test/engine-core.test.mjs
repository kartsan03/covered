import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient, API_BASE } from '../lib/server/coingecko.mjs';
import { CheckError, runCheck, getRate, getSamples, getSavings } from '../lib/server/check.mjs';
import { CURRENCIES, SOL, TARGETS } from '../lib/currencies.mjs';
import { DAY, utcDay, midnight, isPublicKey, validateInput } from '../lib/engine/time.mjs';
import { saleCap } from '../lib/engine/value.mjs';
import { selectRate, median, loadRate } from '../lib/engine/rates.mjs';
import { normalizeBalance, loadBalances, loadStatedHoldings, loadTokenPrices, TOKENS } from '../lib/engine/holdings.mjs';
import { parseChart, parseOhlcv, loadHistory, divideSeries } from '../lib/engine/history.mjs';
import { prepareHoldings, applyHistory, evaluate, replay } from '../lib/engine/replay.mjs';
import { maxOutput, solForOutput, sizeProtect, KEEP_SOL, MARGIN } from '../lib/engine/protect.mjs';
import { changes, buildSavings } from '../lib/engine/savings.mjs';
import { createFixtureFetch } from '../scripts/fixture-fetch.mjs';
import { SAMPLES, sampleInput } from '../lib/samples.mjs';
import { buildCheckSubmission, validateCheckParams } from '../lib/ui/check-input.mjs';
import { formatMoney } from '../lib/ui/format.mjs';

const source = 'synthetic: invented values, not market data';
const NOW = Date.parse('2026-06-01T12:00:00Z');
const SECRET = 'SENTINEL-ONLY-TEST-CG-KEY-93829';
const load = async name => JSON.parse(await readFile(new URL(`../data/fixtures/${name}.json`, import.meta.url), 'utf8'));
const [balanceFixture, tickerFixture, chartFixture, ohlcvFixture, priceFixture, example] = await Promise.all([
  'synthetic-balances', 'synthetic-tickers', 'synthetic-chart', 'synthetic-ohlcv', 'synthetic-token-price', 'answer-example',
].map(load));
const approx = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
const ok = body => new Response(JSON.stringify(body), { status: 200 });
const error503 = error => {
  assert.ok(error instanceof CheckError);
  assert.equal(error.code, 'data_unavailable');
  assert.equal(error.status, 503);
  assert.ok(!String(error.stack).includes(SECRET));
  assert.ok(!String(error.message).includes('https:'));
  return true;
};
const ticker = (last = 100, extra = {}) => ({ source, base: 'USDT', target: 'ARS', market: { identifier: 'binance', name: 'Binance' },
  last, converted_last: { usd: 1 }, is_anomaly: false, is_stale: false, last_traded_at: new Date(NOW - 1000).toISOString(), ...extra });
const reference = { 'usd-coin': { usd: 1, ars: 100, ngn: 1500, eur: 0.9 }, tether: { usd: 1 } };
const rawBalance = extra => ({ ...structuredClone(balanceFixture.body.data.attributes.balances[0]), ...extra });
const input = extra => ({ currency: 'ARS', bill: 75_000, dueDate: '2026-06-22', wallet: SOL.nativeAddress, ...extra });
const stated = extra => input({ wallet: undefined, holdings: [{ mint: SOL.mint, amount: 10 }, { mint: TARGETS.USDC.mint, amount: 100 }], sampleId: 'test', ...extra });
const series = (fn, days = 365) => new Map(Array.from({ length: days }, (_, i) => [utcDay(midnight(NOW) - (days - 1 - i) * DAY), fn(i)]));
const chart = values => ({ source, prices: [...values].map(([d, p]) => [Date.parse(d), p]).concat([[NOW, 999999]]), market_caps: [], total_volumes: [] });
function fake(options = {}) {
  const requests = [];
  const balances = structuredClone(options.balances || balanceFixture.body);
  const usdcSeries = options.usdcSeries || (() => 1);
  const usd = series(usdcSeries);
  const fetchImpl = async (raw, init) => {
    const u = new URL(raw), path = u.pathname.replace('/api/v3', '');
    requests.push({ path, query: Object.fromEntries(u.searchParams), init });
    assert.equal(u.origin, 'https://pro-api.coingecko.com');
    assert.equal(init.headers['x-cg-pro-api-key'], SECRET);
    assert.ok(!raw.includes(SECRET));
    if (options.handler) {
      const answer = await options.handler(path, u, requests.length);
      if (answer !== undefined) return answer;
    }
    if (path.includes('/balances')) return ok(balances);
    if (path === '/simple/price') return ok({ 'usd-coin': Object.fromEntries([['usd', 1], ...CURRENCIES.map(c => [c.vs, c.code === 'USD' ? 1 : c.code === 'EUR' ? 0.9 : 100])]), tether: { usd: 1 } });
    if (path.endsWith('/tickers')) return ok({ tickers: path.includes('/tether/') ? tickerFixture.body.tickers : [] });
    if (path.includes('/token_price/')) return ok(priceFixture.body);
    if (path.includes('/market_chart')) {
      const id = path.split('/')[2], vs = u.searchParams.get('vs_currency');
      const prices = id === 'usd-coin' ? (vs === 'usd' ? usd : series(i => usdcSeries(i) * (vs === 'eur' ? 0.9 : 100)))
        : id === 'euro-coin' ? series(options.eurcSeries || (() => 1.1))
        : series(options.assetSeries || (i => i < 180 ? 100 : 50));
      return ok(chart(prices));
    }
    if (path.includes('/ohlcv/')) return ok({ data: { attributes: { ohlcv_list: [] } } });
    throw new Error('Unmapped synthetic request');
  };
  const client = createClient({ fetchImpl, getApiKey: () => SECRET, now: () => NOW, cache: new Map(), retryWait: async () => {} });
  return { client, requests, deps: { client, now: () => NOW }, fetchImpl };
}

// Address and UTC date validation.
test('currency table has 45 unique sorted codes and the measured local exchange filters', () => {
  const codes = CURRENCIES.map(c => c.code);
  assert.equal(codes.length, 45);
  assert.equal(new Set(codes).size, 45);
  assert.deepEqual(codes, [...codes].sort());
  assert.equal(codes.join(' '), 'AED ARS AUD BDT BHD BMD BRL CAD CHF CLP CNY CZK DKK EUR GBP GEL HKD HUF IDR ILS INR JPY KRW KWD LKR MMK MXN MYR NGN NOK NZD PHP PKR PLN RUB SAR SEK SGD THB TRY TWD UAH USD VND ZAR');
  for (const c of CURRENCIES) {
    assert.equal(c.vs, c.code.toLowerCase());
    assert.equal(c.target, c.code === 'EUR' ? 'EURC' : 'USDC');
    assert.ok(c.name.length > 0);
  }
  assert.deepEqual(CURRENCIES.find(c => c.code === 'KRW').exchanges, ['upbit', 'korbit', 'coinone']);
  assert.deepEqual(CURRENCIES.find(c => c.code === 'UAH').exchanges, ['whitebit']);
  assert.deepEqual(CURRENCIES.find(c => c.code === 'NGN').exchanges, ['luno']);
  const original = new Set(['ARS', 'BRL', 'EUR', 'IDR', 'INR', 'MXN', 'NGN', 'PHP', 'THB', 'TRY']);
  for (const c of CURRENCIES.filter(c => !original.has(c.code) && !['KRW', 'UAH'].includes(c.code))) assert.deepEqual(c.exchanges, []);
});

for (const [name, value, valid] of [
  ['native zero bytes', SOL.nativeAddress, true], ['wrapped SOL', SOL.mint, true], ['USDC', TARGETS.USDC.mint, true],
  ['EURC', TARGETS.EURC.mint, true], ['short string', '111', false], ['too many zero bytes', '1'.repeat(33), false],
  ['forbidden base58 zero', '0'.repeat(32), false], ['wrong decoded length', '2'.repeat(32), false],
  ['non-string', null, false], ['whitespace', SOL.mint + ' ', false],
]) test(`public key: ${name}`, () => assert.equal(isPublicKey(value), valid));
for (const [date, days, window] of [
  ['2026-06-01', 1, 7], ['2026-06-02', 1, 7], ['2026-06-07', 6, 7], ['2026-06-08', 7, 7],
  ['2026-06-15', 14, 14], ['2026-06-22', 21, 21], ['2026-07-01', 30, 30], ['2026-07-02', 31, 30], ['2027-06-01', 365, 30],
]) test(`due date ${date}: UTC days ${days}, window ${window}`, () => {
  const result = validateInput(input({ dueDate: date }), NOW);
  assert.equal(result.daysUntilDue, days); assert.equal(result.window, window);
});
for (const date of ['2026-05-31', '2027-06-02', '2026-02-30', '2026-6-02', '2026-06-02T00:00:00Z', '', null]) {
  test(`invalid due date ${String(date)}`, () => assert.throws(() => validateInput(input({ dueDate: date }), NOW), e => e.code === 'invalid_date'));
}
for (const bill of [0, -1, Infinity, NaN, '100']) test(`invalid bill ${String(bill)}`, () => {
  assert.throws(() => validateInput(input({ bill }), NOW), e => e.code === 'invalid_bill');
});
test('today uses UTC midnight, independent of clock hour', () => {
  assert.equal(validateInput(input({ dueDate: '2026-06-02' }), Date.parse('2026-06-01T23:59:59Z')).daysUntilDue, 1);
});
test('rejects unknown currency', () => assert.throws(() => validateInput(input({ currency: 'XYZ' }), NOW), e => e.code === 'invalid_currency'));
test('requires wallet XOR holdings', () => assert.throws(() => validateInput(input({ holdings: [] }), NOW), e => e.code === 'invalid_wallet'));
test('requires an input source', () => assert.throws(() => validateInput(input({ wallet: undefined }), NOW), e => e.code === 'invalid_wallet'));
for (const holdings of [[{ mint: 'bad', amount: 1 }], [{ mint: SOL.mint, amount: -1 }], [{ mint: SOL.mint, amount: Infinity }], {}]) {
  test(`rejects invalid stated holdings ${JSON.stringify(holdings)}`, () => assert.throws(() => validateInput(stated({ holdings }), NOW), e => e.code === 'invalid_holdings'));
}

// HTTP behavior and daily / balance cache boundaries.
test('client sends key only in the header and a ten-second abort signal', async () => {
  const before = Date.now();
  const client = createClient({ fetchImpl: async (url, init) => {
    assert.equal(init.headers['x-cg-pro-api-key'], SECRET); assert.ok(!url.includes(SECRET));
    assert.ok(init.signal instanceof AbortSignal); assert.equal(init.signal.aborted, false);
    assert.equal(init.cache, 'no-store'); assert.equal(init.redirect, 'error'); return ok({ source });
  }, getApiKey: () => SECRET, cache: new Map() });
  await client.get('/test', { z: 2, a: 1 });
  assert.ok(Date.now() - before < 1000); assert.equal(client.stats.calls, 1);
});
for (const status of [429, 500, 502, 503]) test(`client retries ${status} exactly once`, async () => {
  let calls = 0, waits = 0;
  const client = createClient({ fetchImpl: async () => ++calls === 1 ? new Response('private upstream', { status }) : ok({ source }),
    getApiKey: () => SECRET, cache: new Map(), retryWait: async () => { waits++; } });
  await client.get('/test'); assert.equal(calls, 2); assert.equal(waits, 1);
});
for (const name of ['TimeoutError', 'TypeError']) test(`client retries a ${name} once`, async () => {
  let calls = 0, waits = 0;
  const client = createClient({ fetchImpl: async () => { if (++calls === 1) throw new DOMException('slow', name); return ok({ source }); },
    getApiKey: () => SECRET, cache: new Map(), retryWait: async () => { waits++; } });
  await client.get('/test'); assert.equal(calls, 2); assert.equal(waits, 1);
});
for (const status of [400, 401, 403, 404]) test(`client does not retry ${status} and hides upstream`, async () => {
  const client = createClient({ fetchImpl: async () => new Response(SECRET, { status }), getApiKey: () => SECRET, cache: new Map() });
  await assert.rejects(client.get('/test'), error503); assert.equal(client.stats.calls, 1);
});
test('retry failure is a plain 503 without key, URL, upstream text or cause', async () => {
  const client = createClient({ fetchImpl: async () => new Response(SECRET, { status: 500 }), getApiKey: () => SECRET, cache: new Map(), retryWait: async () => {} });
  await assert.rejects(client.get('/test'), e => { error503(e); assert.equal(e.cause, undefined); assert.ok(!e.message.includes('upstream')); return true; });
  assert.equal(client.stats.calls, 2);
});
for (const [name, fetchImpl] of [
  ['network error', async () => { throw new Error(SECRET); }],
  ['JSON parse error', async () => new Response(SECRET)],
  ['null body', async () => ok(null)],
  ['timeout', async () => { throw new DOMException(SECRET, 'TimeoutError'); }],
]) test(`client sanitizes ${name}`, async () => {
  await assert.rejects(createClient({ fetchImpl, getApiKey: () => SECRET, cache: new Map() }).get('/test'), error503);
});
test('missing key never fetches', async () => {
  let calls = 0;
  const c = createClient({ fetchImpl: async () => { calls++; }, getApiKey: () => '', cache: new Map() });
  await assert.rejects(c.get('/test'), e => e instanceof CheckError && e.code === 'no_api_key' && e.status === 503); assert.equal(calls, 0);
});
test('key lookup failure is sanitized', async () => {
  const c = createClient({ getApiKey: () => { throw new Error(SECRET); }, cache: new Map() });
  await assert.rejects(c.get('/test'), error503);
});
test('daily cache canonicalizes query ordering and returns independent clones', async () => {
  const cache = new Map(); let calls = 0;
  const c = createClient({ fetchImpl: async () => { calls++; return ok({ nested: { n: 1 } }); }, getApiKey: () => SECRET, now: () => NOW, cache });
  (await c.get('/test', { b: 2, a: 1 })).nested.n = 9;
  assert.equal((await c.get('/test', { a: 1, b: 2 })).nested.n, 1); assert.equal(calls, 1);
  assert.ok(!JSON.stringify([...cache.keys()]).includes(SECRET));
});
test('daily cache crosses UTC midnight exactly', async () => {
  let time = midnight(NOW) + DAY - 1;
  const c = createClient({ fetchImpl: async () => ok({ source }), getApiKey: () => SECRET, now: () => time, cache: new Map() });
  await c.get('/test'); await c.get('/test'); assert.equal(c.stats.calls, 1);
  time++; await c.get('/test'); assert.equal(c.stats.calls, 2);
});
test('balances expire at 60 seconds, not before', async () => {
  let time = NOW;
  const c = createClient({ fetchImpl: async () => ok({ source }), getApiKey: () => SECRET, now: () => time, cache: new Map() });
  await c.get('/balances', {}, { balances: true }); time += 59999;
  await c.get('/balances', {}, { balances: true }); assert.equal(c.stats.calls, 1);
  time++; await c.get('/balances', {}, { balances: true }); assert.equal(c.stats.calls, 2);
});
for (const path of ['/simple/price', '/coins/tether/tickers', '/onchain/simple/networks/solana/token_price/x']) {
  test(`live prices expire after 5 minutes, not daily: ${path}`, async () => {
    let time = NOW;
    const c = createClient({ fetchImpl: async () => ok({ source }), getApiKey: () => SECRET, now: () => time, cache: new Map() });
    await c.get(path); time += 5 * 60_000 - 1; await c.get(path); assert.equal(c.stats.calls, 1);
    time++; await c.get(path); assert.equal(c.stats.calls, 2);
  });
}
test('a cached ticker cannot outlive its 6-hour freshness rule', async () => {
  let time = NOW;
  const c = createClient({ fetchImpl: async () => ok({ tickers: [] }), getApiKey: () => SECRET, now: () => time, cache: new Map() });
  await c.get('/coins/tether/tickers', { page: 1 }); time += 6 * 3_600_000; await c.get('/coins/tether/tickers', { page: 1 });
  assert.equal(c.stats.calls, 2);
});
test('fresh skips balances and preserves daily history cache', async () => {
  const c = createClient({ fetchImpl: async () => ok({ source }), getApiKey: () => SECRET, now: () => NOW, cache: new Map() });
  await c.get('/balances', {}, { balances: true }); await c.get('/market_chart');
  await c.get('/balances', {}, { balances: true, fresh: true }); await c.get('/market_chart', {}, { fresh: true });
  assert.equal(c.stats.calls, 3); assert.equal(c.stats.historyCalls, 1); assert.equal(c.stats.balanceCalls, 2);
});
test('a wallet balance lookup leaves server memory after 60 seconds; daily history stays', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const cache = new Map();
  const c = createClient({ fetchImpl: async () => ok({ source }), getApiKey: () => SECRET, now: () => NOW, cache });
  await c.get('/balances', {}, { balances: true }); await c.get('/market_chart');
  assert.equal(cache.size, 2);
  t.mock.timers.tick(59_999); assert.equal(cache.size, 2);
  t.mock.timers.tick(1);
  assert.deepEqual([...cache.keys()].map(k => k.split('?')[0]), ['/market_chart']);
});
test('one instance stops at its per-minute call ceiling with a plain 503, then recovers', async () => {
  let time = NOW + 10 * DAY; // a clock no other test shares
  const c = createClient({ fetchImpl: async () => ok({ source }), getApiKey: () => SECRET, now: () => time, cache: new Map(), callsPerMinute: 3 });
  for (let i = 0; i < 3; i++) await c.get(`/limit/${i}`);
  await assert.rejects(c.get('/limit/3'), error503);
  time += 60_000; await c.get('/limit/4'); assert.equal(c.stats.calls, 4);
});
test('cache evicts oldest entries at 500', async () => {
  const cache = new Map();
  const c = createClient({ fetchImpl: async () => ok({ source }), getApiKey: () => SECRET, now: () => NOW, cache, callsPerMinute: Infinity });
  for (let i = 0; i < 501; i++) await c.get(`/test/${i}`);
  assert.equal(cache.size, 500); await c.get('/test/0'); assert.equal(c.stats.calls, 502);
});
test('parallel identical requests share a cached in-flight promise', async () => {
  const c = createClient({ fetchImpl: async () => ok({ source }), getApiKey: () => SECRET, now: () => NOW, cache: new Map() });
  await Promise.all([c.get('/test'), c.get('/test'), c.get('/test')]); assert.equal(c.stats.calls, 1);
});
test('failed responses are evicted so later requests can recover', async () => {
  let n = 0;
  const c = createClient({ fetchImpl: async () => ++n === 1 ? new Response('', { status: 400 }) : ok({ source }), getApiKey: () => SECRET, cache: new Map() });
  await assert.rejects(c.get('/test'), error503); await c.get('/test'); assert.equal(n, 2);
});
test('key lookup is at request time, including rotation after expiry', async () => {
  let key = 'first', time = NOW; const sent = [];
  const c = createClient({ fetchImpl: async (_, init) => { sent.push(init.headers['x-cg-pro-api-key']); return ok({ source }); }, getApiKey: () => key, now: () => time, cache: new Map() });
  await c.get('/test'); key = 'second'; time += DAY; await c.get('/test'); assert.deepEqual(sent, ['first', 'second']);
});
test('query-string credentials are rejected before fetching', async () => {
  const c = createClient({ fetchImpl: async () => { assert.fail('must not fetch'); }, getApiKey: () => SECRET, cache: new Map() });
  await assert.rejects(c.get('/test', { x_cg_pro_api_key: SECRET }), error503);
});

// Rate filtering, normalization and fallback.
for (const [values, expected] of [[[3, 1, 2], 2], [[1, 9], 5], [[7], 7], [[], null]]) {
  test(`median ${JSON.stringify(values)}`, () => assert.equal(median(values), expected));
}
test('rate is the median of normalized local tickers', () => {
  const tickers = [ticker(100), ticker(110, { market: { identifier: 'bitso', name: 'Bitso' } }), ticker(120, { base: 'USDC' })];
  assert.equal(selectRate('ARS', tickers, reference, NOW).usdToLocal, 110);
});
test('normalizes each ticker by its own base coin USD price rather than assuming a peg', () => {
  const prices = { 'usd-coin': { usd: 1.05, ars: 105 }, tether: { usd: 0.98 } };
  approx(selectRate('ARS', [ticker(105, { base: 'USDC' })], prices, NOW).usdToLocal, 100);
  approx(selectRate('ARS', [ticker(98)], prices, NOW).usdToLocal, 100);
});
test('converted_last.usd is ignored: it is converted at the reference rate', () => {
  approx(selectRate('ARS', [ticker(110, { converted_last: { usd: 1.1 } })], reference, NOW).usdToLocal, 110);
});
for (const [name, extra, reason, prices] of [
  ['anomaly', { is_anomaly: true }, 'flagged as an outlier by CoinGecko'],
  ['stale', { is_stale: true }, 'marked stale'],
  ['old trade', { last_traded_at: new Date(NOW - 6 * 3600000 - 1).toISOString() }, 'no trade in the last 6 hours'],
  ['missing trade time', { last_traded_at: null }, 'no trade in the last 6 hours'],
  ['future trade', { last_traded_at: new Date(NOW + 1000).toISOString() }, 'no trade in the last 6 hours'],
  ['zero price', { last: 0 }, 'no usable price'],
  ['unknown base price', { base: 'USDT' }, 'no usable price', { 'usd-coin': { usd: 1, ars: 100 } }],
  ['absent flags', { is_stale: undefined }, 'no usable price'],
]) test(`rate drops ${name} with a plain reason`, () => {
  const r = selectRate('ARS', [ticker(105, extra)], prices || reference, NOW);
  assert.equal(r.dropped[0].reason, reason); assert.equal(r.source, 'reference');
});
test('trade exactly six hours old is retained', () => assert.equal(selectRate('ARS', [ticker(100, { last_traded_at: new Date(NOW - 6 * 3600000).toISOString() })], reference, NOW).source, 'local'));
for (const extra of [{ target: 'USD' }, { base: 'BTC' }, { market: { identifier: 'other' } }]) test(`ignores unrelated ticker ${JSON.stringify(extra)}`, () => {
  const r = selectRate('ARS', [ticker(100, extra)], reference, NOW); assert.equal(r.exchanges.length, 0); assert.equal(r.dropped.length, 0);
});
for (const code of ['NGN', 'EUR']) test(`${code} falls back to the normalized reference`, () => {
  const prices = { 'usd-coin': { usd: 0.5, ngn: 750, eur: 0.45 } };
  const r = selectRate(code, [ticker()], prices, NOW); assert.equal(r.source, 'reference'); assert.equal(r.gapPct, 0);
  assert.equal(r.usdToLocal, code === 'NGN' ? 1500 : 0.9);
});
test('gapPct is local versus reference in percent', () => approx(selectRate('ARS', [ticker(107.4)], reference, NOW).gapPct, 7.4));
test('reference normalizes usd-coin itself by its USD price', () => approx(selectRate('ARS', [], { 'usd-coin': { usd: 0.8, ars: 80 } }, NOW).reference, 100));
test('every eligible ticker contributes to the requested median', () => {
  const a = ticker(100), b = ticker(200, { market: { identifier: 'bitso' } });
  assert.equal(selectRate('ARS', [a, a, b], reference, NOW).usdToLocal, 100);
});
test('missing reference produces a plain data error', () => assert.throws(() => selectRate('ARS', [], {}, NOW), error503));
test('GBP rate fetch skips ticker endpoints with an empty exchange filter', async () => {
  const f = fake(); await getRate('GBP', f.deps); assert.equal(f.requests.length, 1); assert.equal(f.requests[0].path, '/simple/price');
});
test('KRW and NGN use fresh local stablecoin tickers from their configured exchanges', async () => {
  const prices = { 'usd-coin': { usd: 1, krw: 1325, ngn: 1355 }, tether: { usd: 1 } };
  const krw = selectRate('KRW', ['upbit', 'korbit', 'coinone'].map((id, i) => ticker([1374, 1371, 1370][i], {
    target: 'KRW', market: { identifier: id, name: id }, base: i === 1 ? 'USDC' : 'USDT',
  })), prices, NOW);
  assert.equal(krw.source, 'local'); assert.equal(krw.usdToLocal, 1371); assert.equal(krw.exchanges.length, 3);
  const ngn = selectRate('NGN', [ticker(1438, { target: 'NGN', market: { identifier: 'luno', name: 'Luno' } })], prices, NOW);
  assert.equal(ngn.source, 'local'); assert.equal(ngn.usdToLocal, 1438); assert.equal(ngn.exchanges[0].id, 'luno');
  const f = fake(); await getRate('NGN', f.deps);
  assert.deepEqual(f.requests.filter(r => r.path.endsWith('/tickers')).map(r => r.query.exchange_ids), ['luno', 'luno']);
});
test('rate fetch uses each currency exchange list and pages past 100', async () => {
  const requested = [];
  const client = { get: async (path, params) => {
    requested.push({ path, params });
    if (path === '/simple/price') return reference;
    return { tickers: params.page === 1 ? Array.from({ length: 100 }, () => ticker()) : [ticker(120, { base: 'USDC' })] };
  } };
  await loadRate('ARS', client, NOW);
  assert.equal(requested.length, 5); assert.equal(requested[1].params.exchange_ids, 'binance,bitso');
  assert.deepEqual(requested.filter(r => r.params.page).map(r => r.params.page), [1, 2, 1, 2]);
});

// Identical sale cap for every token.
for (const [amount, price, reserve] of [[10, 2, 100], [100, 1, 1000], [0.02, 100, 10], [1e6, 0.001, 100], [0, 100, 1000]]) {
  test(`sale cap formula: ${amount} at ${price}, reserve ${reserve}`, () => {
    const v = amount * price, q = reserve / 2, result = saleCap(amount, price, reserve);
    approx(result.couldSellUsd, v * q / (q + v)); approx(result.impactPct, v / (q + v) * 100);
    assert.equal(result.reason, null);
  });
}
for (const reserve of [null, 0, -1, NaN]) test(`no pool with reserve ${String(reserve)}`, () => {
  const cap = saleCap(10, 2, reserve); assert.equal(cap.couldSellUsd, 0); assert.equal(cap.reason, 'no market to sell into: counted as zero');
});
for (const price of [null, 0, -1, NaN]) test(`no price with price ${String(price)}`, () => {
  const cap = saleCap(10, price, 100); assert.equal(cap.couldSellUsd, 0); assert.equal(cap.reason, 'no price on CoinGecko: counted as zero');
});
test('large positions never return more than half the reported reserve', () => assert.ok(saleCap(1e12, 1, 100).couldSellUsd < 50));

// Balances, mint identity, paging and sample pricing.
test('native SOL becomes wSOL mint with SOL metadata', () => {
  const h = normalizeBalance(rawBalance({ symbol: 'wrong', name: 'wrong', coingecko_coin_id: null }));
  assert.equal(h.mint, SOL.mint); assert.equal(h.symbol, 'SOL'); assert.equal(h.coinId, 'solana');
});
test('null balance uses raw amount and decimals', () => assert.equal(normalizeBalance(rawBalance({ balance: null, balance_raw: '1234567890' })).amount, 1.23456789));
test('balance zero is not replaced by balance_raw', () => assert.equal(normalizeBalance(rawBalance({ balance: '0' })).amount, 0));
test('missing price remains null rather than a made-up zero price', () => assert.equal(normalizeBalance(rawBalance({ price_usd: null })).priceUsd, null));
test('malformed amount rejects the balances response', () => assert.throws(() => normalizeBalance(rawBalance({ balance: null, balance_raw: 'bad' })), error503));
test('duplicate symbols remain separate holdings keyed by mint', async () => {
  const body = structuredClone(balanceFixture.body);
  body.data.attributes.balances[1].symbol = 'SOL';
  const f = fake({ balances: body }); const result = await loadBalances(SOL.nativeAddress, f.client);
  assert.equal(result.holdings.length, 2); assert.notEqual(result.holdings[0].mint, result.holdings[1].mint);
});
function pagedClient({ total = 1000, totalHoldings = 600, pageValues = [5, 5], short = false } = {}) {
  const pages = [];
  return { pages, get: async (_, query) => {
    pages.push(query.page);
    const size = short ? 2 : 100;
    return { data: { attributes: { total_value_usd: String(total), total_holdings: totalHoldings,
      balances: Array.from({ length: size }, (_, i) => rawBalance({ address: `synthetic-${query.page}-${i}`, token_type: 'spl', balance: '1', price_usd: String(pageValues[query.page - 1] ?? 0), value_usd: String(pageValues[query.page - 1] ?? 0) })) } } };
  } };
}
test('balances page until 99 percent of reported total', async () => {
  const c = pagedClient(); const r = await loadBalances(SOL.nativeAddress, c);
  assert.deepEqual(c.pages, [1, 2]); assert.equal(r.notChecked.count, 400); assert.equal(r.notChecked.valueUsd, 0);
});
test('balances stop at the exact 99 percent boundary and report the rest', async () => {
  const c = pagedClient({ total: 1000, pageValues: [9.9] }); const r = await loadBalances(SOL.nativeAddress, c);
  assert.deepEqual(c.pages, [1]); approx(r.notChecked.valueUsd, 10, 1e-8); assert.equal(r.notChecked.count, 500);
});
test('a short balances page stops pagination below 99 percent', async () => {
  const c = pagedClient({ short: true }); const r = await loadBalances(SOL.nativeAddress, c);
  assert.deepEqual(c.pages, [1]); assert.equal(r.notChecked.count, 598); assert.equal(r.notChecked.valueUsd, 990);
});
test('balances never fetch page six', async () => {
  const c = pagedClient({ total: 1e6, pageValues: [1, 1, 1, 1, 1] }); await loadBalances(SOL.nativeAddress, c);
  assert.deepEqual(c.pages, [1, 2, 3, 4, 5]);
});
test('repeated balances pages are deduplicated by mint', async () => {
  const row = rawBalance({ address: SOL.mint, token_type: 'spl' });
  const client = { get: async () => ({ data: { attributes: { total_value_usd: '1e9', total_holdings: 100,
    balances: Array.from({ length: 100 }, () => row) } } }) };
  const r = await loadBalances(SOL.nativeAddress, client); assert.equal(r.holdings.length, 1); assert.equal(r.holdings[0].amount, 10);
});
test('native and wrapped SOL amounts combine under one usable mint', async () => {
  const body = structuredClone(balanceFixture.body);
  body.data.attributes.balances.push(rawBalance({ address: SOL.mint, token_type: 'spl', balance: '1', value_usd: '100' }));
  const f = fake({ balances: body }); const r = await loadBalances(SOL.nativeAddress, f.client);
  assert.equal(r.holdings.find(h => h.mint === SOL.mint).amount, 11);
});
test('stated holdings merge by mint and price through onchain token price', async () => {
  const f = fake(); const r = await loadStatedHoldings([{ mint: SOL.nativeAddress, amount: 1 }, { mint: SOL.mint, amount: 2 }], f.client);
  assert.equal(r.holdings[0].amount, 3); assert.equal(r.holdings[0].priceUsd, 100);
  assert.equal(f.requests[0].query.include_total_reserve_in_usd, 'true'); assert.ok(f.requests[0].path.includes(SOL.mint));
});
test('unrecorded sample mint metadata stays unlisted, regardless of symbol', async () => {
  const f = fake(); const r = await loadStatedHoldings([{ mint: '2'.repeat(44), amount: 1 }], f.client);
  assert.equal(r.holdings[0].coinId, null); assert.equal(r.holdings[0].priceUsd, null);
});
test('token prices are fetched in batches no larger than 100', async () => {
  const batches = []; const client = { get: async path => { batches.push(path.split('/').at(-1).split(',').length); return priceFixture.body; } };
  await loadTokenPrices(Array.from({ length: 205 }, (_, i) => `mint-${i}`), client); assert.deepEqual(batches, [100, 100, 5]);
});

// Daily sources, intraday exclusion and missing days.
test('listed chart includes midnight points and drops the intraday last point', () => {
  const p = parseChart(chartFixture.body, NOW); assert.equal(p.size, 2); assert.equal(p.get('2026-06-01'), 8); assert.ok(![...p.values()].includes(7));
});
test('listed chart never fills a gap day', () => {
  const p = parseChart({ prices: [[midnight(NOW) - 2 * DAY, 10], [midnight(NOW), 8]] }, NOW);
  assert.equal(p.has('2026-05-31'), false);
});
test('history excludes older than the past 365 daily prices', () => {
  const p = parseChart({ prices: [[midnight(NOW) - 365 * DAY, 10], [midnight(NOW) - 364 * DAY, 9]] }, NOW); assert.equal(p.size, 1);
});
test('history excludes future and nonpositive prices', () => {
  assert.equal(parseChart({ prices: [[midnight(NOW) + DAY, 1], [midnight(NOW), 0], [midnight(NOW) - DAY, -1]] }, NOW).size, 0);
});
test('duplicate chart dates do not inflate historyDays', () => assert.equal(parseChart({ prices: [[midnight(NOW), 1], [midnight(NOW), 2]] }, NOW).size, 1));
test('OHLCV uses seconds and the close at index four', () => {
  const p = parseOhlcv(ohlcvFixture.body, NOW); assert.equal(p.get('2026-06-01'), 2); assert.equal(p.get('2026-05-30'), 4);
});
test('OHLCV gap day stays absent', () => assert.equal(parseOhlcv(ohlcvFixture.body, NOW).has('2026-05-31'), false));
test('malformed listed history returns a plain data error', () => assert.throws(() => parseChart({}, NOW), error503));
test('malformed onchain history returns a plain data error', () => assert.throws(() => parseOhlcv({}, NOW), error503));
test('onchain history pages twice using oldest timestamp minus one', async () => {
  const params = []; const rows = [...series(() => 1)].reverse().map(([d, p]) => [Date.parse(d) / 1000, 9, 9, 9, p, 1]);
  const client = { get: async (_, query) => { params.push(query); return { data: { attributes: { ohlcv_list: params.length === 1 ? rows.slice(0, 183) : rows.slice(183) } } }; } };
  const p = await loadHistory({ coinId: null, mint: SOL.mint }, client, NOW);
  assert.equal(p.size, 365); assert.equal(params.length, 2); assert.equal(params[1].before_timestamp, rows[182][0] - 1);
  assert.equal(params[0].include_empty_intervals, undefined);
});
test('empty OHLCV response does not request another empty page', async () => {
  let calls = 0; const c = { get: async () => { calls++; return { data: { attributes: { ohlcv_list: [] } } }; } };
  assert.equal((await loadHistory({ mint: SOL.mint, coinId: null }, c, NOW)).size, 0); assert.equal(calls, 1);
});
test('loadHistory falls back to the most liquid mint-matched pool OHLCV when token OHLCV fails', async () => {
  const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
  const poolLow = '11111111111111111111111111111111111111111112';
  const poolWrong = '22222222222222222222222222222222222222222223';
  const poolBest = '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9';
  const rows = [...series(() => 2, 40)].reverse().map(([d, p]) => [Date.parse(d) / 1000, 1, 2, 1, p, 10]);
  const seen = [];
  const client = { get: async (path, query) => {
    seen.push({ path, query });
    if (path.endsWith(`/tokens/${mint}/ohlcv/day`)) throw new CheckError('data_unavailable', '404', 503);
    if (path.endsWith(`/tokens/${mint}/pools`)) return { data: [
      { attributes: { address: poolLow, reserve_in_usd: '500' }, relationships: { base_token: { data: { id: `solana_${mint}` } } } },
      { attributes: { address: poolWrong, reserve_in_usd: '999999' }, relationships: { base_token: { data: { id: 'solana_other' } } } },
      { attributes: { address: poolBest, reserve_in_usd: '125000' }, relationships: { quote_token: { data: { id: `solana_${mint}` } } } },
    ] };
    if (path.endsWith(`/pools/${poolBest}/ohlcv/day`)) {
      assert.equal(query.token, mint);
      return { data: { attributes: { ohlcv_list: query.before_timestamp ? [] : rows } } };
    }
    throw new Error(`Unexpected path ${path}`);
  } };
  const prices = await loadHistory({ mint, coinId: null }, client, NOW);
  assert.equal(prices.size, 40);
  assert.ok(seen.some(s => s.path.includes(`/pools/${poolBest}/ohlcv/day`)));
});
test('FX is local USDC divided by USD USDC on matching dates only', () => {
  const result = divideSeries(new Map([['a', 100], ['b', 110]]), new Map([['a', 0.5]])); assert.equal(result.get('a'), 200); assert.equal(result.has('b'), false);
});
for (const days of [0, 1, 29, 30]) test(`history eligibility at ${days} daily prices`, () => {
  const h = prepareHoldings([{ mint: SOL.mint, coinId: 'solana', amount: 1, priceUsd: 100, reserveUsd: 1e6 }])[0];
  applyHistory(h, series(() => 1, days)); assert.equal(h.counted, days >= 30);
  assert.equal(h.reason, days >= 30 ? null : days === 0 ? 'no price on CoinGecko: counted as zero' : 'new: under 30 days of prices, counted as zero');
});
test('99 percent history cut selects by could-sell value, not displayed value', () => {
  const h = prepareHoldings([{ mint: 'a', amount: 1000, priceUsd: 1, reserveUsd: 2 }, { mint: 'b', amount: 100, priceUsd: 1, reserveUsd: 1e12 }]);
  assert.equal(h[0].counted, false); assert.equal(h[0].reason, 'small: counted as zero'); assert.equal(h[1].counted, true);
});

// Hand-computed three-asset joint replay, with a missing day.
function jointFixture() {
  const dates = [...series(() => 10).keys()]; const a = series(() => 10), b = series(() => 10), c = series(i => i >= 103 ? 5 : 10);
  a.set(dates[101], 5); b.set(dates[101], 20); c.delete(dates[101]);
  return { dates, holdings: [a, b, c].map((prices, i) => ({ mint: ['a', 'b', 'c'][i], counted: true, couldSellUsd: [50, 30, 20][i], prices })), fx: series(() => 1) };
}
test('joint replay: hand-computed 3 assets with a gap day', () => {
  const { dates, holdings, fx } = jointFixture(); const r = replay(holdings, fx, 7, NOW);
  // Weights A/B/C = .5/.3/.2; C's own worst valid ratio is .5.
  // d94 -> d101 (7 days): A .5, B 2, C missing => .5*.5 + .3*2 + .2*.5 = .95.
  // d101 -> d108: A 2, B .5, C missing => .5*2 + .3*.5 + .2*.5 = 1.25.
  // d96 -> d103: A 1, B 1, C .5 => .5 + .3 + .1 = .9 (first joint worst).
  // Other windows return .9 or 1. Summing each asset's separate worst (.5) would be wrong.
  approx(r.worstRatio, 0.9); assert.deepEqual(r.worstWindow, { start: dates[96], end: dates[103] }); assert.equal(r.windowsChecked, 358);
  assert.deepEqual([...r.perHolding.values()], [0.5, 0.5, 0.5]);
});
test('joint replay applies the FX ratio at both endpoints', () => {
  const { dates, holdings, fx } = jointFixture(); fx.set(dates[101], 2);
  const r = replay(holdings, fx, 7, NOW);
  // d101 -> d108: A (10*1)/(5*2)=1, B (10*1)/(20*2)=.25, C fallback=.5.
  // Weighted ratio = .5*1 + .3*.25 + .2*.5 = .675.
  approx(r.worstRatio, 0.675); assert.deepEqual(r.worstWindow, { start: dates[101], end: dates[108] });
});
test('missing endpoints use own worst ratio, without forward filling', () => {
  const { dates, holdings, fx } = jointFixture(); holdings[0].counted = false; holdings[1].counted = false;
  const r = replay(holdings, fx, 7, NOW); approx(r.worstRatio, 0.1);
  // The stretch starting dates[94] lacks a price: it takes the token's own worst (0.1), not the last known price.
  const i94 = (Date.parse(dates[94]) - Date.parse(r.firstStart)) / DAY;
  assert.equal(r.fills[i94], true); approx(r.ratios[i94], 0.1);
  // It ties the real worst, and the stretch with real prices is the one kept.
  assert.equal(r.fills[r.worstIndex], false); approx(r.ratios[r.worstIndex], 0.1);
});
test('no valid pair for an eligible holding contributes zero', () => {
  const r = replay([{ mint: 'young', counted: true, couldSellUsd: 100, prices: new Map([['2026-06-01', 1]]) }], series(() => 1), 30, NOW);
  assert.equal(r.worstRatio, 0);
});
test('replay windows use calendar dates even when no token traded on a date', () => {
  const { holdings, fx } = jointFixture(); assert.equal(replay(holdings, fx, 21, NOW).windowsChecked, 344);
});
test('an empty wallet has zero sale value and zero compared windows', () => {
  const r = replay([], series(() => 1), 30, NOW); assert.equal(r.worstRatio, 0); assert.equal(r.windowsChecked, 0); assert.equal(r.worstWindow, null);
});
test('all rising histories retain a ratio above one', () => {
  const r = replay([{ mint: 'a', counted: true, couldSellUsd: 100, prices: series(i => 1.01 ** i) }], series(() => 1), 7, NOW);
  approx(r.worstRatio, 1.01 ** 7, 1e-12);
});
test('uncounted holdings contribute zero in the replay without overstating the ratio', () => {
  const r = replay([{ mint: 'a', counted: true, couldSellUsd: 50, prices: series(() => 1) }, { mint: 'b', counted: false, couldSellUsd: 50 }], series(() => 1), 7, NOW);
  approx(r.worstRatio, 0.5);
});

test('shortStretches counts the joint windows with the same gap rule and local bill value', () => {
  const { holdings, fx } = jointFixture();
  const result = evaluate(holdings.map(h => ({ ...h, valueUsd: h.couldSellUsd })), fx, { bill: 192, window: 7 }, 2, NOW);
  assert.equal(result.verdict, 'short');
  assert.equal(result.funnel.windowsChecked, 358);
  // Six joint .9 windows, plus the .95 window that uses C's own worst ratio for its gap.
  assert.equal(result.funnel.shortStretches, 7);
  assert.ok(result.funnel.shortStretches >= 1);
});

test('covered verdict has zero shortStretches, including exact bill equality', () => {
  const { holdings, fx } = jointFixture();
  for (const bill of [89, 90]) {
    const result = evaluate(holdings.map(h => ({ ...h, valueUsd: h.couldSellUsd })), fx, { bill, window: 7 }, 1, NOW);
    assert.equal(result.verdict, 'covered');
    assert.equal(result.funnel.shortStretches, 0);
  }
});

test('empty replays have zero shortStretches and uncounted value leaves every checked window short', () => {
  const empty = evaluate([], series(() => 1), { bill: 1, window: 30 }, 1, NOW);
  assert.equal(empty.funnel.windowsChecked, 0);
  assert.equal(empty.funnel.shortStretches, 0);
  const result = evaluate([{ mint: 'a', counted: false, valueUsd: 50, couldSellUsd: 50 }], series(() => 1), { bill: 1, window: 30 }, 1, NOW);
  assert.equal(result.funnel.shortStretches, 335);
  assert.equal(result.funnel.shortStretches, result.funnel.windowsChecked);
});

test('worstPath follows two holdings and daily FX with the replay weights and exact endpoints', () => {
  const holdings = [
    { mint: 'a', counted: true, couldSellUsd: 60, valueUsd: 60, prices: series(i => 1 - Math.min(i, 7) * 0.05) },
    { mint: 'b', counted: true, couldSellUsd: 40, valueUsd: 40, prices: series(i => 1 - Math.min(i, 7) * 0.1) },
  ];
  const fx = series(i => 1 + Math.min(i, 7) * 0.01);
  const f = evaluate(holdings, fx, { bill: 140, window: 7 }, 2, NOW).funnel;
  assert.equal(f.worstWindow.start, [...fx.keys()][0]);
  assert.equal(f.worstPath.length, 8);
  f.worstPath.forEach((value, i) => approx(value, (60 * (1 - i * 0.05) + 40 * (1 - i * 0.1)) * (1 + i * 0.01) * 2));
  assert.equal(f.worstPath[0], f.couldSellNow);
  approx(f.worstPath.at(-1), f.worstStretch, Math.max(1, f.worstStretch) * 1e-9);
  assert.equal(f.worstPathFilled, false);
  assert.equal(f.firstShortDay, 5);
  assert.equal(evaluate(holdings, fx, { bill: 100, window: 7 }, 2, NOW).funnel.firstShortDay, null);
  assert.equal(evaluate(holdings, fx, { bill: 201, window: 7 }, 2, NOW).funnel.firstShortDay, 0);
});

test('worstPath interpolates missing interior prices from one to the whole-stretch ratio', () => {
  const prices = series(i => 1 - Math.min(i, 7) * 0.1);
  prices.delete([...prices.keys()][3]);
  const h = { mint: 'a', counted: true, couldSellUsd: 100, valueUsd: 100, prices };
  const f = evaluate([h], series(() => 1), { bill: 75, window: 7 }, 1, NOW).funnel;
  assert.equal(f.worstPathFilled, true);
  f.worstPath.forEach((value, i) => approx(value, 100 - i * 10));
  assert.equal(f.worstPath.at(-1), f.worstStretch);
  assert.equal(f.firstShortDay, 3);
});

test('worstPath fills missing starts with each holding’s own fallback and excludes unchecked holdings', () => {
  const { holdings, fx } = jointFixture();
  holdings.forEach(h => { h.valueUsd = h.couldSellUsd; });
  holdings.push({ mint: 'unchecked', counted: false, valueUsd: 50, couldSellUsd: 50 });
  const f = evaluate(holdings, fx, { bill: 200, window: 7 }, 2, NOW).funnel;
  assert.equal(f.worstPath[0], 300);
  assert.equal(f.worstPath[1], 200);
  assert.equal(f.worstPath.at(-1), f.worstStretch);
  assert.equal(f.worstPathFilled, true);

  // a has no prices before day 182 (own worst 0.5 later); b halves on day 100, inside a's gap, so the worst stretch needs a's stand-in.
  const pa = new Map([...series(i => i < 250 ? 1 : 0.5)].slice(182));
  const pb = series(i => i < 100 ? 1 : 0.5);
  const filled = evaluate([{ mint: 'a', counted: true, valueUsd: 50, couldSellUsd: 50, prices: pa }, { mint: 'b', counted: true, valueUsd: 50, couldSellUsd: 50, prices: pb }],
    fx, { bill: 75, window: 7 }, 1, NOW).funnel;
  assert.equal(filled.worstPathFilled, true); assert.equal(filled.observed.worstIsObserved, false);
  filled.worstPath.forEach((value, i) => approx(value, 50 * (1 - 0.5 * i / 7) + 50 * (i < 7 ? 1 : 0.5)));
  assert.equal(filled.worstPath.at(-1), filled.worstStretch);
});

test('worstPath handles empty and wholly unchecked wallets without invalid numbers', () => {
  for (const holdings of [[], [{ mint: 'a', counted: false, valueUsd: 50, couldSellUsd: 50 }]]) {
    const f = evaluate(holdings, series(() => 1), { bill: 1, window: 30 }, 1, NOW).funnel;
    assert.equal(f.worstPath.length, 31);
    assert.equal(f.worstPath[0], f.couldSellNow);
    assert.equal(f.worstPath.at(-1), f.worstStretch);
    assert.ok(f.worstPath.every(Number.isFinite));
  }
});

// Protect's sale-cap inverse, full replay, cent boundary and SOL reserve.
const sol = { mint: SOL.mint, amount: 10, priceUsd: 100, reserveUsd: 1e9 };
const target = { ...TARGETS.USDC, priceUsd: 1, reserveUsd: 1e9, historyUsable: true };
test('SOL sizing inverts sale impact and includes slippage and network fee', () => {
  const out = 100, sold = solForOutput(out, sol, target);
  approx(saleCap(sold - 0.0001, sol.priceUsd, sol.reserveUsd).couldSellUsd * 0.995, out);
});
test('maximum output keeps 0.02 SOL including the network fee', () => {
  approx(solForOutput(maxOutput(sol, target), sol, target), sol.amount - KEEP_SOL, 1e-12);
});
test('sizing rejects output at or beyond the available pool', () => assert.equal(solForOutput(1e9, sol, target), Infinity));
test('zero output requires zero SOL', () => assert.equal(solForOutput(0, sol, target), 0));
async function recheckProtect(answer, deps, changes = {}) {
  const holdings = answer.holdings.map(h => ({ mint: h.mint, amount: h.amount - (h.mint === SOL.mint ? answer.protect.solEstimate : 0) }));
  const existing = holdings.find(h => h.mint === answer.protect.targetMint);
  if (existing) existing.amount += Number(answer.protect.outAmount);
  else holdings.push({ mint: answer.protect.targetMint, amount: Number(answer.protect.outAmount) });
  return runCheck(stated({ currency: answer.inputs.currency, bill: answer.inputs.bill, dueDate: answer.inputs.dueDate, holdings, ...changes }), deps);
}
test('protect returns a covered full rerun, keeps fees, and rounds output up to cents', async () => {
  const f = fake(); const a = await runCheck(stated(), f.deps); assert.equal(a.verdict, 'short');
  assert.equal(a.protect.possible, true); assert.equal(a.protect.after.verdict, 'covered'); assert.ok(a.protect.after.worstStretch >= a.inputs.bill);
  assert.ok(10 - a.protect.solEstimate >= 0.02); assert.match(a.protect.outAmount, /^\d+\.\d{2}0000$/);
  assert.equal(a.protect.outAmountAtomic, String(BigInt(Math.round(Number(a.protect.outAmount) * 100)) * 10000n));
  const rerun = await recheckProtect(a, f.deps); assert.equal(rerun.verdict, 'covered'); assert.ok(rerun.funnel.worstStretch >= a.inputs.bill);
  approx(rerun.funnel.worstStretch, a.protect.after.worstStretch, 1e-7);
  // The after-swap stretch map the page replays is the full rerun's own map.
  assert.equal(a.protect.after.shortMap, rerun.funnel.shortMap); assert.equal(a.protect.after.shortStretches, 0);
  assert.equal(a.protect.after.shortMap.length, a.funnel.shortMap.length); assert.ok(a.funnel.shortStretches > 0);
});
test('protect sizes to the bill plus the 2% margin; one cent less falls below it on full replay', async () => {
  const f = fake(); const a = await runCheck(stated(), f.deps); const p = a.protect;
  assert.ok(p.after.worstStretch >= a.inputs.bill * (1 + MARGIN)); assert.equal(p.after.verdict, 'covered');
  const out = Number(p.outAmount) - 0.01; const sold = solForOutput(out, sol, target);
  const smaller = await runCheck(stated({ holdings: [{ mint: SOL.mint, amount: 10 - sold }, { mint: target.mint, amount: 100 + out }] }), f.deps);
  assert.ok(smaller.funnel.worstStretch < a.inputs.bill * (1 + MARGIN));
});
test('not enough SOL returns the maximum candidate and a plain limitReason', async () => {
  const f = fake(); const a = await runCheck(stated({ bill: 1e9 }), f.deps);
  assert.equal(a.protect.possible, true); assert.equal(a.protect.after.verdict, 'short'); assert.match(a.protect.limitReason, /^In the same worst stretch, all your SOL \(keeping 0\.02 for fees\) gets you to ARS [\d,]+\. That leaves ARS [\d,]+ to cover;/);
  assert.ok(10 - a.protect.solEstimate >= 0.02); assert.ok(10 - a.protect.solEstimate < 0.021);
  const rerun = await recheckProtect(a, f.deps);
  approx(rerun.funnel.worstStretch, a.protect.after.worstStretch, 1e-7);
  assert.equal(a.protect.after.shortMap, rerun.funnel.shortMap); assert.equal(a.protect.after.shortStretches, rerun.funnel.shortStretches);
});
for (const amount of [0, 0.01, 0.02]) test(`no protect swap at ${amount} SOL`, async () => {
  const f = fake(); const a = await runCheck(stated({ holdings: [{ mint: SOL.mint, amount }], bill: 1000 }), f.deps);
  assert.equal(a.protect.possible, false); assert.equal(a.protect.outAmountAtomic, '0'); assert.equal(a.protect.solEstimate, 0);
});
test('covered wallet has protect null', async () => {
  const f = fake(); assert.equal((await runCheck(stated({ bill: 100 }), f.deps)).protect, null);
});
test('EUR uses EURC, including its own historical replay', async () => {
  const f = fake(); const a = await runCheck(stated({ currency: 'EUR', bill: 700 }), f.deps);
  assert.equal(a.protect.target, 'EURC'); assert.equal(a.protect.targetMint, TARGETS.EURC.mint);
  assert.equal(a.protect.after.verdict, 'covered'); const rerun = await recheckProtect(a, f.deps); assert.equal(rerun.verdict, 'covered');
});
test('target history changes the protect amount and is checked by a full rerun', async () => {
  const normal = fake(), depeg = fake({ usdcSeries: i => i < 180 ? 1 : 0.8 });
  const a = await runCheck(stated(), normal.deps), b = await runCheck(stated(), depeg.deps);
  assert.ok(Number(b.protect.outAmount) > Number(a.protect.outAmount));
  assert.equal((await recheckProtect(b, depeg.deps)).verdict, 'covered');
});
test('protect sizes with sale caps for the target as well as SOL', async () => {
  const t = { ...target, reserveUsd: 100 };
  const before = { funnel: { worstStretch: 0 }, verdict: 'short', shortBy: 1000, spare: 0 };
  let assessments = 0;
  const p = await sizeProtect({ holdings: [sol], target: t, bill: 1000, code: 'ARS', rate: 1, before, evaluateAfter: async hs => {
    assessments++; const amount = hs.find(h => h.mint === target.mint).amount;
    const value = saleCap(amount, t.priceUsd, t.reserveUsd).couldSellUsd;
    return { funnel: { worstStretch: value }, verdict: value >= 1000 ? 'covered' : 'short', shortBy: 1000 - value, spare: 0 };
  } });
  assert.equal(p.after.verdict, 'short'); assert.equal(assessments, 1); assert.ok(p.after.worstStretch < 50);
});

test('protect never sizes above the swap route target limit', async () => {
  const f = fake();
  const a = await runCheck(stated({ holdings: [{ mint: SOL.mint, amount: 500 }], bill: 4_000_000 }), f.deps);
  assert.equal(a.protect.possible, true);
  assert.ok(BigInt(a.protect.outAmountAtomic) <= 10_000_000_000n);
  assert.match(a.protect.limitReason, /10,000 USDC/);
  approx((await recheckProtect(a, f.deps)).funnel.worstStretch, a.protect.after.worstStretch, 1e-7);
});

test('protect does not offer a swap that lowers the stressed balance', async () => {
  const t = { ...target, reserveUsd: 100 };
  const assess = async hs => {
    const worstStretch = hs.reduce((sum, h) => sum + saleCap(h.amount, h.priceUsd, h.reserveUsd).couldSellUsd * (h.mint === SOL.mint ? 0.5 : 1), 0);
    return { funnel: { worstStretch }, verdict: worstStretch >= 600 ? 'covered' : 'short', shortBy: Math.max(0, 600 - worstStretch), spare: 0 };
  };
  const before = await assess([sol]);
  const p = await sizeProtect({ holdings: [sol], target: t, bill: 600, code: 'EUR', rate: 1, before, evaluateAfter: assess });
  assert.equal(p.possible, false);
  assert.equal(p.outAmountAtomic, '0');
  assert.equal(p.after.worstStretch, before.funnel.worstStretch);
  assert.match(p.limitReason, /would not improve/);
});

test('protect allows a live quote 1% more SOL but never the SOL kept for fees', async () => {
  const f = fake();
  const a = await runCheck(input(), f.deps);
  assert.equal(a.protect.possible, true);
  approx(a.protect.solLimit, a.protect.solEstimate * 1.01, 1e-9);
  const all = await runCheck(stated({ holdings: [{ mint: SOL.mint, amount: 1 }], bill: 4_000_000 }), f.deps);
  assert.equal(all.protect.possible, true);
  assert.ok(all.protect.solLimit <= 1 - 0.02 + 1e-12);
  assert.ok(all.protect.solLimit >= all.protect.solEstimate);
});

test('balances get 20 s on the first attempt', async () => {
  const saved = AbortSignal.timeout, durations = [];
  AbortSignal.timeout = ms => { durations.push(ms); return new AbortController().signal; };
  try {
    const c = createClient({ fetchImpl: async () => ok({ source }), getApiKey: () => SECRET, cache: new Map() });
    await c.get('/onchain/wallets/x/balances', {}, { balances: true }); assert.deepEqual(durations, [20000]);
  } finally { AbortSignal.timeout = saved; }
});
test('a check whose balances fail twice runs once more and answers', async () => {
  let balanceCalls = 0;
  const f = fake({ handler: path => path.includes('/balances') && ++balanceCalls <= 2 ? new Response('slow', { status: 503 }) : undefined });
  const a = await runCheck(input(), f.deps);
  assert.ok(['covered', 'short'].includes(a.verdict)); assert.equal(balanceCalls, 3);
});
test('a fresh balance check gets one pass, so it ends inside the browser deadline; the browser polls again', async () => {
  let balanceCalls = 0;
  const f = fake({ handler: path => path.includes('/balances') && ++balanceCalls <= 2 ? new Response('slow', { status: 503 }) : undefined });
  await assert.rejects(runCheck(input({ fresh: true }), f.deps), error503);
  assert.equal(balanceCalls, 2);
  assert.ok(['covered', 'short'].includes((await runCheck(input({ fresh: true }), f.deps)).verdict));
});
test('a swap preview keeps its own stand-in record: the remaining token’s missing-price stretches, named, and the real-price-only result', async () => {
  // SOL has no price for 15 days; the swap sells part of it into USDC, so the rest still needs stand-ins.
  const f = fake({ assetSeries: i => (i >= 200 && i < 215 ? 0 : i < 180 ? 100 : 50) });
  const a = await runCheck(stated(), { ...f.deps, includeStretchValues: true });
  assert.equal(a.protect.possible, true);
  assert.ok(a.funnel.fillMap.includes('1'));
  const after = a.protect.after;
  assert.equal(after.fillMap.length, a.funnel.windowsChecked);
  assert.ok(after.fillMap.includes('1'));
  assert.equal(after.filledStretches, after.fillMap.split('1').length - 1);
  assert.deepEqual(after.estimated.map(e => [e.symbol, e.missingDays]), [['SOL', 15]]);
  assert.ok(Number.isInteger(after.observed.stretches) && after.observed.stretches < a.funnel.windowsChecked);
  assert.ok(after.observed.worst >= after.worstStretch);
  assert.ok(Array.isArray(after.shortDrops));
  assert.equal(after.stretchValues.length, a.funnel.windowsChecked);
});
test('a token whose history does not load counts as zero instead of failing the check', async () => {
  const balances = structuredClone(balanceFixture.body);
  const rows = balances.data.attributes.balances;
  rows.push({ ...rows[1], address: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', symbol: 'JUP', name: 'Jupiter', coingecko_coin_id: 'jupiter-exchange-solana' });
  const f = fake({ balances, handler: path => path.includes('/coins/jupiter-exchange-solana/') ? new Response('slow', { status: 500 }) : undefined });
  const a = await runCheck(input(), f.deps);
  const jup = a.holdings.find(h => h.symbol === 'JUP');
  assert.equal(jup.counted, false); assert.match(jup.reason, /did not load/);
  assert.ok(a.holdings.find(h => h.symbol === 'SOL').counted);
});

// Whole-check integration, cache accounting, schema and credential safety.
test('second identical wallet check makes zero calls, fresh refetches only balances', async () => {
  const f = fake(); const a = await runCheck(input(), f.deps); const first = { ...f.client.stats };
  assert.equal(first.calls, 7); assert.equal(first.historyCalls, 3); assert.equal(first.balanceCalls, 1);
  const b = await runCheck(input(), f.deps); assert.deepEqual(b, a); assert.deepEqual(f.client.stats, first);
  await runCheck(input({ fresh: true }), f.deps);
  assert.equal(f.client.stats.calls - first.calls, 1); assert.equal(f.client.stats.historyCalls, first.historyCalls);
  assert.equal(f.requests.at(-1).path.endsWith('/balances'), true);
});
test('history fetch skips tiny holdings below the 99 percent could-sell cut', async () => {
  const body = structuredClone(balanceFixture.body);
  body.data.attributes.balances.push(rawBalance({ address: TOKENS[4].mint, token_type: 'spl', balance: '0.001', coingecko_coin_id: TOKENS[4].coinId, value_usd: '0.1' }));
  const f = fake({ balances: body }); const a = await runCheck(input({ bill: 1 }), f.deps);
  assert.equal(a.holdings.find(h => h.mint === TOKENS[4].mint).reason, 'small: counted as zero');
  assert.equal(f.requests.some(r => r.path.includes(TOKENS[4].coinId)), false);
});
test('reference fallback is disclosed in the answer notes', async () => {
  const f = fake(); const a = await runCheck(stated({ currency: 'NGN', bill: 1 }), f.deps);
  assert.equal(a.rate.source, 'reference'); assert.ok(a.notes.some(n => n.includes('reference rate')));
});
test('unpriced and pool-less holdings count zero and explain why', async () => {
  const body = structuredClone(balanceFixture.body); body.data.attributes.balances[0].price_usd = null;
  body.data.attributes.balances[1].total_reserve_in_usd = null;
  const f = fake({ balances: body }); const a = await runCheck(input(), f.deps);
  assert.equal(a.funnel.worstStretch, 0); assert.ok(a.holdings.every(h => !h.counted));
  assert.deepEqual(new Set(a.holdings.map(h => h.reason)), new Set(['no price on CoinGecko: counted as zero', 'no market to sell into: counted as zero']));
});
test('every field of the example answer is present with the same type', async () => {
  const f = fake(); const actual = await runCheck(stated(), f.deps);
  function shape(value, expected, path = 'answer') {
    if (expected === null) return assert.equal(value, null, path);
    assert.equal(typeof value, typeof expected, path);
    if (Array.isArray(expected)) { assert.ok(Array.isArray(value)); if (expected.length) for (const item of value) shape(item, expected[0], path + '[]'); }
    else if (typeof expected === 'object') { assert.deepEqual(Object.keys(value).sort(), Object.keys(expected).sort(), path); for (const k of Object.keys(expected)) shape(value[k], expected[k], path + '.' + k); }
  }
  // The example's nullable reason/ratio union varies between counted and uncounted rows.
  const sampleShape = structuredClone(example); sampleShape.holdings = [example.holdings[0]];
  sampleShape.funnel.shortStretches = 0;
  Object.assign(sampleShape.funnel, { shortMap: '', firstStart: '', lastStart: '', worstPath: [0], worstPathFilled: false, firstShortDay: 0 });
  shape(actual, sampleShape);
});
test('checks can return the exact stretch values before and after the proposed swap', async () => {
  const f = fake();
  const answer = await runCheck(stated(), { ...f.deps, includeStretchValues: true });
  const sides = [answer.funnel, answer.protect.after];
  for (const { stretchValues, worstStretch, shortMap } of sides) {
    assert.equal(stretchValues.length, answer.funnel.windowsChecked);
    assert.equal(Math.min(...stretchValues), worstStretch);
    assert.equal(stretchValues.map(value => value < answer.inputs.bill ? '1' : '0').join(''), shortMap);
  }
});
test('sentinel key never appears in answers, thrown errors, or console output', async () => {
  const logs = [], saved = Object.fromEntries(['log', 'error', 'warn', 'info'].map(k => [k, console[k]]));
  for (const k of Object.keys(saved)) console[k] = (...args) => logs.push(args.map(String).join(' '));
  try {
    const f = fake(); const a = await runCheck(stated(), f.deps);
    assert.ok(!JSON.stringify(a).includes(SECRET));
    const failing = fake({ handler: async () => { throw new Error(SECRET + ' upstream https://private.test'); } });
    await assert.rejects(runCheck(stated(), failing.deps), error503);
    assert.ok(!JSON.stringify(logs).includes(SECRET)); assert.ok(!JSON.stringify(logs).includes('private.test'));
    // Failed calls log one line each: path shape and reason only.
    for (const line of logs) assert.match(line, /^coingecko \/[\w/:.,-]+ failed: [\w ]+$/);
  } finally { Object.assign(console, saved); }
});
test('modules that read the API key import from node to prevent browser bundling', async () => {
  const server = new URL('../lib/server/', import.meta.url);
  for (const file of await readdir(server)) {
    if (!file.endsWith('.mjs')) continue;
    const text = await readFile(new URL(file, server), 'utf8');
    if (text.includes('process.env.COINGECKO_API_KEY')) assert.match(text, /from ['"]node:/, file);
  }
});
test('engine never imports the buy-sol module that the other developer will delete', async () => {
  for (const directory of ['../lib/server/', '../lib/engine/']) for (const file of await readdir(new URL(directory, import.meta.url))) {
    if (!file.endsWith('.mjs') || file === 'buy-sol.mjs') continue;
    const content = await readFile(new URL(directory + file, import.meta.url), 'utf8'); assert.doesNotMatch(content, /from ['"][^'"]*buy-sol/);
  }
});

// Derived accessors, fixed samples, savings arithmetic and strict offline routing.
test('the three samples have their specified holdings and relative due dates', () => {
  assert.deepEqual(SAMPLES.map(s => s.id), ['ars', 'try', 'php']);
  assert.deepEqual(SAMPLES.map(s => s.holdings.map(h => h.amount)), [[1.5, 6000000, 60], [4, 2000000, 25], [1.2, 120]]);
  assert.deepEqual(SAMPLES.map(s => sampleInput(s, NOW).dueDate), ['2026-06-22', '2026-06-15', '2026-07-01']);
});
test('getSamples reads independent derived answers in display order', () => {
  const a = getSamples(); assert.deepEqual(a.map(s => s.inputs.sampleId), ['ars', 'try', 'php']);
  a[0].inputs.bill = -1; assert.equal(getSamples()[0].inputs.bill, 450000);
});
const savedSavings = JSON.parse(await readFile(new URL('../data/savings.json', import.meta.url), 'utf8'));
for (const c of CURRENCIES.filter(c => savedSavings[c.code])) test(`derived savings for ${c.code} has USDC, gold and cash`, () => {
  const table = getSavings(c.code); assert.equal(table.currency, c.code); assert.equal(table.rows.length, 3);
  assert.deepEqual(table.rows.map(r => r.asset), ['USDC', 'Gold (PAXG)', `Cash in ${c.code}`]);
  assert.ok(table.rows.every(r => ['change1y', 'change3y', 'worst30d'].every(k => Number.isFinite(r[k]))));
  assert.deepEqual(table.rows[2], { asset: `Cash in ${c.code}`, change1y: 0, change3y: 0, worst30d: 0 });
});
test('currencies awaiting a savings rebuild return no comparison', () => {
  for (const c of CURRENCIES.filter(c => !savedSavings[c.code])) assert.equal(getSavings(c.code), null);
});
test('savings arithmetic uses one-year endpoints and worst calendar 30 days', () => {
  const prices = series(i => i < 730 ? 1 : 2, 1095); const r = changes(prices, NOW);
  assert.equal(r.change1y, 100); assert.equal(r.change3y, 100); assert.equal(r.worst30d, 0);
});
test('savings worst 30 days preserves a decline', () => {
  const prices = series(i => i < 1000 ? 2 : 1, 1095); const r = changes(prices, NOW); assert.equal(r.worst30d, -50);
});
test('GEL savings accepts eight missing days without filling a missing 30-day endpoint', () => {
  const prices = series(i => i === 900 ? 10 : 1, 1095);
  const dates = [...prices.keys()];
  for (const i of [10, 20, 30, 40, 50, 60, 70, 930]) prices.delete(dates[i]);
  assert.equal(prices.size, 1087);
  assert.deepEqual(changes(prices, NOW), { change1y: 0, change3y: 0, worst30d: 0 });
  assert.equal(prices.has(dates[930]), false);
  assert.throws(() => changes(series(() => 1, 365), NOW), error503);
  prices.delete(dates[729]);
  assert.throws(() => changes(prices, NOW), error503);
  const lateStart = series(i => i < 8 ? 2 : 1, 1095);
  for (const date of [...lateStart.keys()].slice(0, 8)) lateStart.delete(date);
  assert.deepEqual(changes(lateStart, NOW), { change1y: 0, change3y: 0, worst30d: 0 });
});
test('savings builder covers all 45 currencies including GEL with eight historical gaps', async () => {
  const client = { get: async (path, q) => {
    const values = series(() => 1, 1095);
    if (q.vs_currency === 'gel') for (const date of [...values.keys()].slice(100, 108)) values.delete(date);
    return chart(values);
  } };
  const tables = await buildSavings(client, NOW);
  assert.equal(Object.keys(tables).length, 46);
  for (const c of CURRENCIES) {
    assert.equal(tables[c.code].currency, c.code);
    assert.equal(tables[c.code].rows.length, 3);
    assert.deepEqual(tables[c.code].rows[0], { asset: 'USDC', change1y: 0, change3y: 0, worst30d: 0 });
  }
});
test('VND 26,000,000 bill runs from formatted form submission through the check engine', async () => {
  const path = buildCheckSubmission({ currency: 'VND', bill: '26,000,000', dueDate: '2026-06-22', wallet: SOL.nativeAddress });
  const parsed = validateCheckParams(Object.fromEntries(new URL(path, 'https://covered.example').searchParams), { now: () => NOW });
  assert.equal(parsed.ok, true); assert.equal(parsed.input.bill, 26_000_000);
  const f = fake({ handler: async (path, u) => {
    if (path === '/simple/price') return ok({ 'usd-coin': { usd: 1, vnd: 26000 }, tether: { usd: 1 } });
    if (path === '/coins/usd-coin/market_chart' && u.searchParams.get('vs_currency') === 'vnd') return ok(chart(series(() => 26000)));
  } });
  const answer = await runCheck(parsed.input, f.deps);
  assert.equal(answer.inputs.currency, 'VND'); assert.equal(answer.inputs.bill, 26_000_000);
  assert.equal(answer.rate.usdToLocal, 26000);
  assert.equal(answer.verdict, 'short'); assert.ok(answer.funnel.shortStretches > 0);
  if (!savedSavings.VND) {
    assert.equal(answer.savings, null);
    assert.ok(answer.notes.every(note => !note.includes('savings table')));
  }
});

test('partial KWD swap explanations retain minor units in both the amount reached and remaining gap', async () => {
  const f = fake({ handler: async (path, u) => {
    if (path === '/simple/price') return ok({ 'usd-coin': { usd: 1, kwd: 0.31 }, tether: { usd: 1 } });
    if (path === '/coins/usd-coin/market_chart' && u.searchParams.get('vs_currency') === 'kwd') return ok(chart(series(() => 0.31)));
  } });
  const answer = await runCheck(stated({ currency: 'KWD', bill: 1.234, holdings: [{ mint: SOL.mint, amount: 0.03 }] }), f.deps);
  assert.equal(answer.protect.after.verdict, 'short');
  assert.ok(answer.protect.limitReason.includes(`gets you to ${formatMoney(answer.protect.after.worstStretch, 'KWD')}. That leaves ${formatMoney(answer.protect.after.shortBy, 'KWD')} to cover;`));
});
test('committed synthetic JSON fixtures declare their source', async () => {
  for (const f of (await readdir(new URL('../data/fixtures/', import.meta.url))).filter(f => f.startsWith('synthetic-') && f.endsWith('.json'))) {
    const r = await load(f.replace('.json', '')); assert.match(r.source, /synthetic/); assert.ok(r.body); assert.equal(r.status, 200);
  }
});
async function withOffline(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'covered-engine-'));
  try {
    for (const [name, value] of [['a', balanceFixture], ['b', tickerFixture], ['c', chartFixture], ['d', priceFixture]]) await writeFile(join(dir, name + '.json'), JSON.stringify(value));
    await fn(await createFixtureFetch(dir));
  } finally { await rm(dir, { recursive: true, force: true }); }
}
test('offline adapter matches exact recorded request with reordered query', async () => withOffline(async f => {
  const r = await f.fetchImpl(API_BASE + '/coins/synthetic/market_chart?interval=daily&days=365&vs_currency=usd'); assert.deepEqual(await r.json(), chartFixture.body);
}));
test('offline adapter projects recorded token price subsets', async () => withOffline(async f => {
  const r = await f.fetchImpl(API_BASE + `/onchain/simple/networks/solana/token_price/${SOL.mint}?include_total_reserve_in_usd=true`);
  assert.deepEqual(Object.keys((await r.json()).data.attributes.token_prices), [SOL.mint]);
}));
test('offline adapter projects exchange filters from the recorded superset', async () => withOffline(async f => {
  const r = await f.fetchImpl(API_BASE + '/coins/tether/tickers?exchange_ids=binance&page=1');
  const b = await r.json(); assert.equal(b.tickers.length, 1); assert.equal(b.tickers[0].market.identifier, 'binance');
}));
test('offline adapter loudly rejects unrecorded requests', async () => withOffline(async f => {
  await assert.rejects(f.fetchImpl(API_BASE + '/coins/unrecorded/market_chart?days=365'), /Unrecorded request/);
}));
test('offline adapter rejects unknown token mint instead of inventing a missing price', async () => withOffline(async f => {
  await assert.rejects(f.fetchImpl(API_BASE + '/onchain/simple/networks/solana/token_price/unknown?include_total_reserve_in_usd=true'), /Unrecorded request/);
}));
test('offline adapter cannot reach any other origin', async () => withOffline(async f => {
  await assert.rejects(f.fetchImpl('https://example.test/coins/synthetic'), /Unrecorded origin/);
}));

test('client waits 10 s on the first attempt and 8 s on the retry', async () => {
  const saved = AbortSignal.timeout, durations = [];
  AbortSignal.timeout = ms => { durations.push(ms); return new AbortController().signal; };
  try {
    let calls = 0;
    const c = createClient({ fetchImpl: async () => { if (++calls === 1) throw new DOMException('slow', 'TimeoutError'); return ok({ source }); },
      getApiKey: () => SECRET, cache: new Map(), retryWait: async () => {} });
    await c.get('/test'); assert.deepEqual(durations, [10000, 8000]);
  } finally { AbortSignal.timeout = saved; }
});
test('a successful upstream body that echoes the key is rejected before caching', async () => {
  const cache = new Map();
  const c = createClient({ fetchImpl: async () => ok({ data: { name: SECRET } }), getApiKey: () => SECRET, cache });
  await assert.rejects(c.get('/test'), error503); assert.equal(cache.size, 0);
});
test('balances with no holdings give a short answer without attempting a swap', async () => {
  const body = structuredClone(balanceFixture.body);
  Object.assign(body.data.attributes, { balances: [], total_value_usd: '0', total_holdings: 0 });
  const f = fake({ balances: body }); const a = await runCheck(input(), f.deps);
  assert.equal(a.funnel.walletShows, 0); assert.equal(a.funnel.worstStretch, 0);
  assert.equal(a.protect.possible, false); assert.deepEqual(a.notChecked, { count: 0, valueLocal: 0 });
});
test('short-history tokens retain their sale value but contribute zero to worstStretch', async () => {
  const f = fake({ handler: async path => path.includes('/solana/market_chart') ? ok(chart(series(() => 100, 29))) : undefined });
  const a = await runCheck(stated({ holdings: [{ mint: SOL.mint, amount: 10 }] }), f.deps);
  assert.equal(a.holdings[0].reason, 'new: under 30 days of prices, counted as zero'); assert.equal(a.holdings[0].historyDays, 29);
  assert.ok(a.holdings[0].couldSellLocal > 0); assert.ok(a.funnel.couldSellNow > 0); assert.equal(a.funnel.worstStretch, 0);
});
test('funnel couldSellNow is the sum of all row sale caps, including unchecked tokens', async () => {
  const body = structuredClone(balanceFixture.body);
  body.data.attributes.balances.push(rawBalance({ address: TOKENS[4].mint, token_type: 'spl', balance: '0.001', coingecko_coin_id: TOKENS[4].coinId, value_usd: '0.1' }));
  const f = fake({ balances: body }); const a = await runCheck(input({ bill: 1 }), f.deps);
  approx(a.funnel.couldSellNow, a.holdings.reduce((n, h) => n + h.couldSellLocal, 0), 1e-8);
});
test('notChecked reports omitted balance value and preserves the displayed wallet total', async () => {
  const body = structuredClone(balanceFixture.body);
  Object.assign(body.data.attributes, { total_value_usd: '1110', total_holdings: 4 });
  const f = fake({ balances: body }); const a = await runCheck(input({ bill: 1 }), f.deps);
  approx(a.notChecked.valueLocal, 10 * a.rate.usdToLocal); assert.equal(a.notChecked.count, 2);
  approx(a.funnel.walletShows, 1110 * a.rate.usdToLocal);
});
test('missing FX history fails plainly instead of using current FX for the past', async () => {
  const f = fake({ handler: async (path, u) => path.includes('/usd-coin/market_chart') && u.searchParams.get('vs_currency') === 'ars' ? ok({ prices: [] }) : undefined });
  await assert.rejects(runCheck(stated(), f.deps), error503);
});
test('live ticker pagination refuses to silently truncate at its bound', async () => {
  const c = { get: async path => path === '/simple/price' ? reference : { tickers: Array.from({ length: 100 }, () => ticker()) } };
  await assert.rejects(loadRate('ARS', c, NOW), error503);
});
test('protect recomputes the 99 percent cut after reducing SOL', async () => {
  // Slippage reduces the total enough for this token to cross the one-percent cutoff.
  const body = structuredClone(balanceFixture.body);
  body.data.attributes.balances = [rawBalance(), rawBalance({ address: TOKENS[4].mint, token_type: 'spl', balance: '1', price_usd: '10.09', value_usd: '10.09', coingecko_coin_id: TOKENS[4].coinId })];
  Object.assign(body.data.attributes, { total_value_usd: '1010.09', total_holdings: 2 });
  const wallet = fake({ balances: body });
  const b = await runCheck(input({ bill: 100000 }), wallet.deps);
  assert.equal(b.holdings.find(h => h.mint === TOKENS[4].mint).reason, 'small: counted as zero');
  assert.ok(wallet.requests.some(r => r.path.includes(TOKENS[4].coinId)));
});
test('overflowed position values fail plainly rather than returning NaN or Infinity', () => assert.throws(() => saleCap(1e308, 100, 1e6), error503));
test('live savings converts gold with historical USDC/USD instead of a fixed peg', async () => {
  const requests = [];
  const client = { get: async (path, q) => {
    requests.push({ path, q });
    const values = path.includes('pax-gold') ? series(() => 10, 1095)
      : q.vs_currency === 'usd' ? series(i => i < 730 ? 1 : 0.5, 1095) : series(() => 100, 1095);
    return chart(values);
  } };
  const table = await buildSavings(client, NOW);
  assert.equal(table._meta.goldUsdProxy, false); assert.equal(table.ARS.rows[1].change1y, 100);
  assert.ok(requests.some(r => r.path.includes('usd-coin') && r.q.vs_currency === 'usd' && r.q.days === 1095));
});
test('offline savings proxy is explicitly marked in derived metadata', async () => {
  const client = { get: async () => chart(series(() => 100, 1095)) };
  const table = await buildSavings(client, NOW, { usdProxy: true }); assert.equal(table._meta.goldUsdProxy, true);
});
test('the recorded ARS premium survives normalization (Binance 1736.1 vs reference 1616.9)', () => {
  const r = selectRate('ARS', [ticker(1736.1, { converted_last: { usd: 1.074 } })], { 'usd-coin': { usd: 1, ars: 1616.9 }, tether: { usd: 0.9992 } }, NOW);
  approx(r.usdToLocal, 1736.1 / 0.9992); assert.ok(r.gapPct > 7 && r.gapPct < 8);
});

// Frozen or non-transferable token accounts, read from Solana: they stay in "Wallet shows" but cannot pay the bill.
const { lockedFromAccounts, loadLockedMints, TOKEN_PROGRAM_IDS, FROZEN_REASON, NON_TRANSFERABLE_REASON, LOCK_CHECK_NOTE } =
  await import('../lib/server/token-accounts.mjs');
const tokenAccount = (mint, uiAmountString, extra = {}) => ({ pubkey: 'x', account: { data: { parsed: { info: {
  mint, owner: SOL.nativeAddress, state: 'initialized', tokenAmount: { uiAmountString }, ...extra } } } } });

test('token accounts: frozen and non-transferable accounts that hold tokens are locked, others are not', () => {
  const locked = lockedFromAccounts([
    tokenAccount('MintFrozen', '5', { state: 'frozen' }),
    tokenAccount('MintFrozen', '2', { state: 'frozen' }),
    tokenAccount('MintSoulbound', '1', { extensions: [{ extension: 'immutableOwner' }, { extension: 'nonTransferableAccount' }] }),
    tokenAccount('MintEmptyFrozen', '0', { state: 'frozen' }),
    tokenAccount('MintNormal', '9', { extensions: [{ extension: 'transferHookAccount' }] }),
    { account: { data: { parsed: null } } },
  ]);
  assert.deepEqual([...locked.keys()].sort(), ['MintFrozen', 'MintSoulbound']);
  assert.deepEqual(locked.get('MintFrozen'), { amount: 7, reason: FROZEN_REASON });
  assert.deepEqual(locked.get('MintSoulbound'), { amount: 1, reason: NON_TRANSFERABLE_REASON });
});

test('a locked holding keeps its value in "Wallet shows" and counts only what can move', () => {
  const base = { symbol: 'T', name: 'T', coinId: 't', priceUsd: 2, reserveUsd: 1e12 };
  const [full, part, free] = prepareHoldings([
    { ...base, mint: 'A', amount: 10, lockedAmount: 10, lockReason: FROZEN_REASON },
    { ...base, mint: 'B', amount: 10, lockedAmount: 4, lockReason: FROZEN_REASON },
    { ...base, mint: 'C', amount: 10 },
  ]);
  assert.equal(full.valueUsd, 20); assert.equal(full.couldSellUsd, 0); assert.equal(full.counted, false); assert.equal(full.reason, FROZEN_REASON);
  assert.equal(part.valueUsd, 20); approx(part.couldSellUsd, 12, 1e-6); assert.equal(part.reason, null);
  approx(free.couldSellUsd, 20, 1e-6);
});

test('a frozen USDC account counts as zero, and no swap into it is offered', async () => {
  const f = fake();
  const before = await runCheck(input(), f.deps);
  const frozen = await runCheck(input(), { ...f.deps,
    loadLockedMints: async () => ({ checked: true, locked: new Map([[TARGETS.USDC.mint, { amount: 100, reason: FROZEN_REASON }]]) }) });
  const usdc = frozen.holdings.find(h => h.mint === TARGETS.USDC.mint);
  assert.equal(usdc.reason, FROZEN_REASON); assert.equal(usdc.counted, false); assert.equal(usdc.couldSellLocal, 0);
  approx(frozen.funnel.walletShows, before.funnel.walletShows, 1e-6);
  assert.ok(frozen.funnel.couldSellNow < before.funnel.couldSellNow);
  assert.equal(frozen.verdict, 'short'); assert.equal(frozen.protect, null);
  assert.ok(frozen.notes.some(n => n.includes('USDC in this wallet is frozen')));
});

test('when Solana does not answer, nothing is left out and the answer says so', async () => {
  const f = fake();
  const before = await runCheck(input(), f.deps);
  const unknown = await runCheck(input(), { ...f.deps, loadLockedMints: async () => ({ checked: false, locked: new Map() }) });
  approx(unknown.funnel.couldSellNow, before.funnel.couldSellNow, 1e-6);
  assert.ok(unknown.notes.includes(LOCK_CHECK_NOTE)); assert.ok(!before.notes.includes(LOCK_CHECK_NOTE));
  assert.equal(unknown.protect.possible, before.protect.possible);
});

test('token accounts are read with one jsonParsed call per token program; an error means unchecked', async () => {
  const calls = [];
  const rpc = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), method: init.method });
    return ok({ jsonrpc: '2.0', id: 1, result: { value: [tokenAccount('MintFrozen', '3', { state: 'frozen' })] } });
  };
  const result = await loadLockedMints('Wallet111', { fetchImpl: rpc, rpcUrl: 'https://rpc.test' });
  assert.equal(result.checked, true); assert.equal(result.locked.get('MintFrozen').amount, 6);
  assert.deepEqual(calls.map(c => c.body.params[1].programId).sort(), [...TOKEN_PROGRAM_IDS].sort());
  for (const c of calls) {
    assert.equal(c.method, 'POST'); assert.equal(c.url, 'https://rpc.test');
    assert.equal(c.body.method, 'getTokenAccountsByOwner'); assert.equal(c.body.params[0], 'Wallet111');
    assert.equal(c.body.params[2].encoding, 'jsonParsed');
  }
  const limited = await loadLockedMints('Wallet111', { fetchImpl: async () => new Response('busy', { status: 429 }), rpcUrl: 'https://rpc.test' });
  assert.deepEqual(limited, { checked: false, locked: new Map() });
  const thrown = await loadLockedMints('Wallet111', { fetchImpl: async () => { throw new TypeError('network'); }, rpcUrl: 'https://rpc.test' });
  assert.equal(thrown.checked, false);
});

test('the stretch map has one mark per stretch, matches the count, and is dated from the first to the last stretch', async () => {
  const { stretchStrip } = await import('../lib/ui/format.mjs');
  const f = fake();
  const a = await runCheck(input(), f.deps);
  const { shortMap, shortStretches, windowsChecked, firstStart, lastStart, worstWindow } = a.funnel;
  assert.match(shortMap, /^[01]+$/); assert.equal(shortMap.length, windowsChecked);
  assert.equal([...shortMap].filter(c => c === '1').length, shortStretches);
  assert.equal(Date.parse(lastStart) - Date.parse(firstStart), (windowsChecked - 1) * DAY);
  const worstIndex = (Date.parse(worstWindow.start) - Date.parse(firstStart)) / DAY;
  assert.equal(shortMap[worstIndex], a.verdict === 'short' ? '1' : '0');
  const covered = await runCheck(input({ bill: 1 }), f.deps);
  assert.equal(covered.verdict, 'covered'); assert.ok(!covered.funnel.shortMap.includes('1'));
  const strip = stretchStrip(a);
  assert.equal(strip.cells.length, windowsChecked); assert.equal(strip.cells.filter(Boolean).length, shortStretches);
  assert.match(strip.caption, /^Each mark is one \d+-day stretch of the past year, replayed in ARS with CoinGecko prices\.$/);
  for (const broken of [{ shortMap: '012' }, { shortMap: shortMap + '0' }, { shortStretches: shortStretches + 1 }, { firstStart: 'x' }]) {
    assert.equal(stretchStrip({ ...a, funnel: { ...a.funnel, ...broken } }), null, JSON.stringify(Object.keys(broken)));
  }
  assert.equal(stretchStrip({ ...a, funnel: { ...a.funnel, shortMap: undefined } }), null);
});

test('wallet and stated checks load sale quotes once, after locks, and reuse the quoted ratio during sizing', async () => {
  for (const payload of [input(), stated()]) {
    const f = fake(); let calls=0;
    const a=await runCheck(payload,{...f.deps,
      loadLockedMints:async()=>({checked:true,locked:new Map([[SOL.mint,{amount:1,reason:'locked'}]])}),
      loadSaleQuotes:async holdings=>{
        calls++;
        const sol=holdings.find(h=>h.mint===SOL.mint);
        assert.equal(sol.lockedAmount,payload.wallet?1:undefined);
        return new Map([[SOL.mint,{status:'quoted',couldSellUsd:(sol.amount-(sol.lockedAmount||0))*80,impactPct:20}]]);
      },
    });
    assert.equal(calls,1); assert.equal(a.holdings.find(h=>h.mint===SOL.mint).saleSource,'jupiter');
    if (!payload.wallet) {
      assert.equal(a.protect.possible,true);
      const p=a.protect;
      approx(p.after.worstStretch,((10-p.solEstimate)*80*0.5+100+Number(p.outAmount))*a.rate.usdToLocal,1e-6);
    } else assert.equal(a.protect.possible,false); // Partially locked source is not swapped.
  }
});

test('unanswered sale quotes are disclosed and use the unchanged pool rule; no route is zero', async () => {
  const f=fake();
  const ordinary=await runCheck(stated(),f.deps);
  const a=await runCheck(stated(),{...f.deps,loadSaleQuotes:async()=>new Map([[SOL.mint,{status:'unanswered'}]])});
  const sol=a.holdings.find(h=>h.mint===SOL.mint);
  approx(sol.couldSellLocal,ordinary.holdings.find(h=>h.mint===SOL.mint).couldSellLocal);
  assert.equal(sol.saleSource,'pool');
  assert.ok(a.notes.includes("Jupiter did not answer for 1 token; their sale value uses CoinGecko's pool-reserve estimate."));
  const blocked=await runCheck(stated(),{...f.deps,loadSaleQuotes:async()=>new Map([[SOL.mint,{status:'no_route'}]])});
  assert.equal(blocked.holdings.find(h=>h.mint===SOL.mint).reason,'no route to sell on Jupiter: counted as zero');
  assert.equal(blocked.protect.possible,false);
});

test('stated checks protect with the token causing the largest joint loss and keep SOL for fees', async () => {
  const jup=TOKENS.find(t=>t.symbol==='JUP');
  const f=fake({handler:path=>{
    if (!path.includes('/token_price/')) return;
    const body=structuredClone(priceFixture.body);
    body.data.attributes.token_prices[jup.mint]='1'; body.data.attributes.total_reserve_in_usd[jup.mint]='1000000000';
    return ok(body);
  }});
  const payload=stated({holdings:[{mint:SOL.mint,amount:0.02},{mint:jup.mint,amount:1000}]});
  let calls=0;
  const a=await runCheck(payload,{...f.deps,loadSaleQuotes:async()=>{calls++;return new Map([[jup.mint,{status:'quoted',couldSellUsd:800,impactPct:20}]]);}});
  assert.equal(calls,1); assert.equal(a.protect.possible,true); assert.equal(a.protect.fromMint,jup.mint);
  assert.equal(a.protect.fromSymbol,'JUP'); assert.equal(a.protect.fromDecimals,6);
  approx(a.protect.riskShare,a.holdings.find(h=>h.mint===jup.mint).couldSellLocal*0.5/(a.funnel.couldSellNow-a.funnel.worstStretch));
  assert.equal(a.protect.solEstimate,0); assert.equal(a.protect.solLimit,0);
  assert.ok(a.protect.inputLimit<=1000); assert.ok(a.protect.inputEstimate>0);
  assert.equal(a.protect.after.verdict,'covered');
  const poor=await runCheck({...payload,holdings:[{mint:SOL.mint,amount:0.019},{mint:jup.mint,amount:1000}]},f.deps);
  assert.equal(poor.protect.possible,false);
});

test('strip runs merge equal neighbours and keep every cell', async () => {
  const { stripRuns } = await import('../lib/ui/format.mjs');
  const runs = stripRuns({ cells: [false, false, true, true, false], filled: [true, false, false, false, false] });
  assert.deepEqual(runs, [{ x: 0, width: 1, short: false, filled: true }, { x: 1, width: 1, short: false, filled: false },
    { x: 2, width: 2, short: true, filled: false }, { x: 4, width: 1, short: false, filled: false }]);
  assert.equal(runs.reduce((s, r) => s + r.width, 0), 5);
});

// Token-2022 mint rules: paused by the issuer, transfer fees, permanent delegates and transfer hooks.
const { mintRulesFromAccounts, loadMintRules, PAUSED_REASON, RULES_CHECK_NOTE } = await import('../lib/server/token-accounts.mjs');
const T22 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const mintAccount = (owner, extensions) => ({ owner, data: { parsed: { type: 'mint', info: { decimals: 6, extensions } } } });

test('mint rules: paused, the higher transfer fee, delegate and an active hook are read; plain and inactive ones are not', () => {
  const rules = mintRulesFromAccounts(['P', 'F', 'D', 'H', 'Inactive', 'Spl', 'Missing'], [
    mintAccount(T22, [{ extension: 'pausableConfig', state: { authority: 'a', paused: true } }]),
    mintAccount(T22, [{ extension: 'transferFeeConfig', state: { newerTransferFee: { epoch: 9, maximumFee: 5, transferFeeBasisPoints: 150 },
      olderTransferFee: { epoch: 8, maximumFee: 5, transferFeeBasisPoints: 300 } } }]),
    mintAccount(T22, [{ extension: 'permanentDelegate', state: { delegate: 'd' } }]),
    mintAccount(T22, [{ extension: 'transferHook', state: { authority: 'a', programId: 'Prog111' } }]),
    mintAccount(T22, [{ extension: 'pausableConfig', state: { paused: false } }, { extension: 'transferHook', state: { programId: null } },
      { extension: 'transferFeeConfig', state: { newerTransferFee: { transferFeeBasisPoints: 0 }, olderTransferFee: { transferFeeBasisPoints: 0 } } }]),
    mintAccount('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', [{ extension: 'pausableConfig', state: { paused: true } }]),
    null,
  ]);
  assert.deepEqual(Object.fromEntries(rules), {
    P: { paused: true, feeBps: 0, delegate: false, hook: false },
    F: { paused: false, feeBps: 300, delegate: false, hook: false },
    D: { paused: false, feeBps: 0, delegate: true, hook: false },
    H: { paused: false, feeBps: 0, delegate: false, hook: true },
  });
});

test('mint rules are read in chunks of 100 with getMultipleAccounts; any error means unchecked', async () => {
  const calls = [];
  const mints = Array.from({ length: 150 }, (_, i) => `M${i}`);
  const rpc = async (url, init) => {
    const body = JSON.parse(init.body); calls.push(body);
    return ok({ result: { value: body.params[0].map(m => m === 'M120' ? mintAccount(T22, [{ extension: 'pausableConfig', state: { paused: true } }]) : null) } });
  };
  const result = await loadMintRules([...mints, 'M0'], { fetchImpl: rpc, rpcUrl: 'https://rpc.test' });
  assert.equal(result.checked, true); assert.deepEqual([...result.rules.keys()], ['M120']);
  assert.deepEqual(calls.map(c => [c.method, c.params[0].length, c.params[1].encoding]), [['getMultipleAccounts', 100, 'jsonParsed'], ['getMultipleAccounts', 50, 'jsonParsed']]);
  const short = await loadMintRules(['A', 'B'], { fetchImpl: async () => ok({ result: { value: [null] } }), rpcUrl: 'https://rpc.test' });
  assert.deepEqual(short, { checked: false, rules: new Map() });
  const thrown = await loadMintRules(['A'], { fetchImpl: async () => { throw new TypeError('network'); }, rpcUrl: 'https://rpc.test' });
  assert.equal(thrown.checked, false);
});

test('a paused token counts as zero, a transfer fee comes off the sale value, and each rule is named in the notes', async () => {
  const f = fake();
  const rules = new Map([[TARGETS.USDC.mint, { paused: false, feeBps: 200, delegate: true, hook: true }]]);
  const before = await runCheck(input(), f.deps);
  const withFee = await runCheck(input(), { ...f.deps, loadMintRules: async () => ({ checked: true, rules }) });
  const usdcBefore = before.holdings.find(h => h.mint === TARGETS.USDC.mint), usdc = withFee.holdings.find(h => h.mint === TARGETS.USDC.mint);
  approx(usdc.couldSellLocal, usdcBefore.couldSellLocal * 0.98, 1e-6);
  approx(withFee.funnel.walletShows, before.funnel.walletShows, 1e-6);
  assert.ok(withFee.notes.includes('USDC takes up to 2% of every transfer; its sale value has that taken off.'));
  assert.ok(withFee.notes.includes("USDC's issuer can move it out of any wallet (a permanent delegate)."));
  assert.ok(withFee.notes.includes("USDC runs its issuer's program on every transfer, which can stop a sale."));
  const paused = await runCheck(input(), { ...f.deps, loadMintRules: async () => ({ checked: true, rules: new Map([[TARGETS.USDC.mint, { paused: true, feeBps: 0, delegate: false, hook: false }]]) }) });
  const p = paused.holdings.find(h => h.mint === TARGETS.USDC.mint);
  assert.equal(p.reason, PAUSED_REASON); assert.equal(p.counted, false); assert.equal(p.couldSellLocal, 0);
  approx(paused.funnel.walletShows, before.funnel.walletShows, 1e-6);
  const unknown = await runCheck(input(), { ...f.deps, loadMintRules: async () => ({ checked: false, rules: new Map() }) });
  approx(unknown.funnel.couldSellNow, before.funnel.couldSellNow, 1e-6);
  assert.ok(unknown.notes.includes(RULES_CHECK_NOTE)); assert.ok(!before.notes.includes(RULES_CHECK_NOTE));
  // Stated holdings (samples) are checked too.
  let asked = null;
  await runCheck(stated(), { ...f.deps, loadMintRules: async mints => { asked = mints; return { checked: true, rules: new Map() }; } });
  assert.ok(asked.includes(SOL.mint) && asked.includes(TARGETS.USDC.mint));
});

// Net cash to the bill: half the exchanges' buy-sell gap plus an optional exchange fee.
test('sell cost is half the median buy-sell gap of the tickers used for the rate', () => {
  const tickers = [ticker(100, { bid_ask_spread_percentage: 0.2 }), ticker(110, { market: { identifier: 'bitso', name: 'Bitso' }, bid_ask_spread_percentage: 0.6 }),
    ticker(120, { base: 'USDC', bid_ask_spread_percentage: 25 }), ticker(130, { is_anomaly: true, bid_ask_spread_percentage: 0.01 }), ticker(105, { base: 'USDC' })];
  const rate = selectRate('ARS', tickers, reference, NOW);
  approx(rate.sellCostPct, 0.2); assert.equal(rate.spreadsUsed, 2); // 25% (implausible) and the outlier are left out
  const none = selectRate('ARS', [ticker(100)], reference, NOW);
  assert.equal(none.sellCostPct, 0); assert.equal(none.spreadsUsed, 0);
});

test('an exchange fee is validated, carried in the check URL and kept off when not set', () => {
  const base = { currency: 'ARS', bill: 1000, dueDate: utcDay(NOW + 10 * DAY), wallet: SOL.nativeAddress };
  assert.equal(validateInput({ ...base, exchangeFeePct: 1.5 }, NOW).exchangeFeePct, 1.5);
  assert.equal('exchangeFeePct' in validateInput(base, NOW), false);
  assert.equal('exchangeFeePct' in validateInput({ ...base, exchangeFeePct: 0 }, NOW), false);
  for (const bad of [-1, 10.5, NaN, '2']) assert.throws(() => validateInput({ ...base, exchangeFeePct: bad }, NOW), e => e.code === 'invalid_fee');
  const q = { c: 'ARS', b: '1000', d: base.dueDate, w: SOL.nativeAddress };
  assert.equal(validateCheckParams({ ...q, x: '1,5' }, { now: () => NOW }).input.exchangeFeePct, 1.5);
  assert.equal('exchangeFeePct' in validateCheckParams({ ...q, x: '' }, { now: () => NOW }).input, false);
  for (const bad of ['12', 'abc', '1.234', '-1']) assert.equal(validateCheckParams({ ...q, x: bad }, { now: () => NOW }).errors.fee, 'Enter an exchange fee from 0 to 10%.');
  assert.match(buildCheckSubmission({ currency: 'ARS', bill: '1,000', dueDate: base.dueDate, wallet: SOL.nativeAddress, exchangeFeePct: '1.5' }), /&x=1\.5$/);
  assert.doesNotMatch(buildCheckSubmission({ currency: 'ARS', bill: '1000', dueDate: base.dueDate, wallet: SOL.nativeAddress }), /x=/);
});

test('the bill is checked against what the wallet turns into after the off-ramp; the switch turns it off', async () => {
  const f = fake();
  const plain = await runCheck(input(), f.deps);
  assert.equal(plain.rate.offrampPct, 0); // the fake tickers show no buy-sell gap
  const withFee = await runCheck(input({ exchangeFeePct: 2 }), f.deps);
  assert.equal(withFee.rate.offrampPct, 2); assert.equal(withFee.inputs.exchangeFeePct, 2);
  approx(withFee.funnel.couldSellNow, plain.funnel.couldSellNow * 0.98, 1e-6);
  approx(withFee.funnel.worstStretch, plain.funnel.worstStretch * 0.98, 1e-6);
  approx(withFee.funnel.walletShows, plain.funnel.walletShows, 1e-6);
  approx(withFee.holdings.reduce((s, h) => s + h.couldSellLocal, 0), withFee.funnel.couldSellNow, 1e-6);
  approx(withFee.holdings.reduce((s, h) => s + h.valueLocal, 0), plain.holdings.reduce((s, h) => s + h.valueLocal, 0), 1e-6);
  if (withFee.protect?.possible && !withFee.protect.limitReason) assert.ok(withFee.protect.after.worstStretch >= withFee.inputs.bill);
  const saved = process.env.NEXT_PUBLIC_COVERED_EXTRAS;
  try {
    process.env.NEXT_PUBLIC_COVERED_EXTRAS = 'off';
    const off = await runCheck(input({ exchangeFeePct: 2 }), f.deps);
    assert.equal(off.rate.offrampPct, 0); approx(off.funnel.couldSellNow, plain.funnel.couldSellNow, 1e-6);
  } finally { if (saved === undefined) delete process.env.NEXT_PUBLIC_COVERED_EXTRAS; else process.env.NEXT_PUBLIC_COVERED_EXTRAS = saved; }
});
