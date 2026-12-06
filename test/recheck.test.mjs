import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, readdir } from 'node:fs/promises';
import { openSync, closeSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const MODULE_URL = new URL('../scripts/recheck.mjs', import.meta.url);
const SCRIPT = fileURLToPath(MODULE_URL);
const PUBLISHED_DATA = process.env.RECHECK_PUBLISHED_DATA ?? fileURLToPath(new URL('../data/', import.meta.url));
const DEFAULT_DATA = fileURLToPath(new URL('../data/', MODULE_URL));
const TEMP_PREFIX = join(tmpdir(), 'recheck-test-');
const MISSING_DATA = join(tmpdir(), 'recheck-test-no-such-data');
const FILES = { published: 'recheck.json', answers: 'samples.json', preload: 'fake-fetch.mjs',
  stdout: 'stdout.txt', stderr: 'stderr.txt' };
const { DAY, calendar, dailyPrices, exchangeRates, summarize, replay, createPriceClient, parseArgs, run } = await import(MODULE_URL);
const TODAY = Date.parse('2026-12-05T00:00:00Z');
const AS_OF = '2026-12-05T17:37:00.950Z';
const START = TODAY - 364 * DAY;
const DEMO_KEY = 'DEMO_SENTINEL_DO_NOT_LEAK_62X';
const PRO_KEY = 'PRO_SENTINEL_DO_NOT_LEAK_93Y';
const KEY_PATH = join(tmpdir(), `recheck-test-${DEMO_KEY}-missing`);
const day = time => new Date(time).toISOString().slice(0, 10);
const add = (start, days) => day(Date.parse(start) + days * DAY);
const seriesAt = entries => new Map(entries.map(([i, price]) => [START + i * DAY, price]));
const smallSample = (window = 1, holdings = [{ coinId: 'risk', weight: 1 }]) => ({
  asOf: AS_OF, window, holdings, couldSellNow: 100, bill: 75,
});

// An independent, closed-form oracle: only the USD USDC price changes, on day 180.
// FX halves at that boundary, so risk loses half across 21 starts; USDC stays flat
// in ARS. The uncounted tenth always contributes zero.
function fixture(asOf = AS_OF) {
  const end = Math.floor(Date.parse(asOf) / DAY) * DAY;
  const start = end - 364 * DAY;
  const firstShort = day(start + 159 * DAY);
  const lastShort = day(start + 179 * DAY);
  const worstWindow = { start: firstShort, end: day(start + 180 * DAY) };
  const holdings = [
    { symbol: 'RISK', coinId: 'risk', weight: 0.75, counted: true },
    { symbol: 'USDC', coinId: 'usd-coin', weight: 0.15, counted: true },
  ];
  const shortMap = '0'.repeat(159) + '1'.repeat(21) + '0'.repeat(164);
  const fillMap = '0'.repeat(344);
  const drops = [{ firstStart: firstShort, lastStart: lastShort, observed: true }];
  const observed = { stretches: 344, shortStretches: 21, worst: 525, worstStart: firstShort };
  const sample = {
    answerKey: '0', asOf, yearStart: day(start), window: 21, currency: 'ARS', bill: 800, couldSellNow: 1_000,
    holdings, uncountedWeight: 0.1,
    stretchValues: Array.from({ length: 344 }, (_, i) => i >= 159 && i <= 179 ? 525 : 900),
    fillMap, shortMap, worst: { value: 525, ...worstWindow }, shortBy: 275, spare: 0, verdict: 'short', drops, observed,
    afterSwap: { couldSellNow: 1_000, holdings: [
      { symbol: 'RISK', coinId: 'risk', weight: 0.1 },
      { symbol: 'USDC', coinId: 'usd-coin', weight: 0.8 },
    ], uncountedWeight: 0.1, worst: 850 },
  };
  const answer = {
    asOf, inputs: { currency: 'ARS', window: 21, bill: 800, sampleId: 'ars' },
    verdict: 'short', shortBy: 275, spare: 0,
    funnel: {
      couldSellNow: 1_000, worstStretch: 525, worstWindow, windowsChecked: 344, shortStretches: 21,
      shortMap, fillMap, filledStretches: 0, firstStart: day(start), lastStart: day(start + 343 * DAY),
      shortDrops: structuredClone(drops),
      observed: { stretches: 344, shortStretches: 21, worst: 525, firstStart: day(start),
        worstWindow, worstIsObserved: true },
    },
    holdings: [
      { symbol: 'RISK', coinId: 'risk', couldSellLocal: 750, counted: true },
      { symbol: 'USDC', coinId: 'usd-coin', couldSellLocal: 150, counted: true },
      { symbol: 'CASH', coinId: null, couldSellLocal: 100, counted: false },
    ],
    protect: { after: { worstStretch: 850, verdict: 'covered' } },
  };
  const cohort = {
    asOf, yearStart: day(start), window: 21, currency: 'usd', january: { from: '2026-01-01', to: '2026-01-31' },
    published: { of: 4, short: { 2: 1, 1.5: 2, 1.25: 3 } },
    realPriceSet: { wallets: 4, short: { 2: 1, 1.5: 2, 1.25: 3 } },
    wallets: [
      { id: 'w1', holdings: [{ symbol: 'RISK', coinId: 'risk', weight: 0.4 }], uncountedWeight: 0.6, janMin: 0.4, janMinReal: 0.4 },
      { id: 'w2', holdings: [{ symbol: 'RISK', coinId: 'risk', weight: 0.6 }], uncountedWeight: 0.4, janMin: 0.6, janMinReal: 0.6 },
      { id: 'w3', holdings: [{ symbol: 'RISK', coinId: 'risk', weight: 0.9 }], uncountedWeight: 0.1, janMin: 0.9, janMinReal: 0.9 },
      { id: 'w4', holdings: [{ symbol: 'CHAIN', coinId: null, weight: 1 }], uncountedWeight: 0, janMin: 0.7, janMinReal: 0.7 },
    ],
  };
  const bodies = new Map([
    ['risk/usd', { prices: Array.from({ length: 365 }, (_, i) => [start + i * DAY, 100]) }],
    ['usd-coin/usd', { prices: Array.from({ length: 365 }, (_, i) => [start + i * DAY, i < 180 ? 2 : 4]) }],
    ['usd-coin/ars', { prices: Array.from({ length: 365 }, (_, i) => [start + i * DAY, 20]) }],
  ]);
  return { published: { _meta: { tolerancePct: 0.5 }, samples: { ars: sample }, cohort }, answers: [answer], bodies };
}

function realPriceFixture() {
  const data = fixture();
  const c = data.published.cohort;
  c.wallets = [
    { id: 'filled', holdings: [{ coinId: 'empty', weight: 1 }], uncountedWeight: 0, janMin: 0, janMinReal: null },
    { id: 'partly', holdings: [{ coinId: 'partial', weight: 1 }], uncountedWeight: 0, janMin: 0.25, janMinReal: 0.5 },
  ];
  c.published = { of: 2, short: { 2: 2, 1.5: 2, 1.25: 2 } };
  c.realPriceSet = { wallets: 1, short: { 2: 0, 1.5: 1, 1.25: 1 } };
  data.bodies.set('empty/usd', { prices: [] });
  // Day 47 missing fills January starts 26 and 47. Their stand-in is 0.25
  // from outside January (100 -> 121); the real January minimum is 0.5 (29 -> 50).
  data.bodies.set('partial/usd', { prices: Array.from({ length: 365 }, (_, i) =>
    [START + i * DAY, i === 121 ? 25 : i === 50 ? 50 : 100]).filter(([time]) => time !== START + 47 * DAY) });
  return data;
}

async function files(t, data = fixture()) {
  const dir = await mkdtemp(TEMP_PREFIX);
  t.after(() => rm(dir, { recursive: true, force: true }));
  const save = async () => {
    await writeFile(join(dir, FILES.published), JSON.stringify(data.published));
    await writeFile(join(dir, FILES.answers), JSON.stringify(data.answers));
  };
  await save();
  return { dir, data, save };
}

function fakeClock() {
  let time = TODAY;
  const delays = [];
  return { now: () => time, wait: async ms => { delays.push(ms); time += ms; }, delays };
}

function fakeFetch(bodies, clock, pro = true) {
  const requests = [];
  const fetch = async (input, options) => {
    const url = new URL(input);
    assert.equal(url.origin, pro ? 'https://pro-api.coingecko.com' : 'https://api.coingecko.com');
    assert.deepEqual(options.headers, { [pro ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key']: pro ? PRO_KEY : DEMO_KEY });
    assert.equal(url.searchParams.get('interval'), 'daily');
    assert.ok(!input.includes(PRO_KEY) && !input.includes(DEMO_KEY));
    const coin = decodeURIComponent(url.pathname.split('/')[4]);
    const currency = url.searchParams.get('vs_currency');
    const body = bodies.get(`${coin}/${currency}`);
    assert.ok(body, `Unexpected series ${coin}/${currency}`);
    const days = Number(url.searchParams.get('days'));
    if (!pro) assert.ok(days <= 365);
    requests.push({ time: clock.now(), coin, currency, days });
    // Emulate the requested reach and append an untrustworthy live tail point.
    const earliest = Math.floor(clock.now() / DAY) * DAY - (days - 1) * DAY;
    return { status: 200, json: async () => ({ prices: [
      ...body.prices.filter(([time]) => time >= earliest), [clock.now() + 1_234, 0.000001],
    ] }) };
  };
  return { fetch, requests };
}

async function invoke(dir, options = {}) {
  let stdout = '', stderr = '';
  const { args = [], ...dependencies } = options;
  const code = await run({ argv: ['--data', dir, '--json', ...args], env: {},
    fetch: () => { throw new Error('Tests must never access the network'); },
    now: () => TODAY, stdout: text => { stdout += text; }, stderr: text => { stderr += text; }, ...dependencies });
  return { code, stdout, stderr, report: JSON.parse(stdout) };
}

test('calendar floors UTC and includes 365 days and 365 minus W stretches', () => {
  const c = calendar('2026-12-05T23:59:59.999Z', 21);
  assert.deepEqual(c, { end: TODAY, yearStart: START, window: 21, count: 344 });
  assert.equal(day(c.yearStart + (c.count - 1 + c.window) * DAY), '2026-12-05');
  assert.equal(calendar('2024-03-01T04:00:00Z', 60).count, 305);
});

test('missing holding days use its own worst, never a forward fill', () => {
  const prices = new Map([['risk', seriesAt([[0, 100], [1, 80], [3, 200], [4, 100]])]]);
  const result = replay(smallSample(), prices);
  assert.equal(result.values[0], 80);
  assert.equal(result.values[1], 50); // A forward fill would produce 100 here.
  assert.equal(result.values[2], 50);
  assert.equal(result.values[3], 50);
  assert.equal(result.fillMap.slice(0, 4), '0110');
});

test('a missing end price alone marks a stretch filled', () => {
  const result = replay(smallSample(2), new Map([['risk', seriesAt([[0, 10], [2, 10], [3, 5]])]]));
  assert.equal(result.fillMap[2], '1'); // Day 2 exists; day 4 does not.
  assert.equal(result.values[2], 100); // Its only available two-day ratio is 1.
  assert.equal(result.fillMap[0], '0');
});

test('an exact tie prefers real prices, then the earliest stretch', () => {
  const result = replay(smallSample(), new Map([['risk', seriesAt([[2, 10], [3, 5], [5, 10], [6, 5]])]]));
  assert.equal(result.values[0], 50); // Filled, equally bad, earlier.
  assert.equal(result.values[2], 50);
  assert.equal(result.values[5], 50);
  assert.equal(result.worstIndex, 2);
  assert.equal(result.observed.worstIsObserved, true);
  assert.equal(result.worstWindow.end, day(START + 3 * DAY));
});

test('drops chain at gaps below W and split at a gap equal to W', () => {
  const c = calendar(AS_OF, 3);
  const result = summarize([5, 20, 5, 20, 5, 20, 20, 5], '11011111', c, 10);
  assert.equal(result.shortMap, '10101001');
  assert.deepEqual(result.drops, [
    { firstStart: day(START), lastStart: day(START + 4 * DAY), observed: true },
    { firstStart: day(START + 7 * DAY), lastStart: day(START + 7 * DAY), observed: false },
  ]);
  assert.equal(result.observed.stretches, 1);
  assert.equal(result.observed.shortStretches, 1);
});

test('no ratios means zero stand-ins and a drop with observed false', () => {
  const result = replay(smallSample(21), new Map());
  assert.equal(result.worst, 0);
  assert.equal(result.fillMap, '1'.repeat(344));
  assert.equal(result.drops.length, 1);
  assert.equal(result.drops[0].observed, false);
  assert.deepEqual(result.observed, { stretches: 0, shortStretches: 0, firstStart: null,
    worst: null, worstWindow: null, worstIsObserved: false });
});

test('observed-only view has its own minimum and flags an overall filled worst', () => {
  const result = summarize([10, 50, 50], '100', calendar(AS_OF, 21), 40);
  assert.equal(result.worst, 10);
  assert.equal(result.observed.worst, 50);
  assert.equal(result.observed.worstWindow.start, day(START + DAY));
  assert.equal(result.observed.shortStretches, 0);
  assert.equal(result.observed.worstIsObserved, false);
});

test('uncounted holdings contribute zero without renormalizing counted weights', () => {
  const result = replay(smallSample(1, [
    { coinId: 'risk', weight: 0.4 }, { coinId: 'ignored', weight: 0.6, counted: false },
  ]), new Map([['risk', seriesAt([[0, 10], [1, 10]])]]));
  assert.equal(result.values[0], 40);
  assert.equal(result.fillMap[0], '0');
});

test('midnight filtering rejects live tails, outside-year and invalid points; last valid duplicate wins', () => {
  const body = { prices: [[START - DAY, 8], [START, 2], [START, 3], [START, -1],
    [START + 1, 0.1], [START + DAY, 0], [START + 2 * DAY, NaN], [START + 3 * DAY, Infinity],
    [START + 4 * DAY, '4'], [TODAY + DAY, 5], [TODAY, 4], ['bad', 2], null] };
  assert.deepEqual([...dailyPrices(body, START, TODAY)], [[START, 3], [TODAY, 4]]);
});

test('FX divides two USDC series; missing FX does not mark a price stretch filled', () => {
  const local = seriesAt([[0, 20], [1, 20], [2, 20]]);
  const usd = seriesAt([[0, 2], [1, 4], [3, 2]]);
  const fx = exchangeRates(local, usd);
  assert.deepEqual([...fx], [[START, 10], [START + DAY, 5]]);
  const prices = new Map([['risk', seriesAt([[0, 10], [1, 10], [2, 10]])]]);
  const result = replay(smallSample(), prices, fx);
  assert.equal(result.values[0], 50);
  assert.equal(result.values[1], 50); // Missing FX uses own worst.
  assert.equal(result.fillMap.slice(0, 2), '00');
});

test('full 365-day synthetic FX case, after-swap replay, USD cohort and shared cache', async t => {
  const { dir, data } = await files(t);
  const clock = fakeClock();
  const fake = fakeFetch(data.bodies, clock);
  const result = await invoke(dir, { env: { COINGECKO_PRO_API_KEY: PRO_KEY }, fetch: fake.fetch,
    ...clock, args: ['--cohort'] });
  assert.equal(result.code, 0, result.stdout);
  assert.equal(result.report.reach.ars.agree, 344);
  assert.equal(result.report.reach.ars.largestGapPct, 0);
  assert.deepEqual(fake.requests.map(r => [r.coin, r.currency]), [
    ['risk', 'usd'], ['usd-coin', 'usd'], ['usd-coin', 'ars'],
  ]);
  assert.deepEqual(clock.delays, []);
  assert.equal(result.report.reach.cohort.recomputed, 3);
  assert.equal(result.report.reach.cohort.publishedOnly, 1);
  assert.ok(result.report.checks.some(c => c.name === 'refetched after-swap worst' && c.status === 'ok'));
  assert.ok(result.report.checks.some(c => c.name === 'on-chain wallets' && c.detail.includes('1 need')));
  assert.equal(result.report.checks.filter(c => c.scope.startsWith('cohort/')).length, 6);
  assert.deepEqual(result.report.reach.cohort.realPriceSet, data.published.cohort.realPriceSet);
  assert.ok(result.report.checks.some(c => c.name === 'refetched headline set (real prices in January) short at 1.5 times the bill'
    && c.detail === '2 of 4; 2 published; 3 recomputed, 1 published only'));
});

test('Demo year start 400 days ago skips and reports 36 early stretches, capped days and spacing', async t => {
  const data = fixture(new Date(TODAY - 36 * DAY + 12 * 60 * 60 * 1_000).toISOString());
  const { dir } = await files(t, data);
  const clock = fakeClock();
  const fake = fakeFetch(data.bodies, clock, false);
  const result = await invoke(dir, { env: { COINGECKO_DEMO_API_KEY: DEMO_KEY }, fetch: fake.fetch, ...clock });
  assert.equal(result.code, 0, result.stdout);
  assert.deepEqual(result.report.reach.ars, { compared: 308, published: 344, skipped: 36, agree: 308, largestGapPct: 0 });
  assert.ok(result.report.checks.some(c => c.name === 'early stretches' && c.detail.startsWith('36 of 344')));
  assert.ok(result.report.checks.some(c => c.name === 'refetched after-swap worst' && c.status === 'skip'));
  assert.equal(fake.requests.length, 3);
  assert.ok(fake.requests.every(r => r.days === 365));
  assert.deepEqual(clock.delays, [2_400, 2_400]);
});

test('Demo with no reachable stretches skips samples and January without fetching', async t => {
  const { dir } = await files(t);
  const result = await invoke(dir, { env: { COINGECKO_DEMO_API_KEY: DEMO_KEY },
    now: () => TODAY + 400 * DAY, args: ['--cohort'] });
  assert.equal(result.code, 0, result.stdout);
  assert.deepEqual(result.report.reach.ars, { compared: 0, published: 344, skipped: 344 });
  assert.equal(result.report.reach.cohort.comparedStretches, 0);
  assert.equal(result.report.reach.cohort.publishedStretches, 344);
  assert.equal(result.report.reach.cohort.recomputed, 0);
  assert.ok(result.report.checks.some(c => c.name === 'January replay' && c.status === 'skip'));
});

test('Demo makes at most 25 calls in a rolling minute, counting cached series once', async () => {
  const clock = fakeClock();
  const times = [];
  const client = createPriceClient({ env: { COINGECKO_DEMO_API_KEY: DEMO_KEY }, yearStart: START, ...clock,
    fetch: async () => { times.push(clock.now()); return { status: 200, json: async () => ({ prices: [] }) }; } });
  for (let i = 0; i < 30; i++) {
    await client.get(`coin-${i}`, 'usd');
    await client.get(`coin-${i}`, 'usd');
  }
  assert.equal(times.length, 30);
  for (const time of times) assert.ok(times.filter(t => t >= time && t < time + 60_000).length <= 25);
  assert.ok(times.slice(1).every((time, i) => time - times[i] >= 2_400));
});

test('429 retries three times, respects Retry-After seconds and dates, then stops', async t => {
  await t.test('Pro retries without normal spacing', async () => {
    const clock = fakeClock();
    let attempts = 0;
    const client = createPriceClient({ env: { COINGECKO_PRO_API_KEY: PRO_KEY }, yearStart: START, ...clock,
      fetch: async () => {
        attempts++;
        if (attempts === 4) return { status: 200, json: async () => ({ prices: [] }) };
        const headers = { get: () => attempts === 1 ? '2' : attempts === 2
          ? new Date(clock.now() + 3_000).toUTCString() : null };
        return { status: 429, headers };
      } });
    await client.get('risk', 'usd');
    assert.equal(attempts, 4);
    assert.deepEqual(clock.delays, [2_000, 3_000, 60_000]);
  });
  await t.test('Demo exhausts exactly four attempts and still spaces requests', async () => {
    const clock = fakeClock();
    const times = [];
    const client = createPriceClient({ env: { COINGECKO_DEMO_API_KEY: DEMO_KEY }, yearStart: START, ...clock,
      fetch: async () => { times.push(clock.now()); return { status: 429, headers: { get: () => '0' } }; } });
    await assert.rejects(client.get('risk', 'usd'), { message: 'GET /coins/risk/market_chart: HTTP 429' });
    assert.equal(times.length, 4);
    assert.ok(times.slice(1).every((time, i) => time - times[i] >= 2_400));
  });
});

test('Pro takes precedence over Demo and requests all required days without spacing', async () => {
  const clock = fakeClock();
  const requests = [];
  const client = createPriceClient({ env: { COINGECKO_PRO_API_KEY: PRO_KEY, COINGECKO_DEMO_API_KEY: DEMO_KEY },
    yearStart: TODAY - 400 * DAY, ...clock,
    fetch: async (url, options) => {
      requests.push(new URL(url));
      assert.deepEqual(options.headers, { 'x-cg-pro-api-key': PRO_KEY });
      assert.equal(new URL(url).hostname, 'pro-api.coingecko.com');
      return { status: 200, json: async () => ({ prices: [] }) };
    } });
  await client.get('risk', 'usd');
  await client.get('risk', 'ars');
  assert.equal(requests.length, 2);
  assert.ok(requests.every(url => url.searchParams.get('days') === '401'));
  assert.deepEqual(clock.delays, []);
});

test('no-key arithmetic passes without a fetch and recounts all cohort wallets even with --limit', async t => {
  const { dir } = await files(t);
  const result = await invoke(dir, { args: ['--cohort', '--limit', '1'] });
  assert.equal(result.code, 0, result.stdout);
  assert.equal(result.report.mode, 'arithmetic');
  assert.ok(result.report.checks.some(c => c.name === 'published wallet count' && c.detail === '4 wallets'));
});

test('no-key checks each catch a single tampered field', async t => {
  const cases = [
    ['stretch length', s => s.stretchValues.pop()],
    ['map length', s => { s.fillMap = s.fillMap.slice(1); }],
    ['map alphabet', s => { s.fillMap = 'x' + s.fillMap.slice(1); }],
    ['minimum number', s => { s.worst.value++; }],
    ['minimum tie date', s => { s.worst.start = add(s.worst.start, 1); }],
    ['minimum end date', s => { s.worst.end = add(s.worst.end, 1); }],
    ['short map against prices', s => { s.stretchValues[0] = 700; }],
    ['shortBy', s => { s.shortBy++; }],
    ['spare', s => { s.spare++; }],
    ['verdict', s => { s.verdict = 'covered'; }],
    ['drop date', s => { s.drops[0].lastStart = add(s.drops[0].lastStart, 1); }],
    ['drop observed flag', s => { s.drops[0].observed = false; }],
    ['observed count', s => { s.observed.stretches++; }],
    ['observed short count', s => { s.observed.shortStretches++; }],
    ['observed minimum', s => { s.observed.worst++; }],
    ['observed date', s => { s.observed.worstStart = add(s.observed.worstStart, 1); }],
    ['holding weight', s => { s.holdings[0].weight += 0.01; }],
    ['uncounted weight', s => { s.uncountedWeight += 0.01; }],
    ['answer minimum', (s, a) => { a.funnel.worstStretch++; }],
    ['answer shortBy', (s, a) => { a.shortBy++; }],
    ['answer spare', (s, a) => { a.spare++; }],
    ['answer verdict', (s, a) => { a.verdict = 'covered'; }],
    ['answer shortMap', (s, a) => { a.funnel.shortMap = '1' + a.funnel.shortMap.slice(1); }],
    ['answer fillMap', (s, a) => { a.funnel.fillMap = '1' + a.funnel.fillMap.slice(1); }],
    ['answer drops', (s, a) => { a.funnel.shortDrops[0].observed = false; }],
    ['answer observed', (s, a) => { a.funnel.observed.stretches++; }],
    ['answer worstWindow', (s, a) => { a.funnel.worstWindow = { ...a.funnel.worstWindow, end: '2026-01-01' }; }],
    ['answer sale value', (s, a) => { a.funnel.couldSellNow++; }],
    ['afterSwap number', s => { s.afterSwap.worst++; }],
    ['cohort headline count', (s, a, c) => { c.published.short['1.5']++; }],
    ['cohort denominator', (s, a, c) => { c.published.of++; }],
    ['real-price headline count', (s, a, c) => { c.realPriceSet.short['1.5']++; }],
    ['real-price set size', (s, a, c) => { c.realPriceSet.wallets++; }],
    ['janMinReal below janMin', (s, a, c) => { c.wallets[0].janMinReal -= 0.1; }],
  ];
  for (const [name, tamper] of cases) await t.test(name, async t => {
    const data = fixture();
    tamper(data.published.samples.ars, data.answers[0], data.published.cohort);
    const { dir } = await files(t, data);
    const result = await invoke(dir, { args: ['--cohort'] });
    assert.equal(result.code, 1, result.stdout);
    assert.ok(result.report.summary.failed > 0);
  });
});

test('older observed fields are explicitly skipped while remaining flags are checked', async t => {
  const data = fixture();
  delete data.published.samples.ars.observed;
  delete data.answers[0].funnel.observed;
  delete data.published.samples.ars.drops[0].observed;
  delete data.answers[0].funnel.shortDrops[0].observed;
  const { dir } = await files(t, data);
  const result = await invoke(dir);
  assert.equal(result.code, 0, result.stdout);
  assert.equal(result.report.checks.filter(c => c.status === 'skip').length, 4);
});

test('relative stretch tolerance accepts small drift and rejects large drift', async t => {
  for (const [increment, expected] of [[1, 0], [10, 1]]) await t.test(`published drift ${increment}`, async t => {
    const data = fixture();
    data.published.samples.ars.stretchValues[0] += increment;
    const { dir } = await files(t, data);
    const clock = fakeClock();
    const fake = fakeFetch(data.bodies, clock);
    const result = await invoke(dir, { env: { COINGECKO_PRO_API_KEY: PRO_KEY }, fetch: fake.fetch, ...clock });
    assert.equal(result.code, expected, result.stdout);
    assert.ok(result.report.reach.ars.largestGapPct > 0);
  });
});

test('cohort --limit selects the first eligible wallets and labels mixed recounts', async t => {
  const data = fixture();
  data.published.cohort.wallets.unshift(data.published.cohort.wallets.pop());
  const { dir } = await files(t, data);
  const clock = fakeClock();
  const fake = fakeFetch(data.bodies, clock);
  const result = await invoke(dir, { env: { COINGECKO_PRO_API_KEY: PRO_KEY }, fetch: fake.fetch,
    ...clock, args: ['--cohort', '--limit', '1'] });
  assert.equal(result.code, 0, result.stdout);
  assert.equal(result.report.reach.cohort.recomputed, 1);
  assert.equal(result.report.reach.cohort.publishedOnly, 3);
  assert.deepEqual(result.report.checks.filter(c => c.scope.startsWith('cohort/') && c.name === 'refetched January minimum')
    .map(c => c.scope), ['cohort/w1']);
  assert.ok(result.report.checks.some(c => c.name === 'wallet limit' && c.detail.startsWith('2 eligible')));
  assert.ok(result.report.checks.some(c => c.name === 'refetched headline set (real prices in January) wallets'
    && c.detail === '4 wallets; 4 published; 1 recomputed, 3 published only'));
});

test('a changed refetched January minimum fails both its wallet and the headline recount', async t => {
  const data = fixture();
  // Every 21-day risk ratio is 0.8. January minima become 0.32, 0.48 and 0.72.
  data.bodies.set('risk/usd', { prices: Array.from({ length: 365 }, (_, i) => [START + i * DAY, 100 * 0.8 ** (i / 21)]) });
  const { dir } = await files(t, data);
  const clock = fakeClock();
  const fake = fakeFetch(data.bodies, clock);
  const result = await invoke(dir, { env: { COINGECKO_PRO_API_KEY: PRO_KEY }, fetch: fake.fetch,
    ...clock, args: ['--cohort'] });
  assert.equal(result.code, 1);
  assert.ok(result.report.checks.some(c => c.scope === 'cohort/w1' && c.status === 'fail'));
  assert.ok(result.report.checks.some(c => c.name === 'refetched headline at 2 times the bill' && c.status === 'fail'));
});

test('real-price cohort excludes all-filled January and uses the larger partly-filled minimum', async t => {
  const { dir, data } = await files(t, realPriceFixture());
  const arithmetic = await invoke(dir, { args: ['--cohort'] });
  assert.equal(arithmetic.code, 0, arithmetic.stdout);
  assert.ok(arithmetic.report.checks.some(c => c.name === 'headline set (real prices in January) short at 2 times the bill'
    && c.detail === '0 of 1; 0 published'));
  const clock = fakeClock();
  const fake = fakeFetch(data.bodies, clock);
  const result = await invoke(dir, { env: { COINGECKO_PRO_API_KEY: PRO_KEY }, fetch: fake.fetch,
    ...clock, args: ['--cohort'] });
  assert.equal(result.code, 0, result.stdout);
  const realChecks = result.report.checks.filter(c => c.name === 'refetched January minimum with real prices');
  assert.deepEqual(realChecks.map(c => [c.scope, c.detail]), [
    ['cohort/filled', 'null vs null published'], ['cohort/partly', '0.500000 vs 0.500000 published'],
  ]);
  assert.deepEqual(result.report.reach.cohort.realPriceSet, { wallets: 1, short: { 2: 0, 1.5: 1, 1.25: 1 } });
  assert.equal(fake.requests.length, 5); // Three sample series, plus the two cohort coins.
});

test('key mode catches real-price null mismatches in both directions and recounts computed nulls', async t => {
  for (const publishedNull of [false, true]) await t.test(publishedNull ? 'published null, refetched non-null'
    : 'published non-null, refetched null', async t => {
    const data = realPriceFixture();
    const c = data.published.cohort;
    const id = publishedNull ? 'partly' : 'filled';
    c.wallets.find(w => w.id === id).janMinReal = publishedNull ? null : 0;
    c.realPriceSet = publishedNull ? { wallets: 0, short: { 2: 0, 1.5: 0, 1.25: 0 } }
      : { wallets: 2, short: { 2: 1, 1.5: 2, 1.25: 2 } };
    const { dir } = await files(t, data);
    assert.equal((await invoke(dir, { args: ['--cohort'] })).code, 0);
    const clock = fakeClock();
    const fake = fakeFetch(data.bodies, clock);
    const result = await invoke(dir, { env: { COINGECKO_PRO_API_KEY: PRO_KEY }, fetch: fake.fetch,
      ...clock, args: ['--cohort'] });
    assert.equal(result.code, 1, result.stdout);
    assert.ok(result.report.checks.some(check => check.scope === `cohort/${id}`
      && check.name === 'refetched January minimum with real prices' && check.status === 'fail'));
    assert.ok(result.report.checks.some(check => check.name === 'refetched headline set (real prices in January) wallets'
      && check.status === 'fail'));
    assert.equal(result.report.reach.cohort.realPriceSet.wallets, 1);
  });
});

test('key-mode real-price minima use relative tolerance for non-null values', async t => {
  for (const [minimum, code] of [[0.501, 0], [0.51, 1]]) await t.test(`published real minimum ${minimum}`, async t => {
    const data = realPriceFixture();
    data.published.cohort.wallets[1].janMinReal = minimum;
    const { dir } = await files(t, data);
    const clock = fakeClock();
    const fake = fakeFetch(data.bodies, clock);
    const result = await invoke(dir, { env: { COINGECKO_PRO_API_KEY: PRO_KEY }, fetch: fake.fetch,
      ...clock, args: ['--cohort'] });
    assert.equal(result.code, code, result.stdout);
    assert.ok(result.report.checks.some(c => c.scope === 'cohort/partly'
      && c.name === 'refetched January minimum with real prices' && c.status === (code ? 'fail' : 'ok')));
  });
});

test('older real-price fields are skipped with a reason in both modes', async t => {
  for (const missing of ['both', 'wallet fields', 'set']) await t.test(missing, async t => {
    const data = fixture();
    const c = data.published.cohort;
    if (missing !== 'set') for (const w of c.wallets) delete w.janMinReal;
    if (missing !== 'wallet fields') delete c.realPriceSet;
    const { dir } = await files(t, data);
    const arithmetic = await invoke(dir, { args: ['--cohort'] });
    assert.equal(arithmetic.code, 0, arithmetic.stdout);
    assert.ok(arithmetic.report.checks.some(c => c.name === 'headline set (real prices in January)'
      && c.status === 'skip' && c.detail.includes('omits janMinReal or realPriceSet')));
    const clock = fakeClock();
    const fake = fakeFetch(data.bodies, clock);
    const prices = await invoke(dir, { env: { COINGECKO_PRO_API_KEY: PRO_KEY }, fetch: fake.fetch,
      ...clock, args: ['--cohort'] });
    assert.equal(prices.code, 0, prices.stdout);
    assert.ok(prices.report.checks.some(c => c.name === 'refetched headline set (real prices in January)' && c.status === 'skip'));
  });
});

test('real-price minimum invariant accepts one unit of six-decimal rounding only', async t => {
  for (const [minimum, code] of [[0.399999, 0], [0.399998, 1]]) await t.test(`real minimum ${minimum}`, async t => {
    const data = fixture();
    data.published.cohort.wallets[0].janMinReal = minimum;
    const { dir } = await files(t, data);
    const result = await invoke(dir, { args: ['--cohort'] });
    assert.equal(result.code, code, result.stdout);
  });
});

test('real-price fields reject invalid ratios and non-integer or negative counts with exit 2', async t => {
  const cases = [
    ['negative minimum', c => { c.wallets[0].janMinReal = -1; }],
    ['string minimum', c => { c.wallets[0].janMinReal = '0.4'; }],
    ['object minimum', c => { c.wallets[0].janMinReal = {}; }],
    ['fractional set size', c => { c.realPriceSet.wallets = 1.5; }],
    ['negative set size', c => { c.realPriceSet.wallets = -1; }],
    ['fractional count', c => { c.realPriceSet.short['1.5'] = 1.5; }],
    ['string count', c => { c.realPriceSet.short['1.5'] = '2'; }],
    ['negative count', c => { c.realPriceSet.short['1.5'] = -1; }],
    ['null set', c => { c.realPriceSet = null; }],
  ];
  for (const [name, tamper] of cases) await t.test(name, async t => {
    const data = fixture();
    tamper(data.published.cohort);
    const { dir } = await files(t, data);
    const result = await invoke(dir, { args: ['--cohort'] });
    assert.equal(result.code, 2, result.stdout);
  });
  await t.test('non-finite minimum encoded as JSON exponent overflow', async t => {
    const { dir, data } = await files(t);
    const body = JSON.stringify(data.published).replace('"janMinReal":0.4', '"janMinReal":1e309');
    await writeFile(join(dir, FILES.published), body);
    assert.equal((await invoke(dir, { args: ['--cohort'] })).code, 2);
  });
});

test('key handling: request exceptions, HTTP bodies, JSON exceptions, reports and paths never expose either key', async t => {
  const cases = [
    ['fetch throws', async () => { throw new Error(`${PRO_KEY} ${DEMO_KEY} ?api_key=${PRO_KEY}`); }, 'HTTP unavailable'],
    ['HTTP error', async () => ({ status: 401, json: async () => { throw new Error(PRO_KEY); } }), 'HTTP 401'],
    ['JSON throws', async () => ({ status: 200, json: async () => { throw new Error(PRO_KEY); } }), 'HTTP 200'],
    ['bad body', async () => ({ status: 200, json: async () => ({ error: PRO_KEY }) }), 'HTTP 200'],
  ];
  for (const [name, fetch, status] of cases) await t.test(name, async t => {
    const { dir } = await files(t);
    let requested = '';
    const result = await invoke(dir, { env: { COINGECKO_PRO_API_KEY: PRO_KEY, COINGECKO_DEMO_API_KEY: DEMO_KEY },
      fetch: async (url, options) => {
        requested = url;
        assert.deepEqual(options.headers, { 'x-cg-pro-api-key': PRO_KEY });
        return fetch();
      } });
    assert.equal(result.code, 2);
    const allOutput = result.stdout + result.stderr + result.report.error;
    assert.ok(!allOutput.includes(PRO_KEY) && !allOutput.includes(DEMO_KEY));
    assert.ok(!requested.includes(PRO_KEY) && !requested.includes(DEMO_KEY));
    assert.match(result.report.error, /^GET \/coins\/risk\/market_chart:/);
    assert.ok(result.report.error.includes(status));
    assert.ok(!result.report.error.includes('?'));
    assert.deepEqual((await readdir(dir)).sort(), [FILES.published, FILES.answers].sort());
  });
  await t.test('redacts a key occurring in a user-supplied file path', async () => {
    const result = await invoke(KEY_PATH, { env: { COINGECKO_DEMO_API_KEY: DEMO_KEY } });
    assert.equal(result.code, 2);
    assert.ok(!result.stdout.includes(DEMO_KEY));
    assert.ok(result.report.error.includes('[REDACTED]'));
  });
});

test('repeatable --sample selects only requested samples; unknown ids are usage errors', async t => {
  const data = fixture();
  data.published.samples.other = { broken: true };
  const { dir } = await files(t, data);
  const result = await invoke(dir, { args: ['--sample', 'ars', '--sample', 'ars'] });
  assert.equal(result.code, 0, result.stdout);
  assert.ok(result.report.checks.every(c => c.scope === 'ars'));
  assert.equal((await invoke(dir, { args: ['--sample', 'missing'] })).code, 2);
});

test('usage, missing files and malformed JSON return exit 2; default path follows the format', async t => {
  assert.equal(parseArgs([]).data, DEFAULT_DATA);
  for (const args of [['--bogus'], ['--sample'], ['--data'], ['--cohort', '--limit', '0'],
    ['--cohort', '--limit', '1.2'], ['--limit', '1'], ['--cohort', '--limit', '-1']]) {
    const result = await invoke(MISSING_DATA, { args });
    assert.equal(result.code, 2);
  }
  assert.equal((await invoke(MISSING_DATA)).code, 2);
  const { dir } = await files(t);
  await writeFile(join(dir, FILES.answers), '{broken');
  assert.equal((await invoke(dir)).code, 2);
});

test('CLI processes expose exit 0, 1, 2 and a final summary; a fetch error that carries the key never reaches the output', async t => {
  const { dir, data, save } = await files(t);
  const env = { ...process.env, COINGECKO_PRO_API_KEY: '', COINGECKO_DEMO_API_KEY: '' };
  const exec = (args, extraEnv = {}) => {
    // Files also work on restricted hosts where child-process output pipes fail.
    const output = join(dir, FILES.stdout), errors = join(dir, FILES.stderr);
    const out = openSync(output, 'w'), err = openSync(errors, 'w');
    let result;
    try { result = spawnSync(process.execPath, args, { env: { ...env, ...extraEnv }, stdio: ['ignore', out, err] }); }
    finally { closeSync(out); closeSync(err); }
    assert.ifError(result.error);
    return { status: result.status, stdout: readFileSync(output, 'utf8'), stderr: readFileSync(errors, 'utf8') };
  };
  const good = exec([SCRIPT, '--data', dir, '--cohort']);
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.match(good.stdout.trim().split('\n').at(-1), /^Summary: .*; OK$/);
  data.published.samples.ars.shortBy++;
  await save();
  const bad = exec([SCRIPT, '--data', dir, '--json']);
  assert.equal(bad.status, 1);
  assert.equal(JSON.parse(bad.stdout).summary.exitCode, 1);
  assert.equal(exec([SCRIPT, '--bad-flag']).status, 2);
  assert.equal(exec([SCRIPT, '--help']).status, 0);
  const preload = join(dir, FILES.preload);
  await writeFile(preload, 'globalThis.fetch = async () => { throw new Error(process.env.COINGECKO_PRO_API_KEY); };\n');
  const network = exec(['--import', preload, SCRIPT, '--data', dir, '--json'], { COINGECKO_PRO_API_KEY: PRO_KEY });
  assert.equal(network.status, 2);
  assert.ok(!network.stdout.includes(PRO_KEY) && !network.stderr.includes(PRO_KEY));
  assert.match(JSON.parse(network.stdout).error, /^GET \/coins\/risk\/market_chart: network error/);
  const textError = exec(['--import', preload, SCRIPT, '--data', dir], { COINGECKO_PRO_API_KEY: PRO_KEY });
  assert.equal(textError.status, 2);
  assert.ok(!textError.stdout.includes(PRO_KEY) && !textError.stderr.includes(PRO_KEY));
  assert.match(textError.stderr, /^Error: GET \/coins\/risk\/market_chart: network error \(HTTP unavailable\)\n$/);
});

test('real published files pass without keys or network, including the 40-of-79 headline', async () => {
  const result = await invoke(PUBLISHED_DATA, { args: ['--cohort'] });
  assert.equal(result.code, 0, result.stdout);
  assert.equal(result.report.summary.passed, 61);
  assert.equal(result.report.summary.skipped, 0);
  for (const id of ['ars', 'try', 'php']) {
    assert.ok(result.report.checks.some(c => c.scope === id && c.name === 'answer after-swap worst' && c.status === 'ok'));
  }
  for (const [m, n] of [[2, 11], [1.5, 61], [1.25, 80]]) {
    assert.ok(result.report.checks.some(c => c.scope === 'cohort' && c.name === `January short at ${m} times the bill`
      && c.detail === `${n} of 108; ${n} published`));
  }
  assert.ok(result.report.checks.some(c => c.name === 'headline set (real prices in January) wallets'
    && c.detail === '79 wallets; 79 published'));
  for (const [m, n] of [[2, 2], [1.5, 40], [1.25, 54]]) {
    assert.ok(result.report.checks.some(c => c.scope === 'cohort'
      && c.name === `headline set (real prices in January) short at ${m} times the bill`
      && c.detail === `${n} of 79; ${n} published`));
  }
});
