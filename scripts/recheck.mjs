#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';

export const DAY = 86_400_000;
const MULTIPLES = [2, 1.5, 1.25];
const REAL_HEADLINE = 'headline set (real prices in January)';
const DEFAULT_DATA = fileURLToPath(new URL('../data/', import.meta.url));
const HELP = 'Usage: node recheck.mjs [--sample <id>]... [--cohort] [--limit <n>] [--data <dir>] [--json]';
const finite = Number.isFinite;
const utcDay = time => Math.floor(time / DAY) * DAY;
const date = time => new Date(time).toISOString().slice(0, 10);
const counted = holdings => holdings.filter(h => h.counted !== false);
const relative = (actual, expected, tolerance) => finite(actual) && finite(expected)
  && (actual === expected || Math.abs(actual - expected) <= Math.abs(expected) * tolerance);
const absolute = (actual, expected, tolerance = 0.01) => finite(actual) && finite(expected)
  && Math.abs(actual - expected) <= tolerance;
const gapPct = (actual, expected) => expected === 0
  ? (actual === 0 ? 0 : Infinity) : Math.abs((actual - expected) / expected) * 100;

class RecheckError extends Error {}

export function parseArgs(argv) {
  const options = { samples: [], cohort: false, limit: Infinity, data: DEFAULT_DATA, json: false };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--json') options.json = true;
    else if (flag === '--cohort') options.cohort = true;
    else if (flag === '--help' || flag === '-h') options.help = true;
    else if (['--sample', '--limit', '--data'].includes(flag)) {
      const value = argv[++i];
      if (!value || value.startsWith('--')) throw new RecheckError(`${flag} needs a value`);
      if (flag === '--sample') options.samples.push(value);
      if (flag === '--data') options.data = resolve(value);
      if (flag === '--limit') {
        if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
          throw new RecheckError('--limit must be a positive integer');
        }
        options.limit = Number(value);
      }
    } else throw new RecheckError('Unknown option; ' + HELP);
  }
  if (finite(options.limit) && !options.cohort) throw new RecheckError('--limit requires --cohort');
  options.samples = [...new Set(options.samples)];
  return options;
}

export function calendar(asOf, window) {
  const end = utcDay(Date.parse(asOf));
  return { end, yearStart: end - 364 * DAY, window, count: 365 - window };
}

// Duplicate valid midnight points use the last valid price in response order.
export function dailyPrices(body, from = -Infinity, to = Infinity) {
  if (!body || !Array.isArray(body.prices)) throw new RecheckError('Invalid price response');
  const prices = new Map();
  for (const point of body.prices) {
    if (!Array.isArray(point)) continue;
    const [time, price] = point;
    if (finite(time) && time % DAY === 0 && time >= from && time <= to && finite(price) && price > 0) {
      prices.set(time, price);
    }
  }
  return prices;
}

export function exchangeRates(local, usd) {
  const fx = new Map();
  for (const [time, price] of local) {
    const divisor = usd.get(time);
    if (finite(divisor) && divisor > 0) fx.set(time, price / divisor);
  }
  return fx;
}

export function summarize(values, fillMap, cal, bill, firstIndex = 0) {
  const indices = Array.from({ length: Math.max(0, values.length - firstIndex) }, (_, j) => j + firstIndex);
  const chooseWorst = list => list.reduce((best, i) => best === null || values[i] < values[best]
    || (values[i] === values[best] && fillMap[best] === '1' && fillMap[i] === '0') ? i : best, null);
  const bounds = i => i === null ? null : {
    start: date(cal.yearStart + i * DAY), end: date(cal.yearStart + (i + cal.window) * DAY),
  };
  const worstIndex = chooseWorst(indices);
  const worst = worstIndex === null ? null : values[worstIndex];
  const shortMap = values.map((value, i) => i >= firstIndex && value < bill ? '1' : '0').join('');
  const drops = [];
  let previousShort = null;
  for (const i of indices) {
    if (shortMap[i] !== '1') continue;
    const start = date(cal.yearStart + i * DAY);
    if (previousShort === null || i - previousShort >= cal.window) {
      drops.push({ firstStart: start, lastStart: start, observed: fillMap[i] === '0' });
    } else {
      drops.at(-1).lastStart = start;
      drops.at(-1).observed ||= fillMap[i] === '0';
    }
    previousShort = i;
  }
  const real = indices.filter(i => fillMap[i] === '0');
  const observedIndex = chooseWorst(real);
  // An empty observed view has null dates and value, rather than a made-up zero.
  return {
    worstIndex, worst, worstWindow: bounds(worstIndex), shortMap, drops,
    shortStretches: indices.filter(i => shortMap[i] === '1').length,
    filledStretches: indices.filter(i => fillMap[i] === '1').length,
    firstStart: indices.length ? date(cal.yearStart + firstIndex * DAY) : null,
    lastStart: indices.length ? date(cal.yearStart + indices.at(-1) * DAY) : null,
    shortBy: worst === null ? null : Math.max(0, bill - worst),
    spare: worst === null ? null : Math.max(0, worst - bill),
    verdict: worst === null ? null : worst < bill ? 'short' : 'covered',
    observed: {
      stretches: real.length, shortStretches: real.filter(i => shortMap[i] === '1').length,
      firstStart: real.length ? date(cal.yearStart + real[0] * DAY) : null,
      worst: observedIndex === null ? null : values[observedIndex],
      worstWindow: bounds(observedIndex),
      // This describes whether the overall worst is observed, even when tied.
      worstIsObserved: worstIndex !== null && fillMap[worstIndex] === '0',
    },
  };
}

export function replay(sample, series, fx = null, firstIndex = 0) {
  const cal = calendar(sample.asOf, sample.window);
  const values = Array(cal.count).fill(null);
  const fills = Array(cal.count).fill('0');
  const ratios = counted(sample.holdings).map(holding => {
    const prices = series.get(holding.coinId) ?? new Map();
    const own = Array(cal.count).fill(null);
    for (let i = firstIndex; i < cal.count; i++) {
      const start = cal.yearStart + i * DAY;
      const end = start + cal.window * DAY;
      const p0 = prices.get(start), p1 = prices.get(end);
      if (!(p0 > 0) || !(p1 > 0)) fills[i] = '1';
      const v0 = p0 * (fx === null ? 1 : fx.get(start));
      const v1 = p1 * (fx === null ? 1 : fx.get(end));
      if (finite(v0) && v0 > 0 && finite(v1) && v1 > 0) own[i] = v1 / v0;
    }
    // With partial Demo reach, the holding's stand-in uses reachable history only.
    const available = own.filter(value => value !== null);
    return { weight: holding.weight, own, worst: available.length ? Math.min(...available) : 0 };
  });
  for (let i = firstIndex; i < cal.count; i++) {
    const joint = ratios.reduce((sum, h) => sum + h.weight * (h.own[i] ?? h.worst), 0);
    values[i] = sample.couldSellNow * joint;
    if (!finite(values[i])) throw new RecheckError('Replay produced a non-finite value');
  }
  const fillMap = fills.join('');
  return { values, fillMap, ...summarize(values, fillMap, cal, sample.bill, firstIndex) };
}

export function createPriceClient({ env, fetch: fetchImpl, now = Date.now, wait = sleep, yearStart }) {
  const pro = Boolean(env.COINGECKO_PRO_API_KEY);
  const key = pro ? env.COINGECKO_PRO_API_KEY : env.COINGECKO_DEMO_API_KEY;
  const host = pro ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3';
  const header = pro ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key';
  const today = utcDay(now());
  const days = Math.min(Math.floor((today - yearStart) / DAY) + 1, pro ? Infinity : 365);
  if (days < 1) throw new RecheckError('Published year starts after today');
  const cache = new Map();
  let lastCall = -Infinity;
  async function request(coinId, currency) {
    const path = `/coins/${encodeURIComponent(coinId)}/market_chart`;
    const url = new URL(host + path);
    url.search = new URLSearchParams({ vs_currency: currency, days: String(days), interval: 'daily' });
    for (let retry = 0; retry <= 3; retry++) {
      if (!pro) {
        const delay = Math.max(0, lastCall + 2_400 - now());
        if (delay) await wait(delay);
      }
      lastCall = now();
      let response;
      try {
        response = await fetchImpl(url.href, { headers: { [header]: key }, redirect: 'manual' });
      } catch {
        // Never propagate fetch errors: they can contain request headers and keys.
        throw new RecheckError(`GET ${path}: network error (HTTP unavailable)`);
      }
      if (!response || !Number.isInteger(response.status)) {
        throw new RecheckError(`GET ${path}: invalid response (HTTP unavailable)`);
      }
      if (response.status === 429 && retry < 3) {
        const after = response.headers?.get?.('retry-after');
        let delay = 60_000;
        if (after && finite(Number(after))) delay = Number(after) * 1_000;
        else if (after && finite(Date.parse(after))) delay = Date.parse(after) - now();
        await wait(Math.max(1_000, delay));
        continue;
      }
      if (response.status < 200 || response.status >= 300) {
        throw new RecheckError(`GET ${path}: HTTP ${response.status}`);
      }
      try {
        return dailyPrices(await response.json());
      } catch {
        throw new RecheckError(`GET ${path}: invalid price body (HTTP ${response.status})`);
      }
    }
  }
  return {
    pro, today,
    reachStart: pro ? -Infinity : today - 364 * DAY,
    get(coinId, currency) {
      const id = JSON.stringify([coinId, currency]);
      if (!cache.has(id)) cache.set(id, request(coinId, currency));
      return cache.get(id);
    },
  };
}

function requireFile(condition, description) {
  if (!condition) throw new RecheckError('Invalid published files: ' + description);
}

function validateHoldings(holdings) {
  requireFile(Array.isArray(holdings), 'holdings must be an array');
  for (const h of holdings) {
    requireFile(h && finite(h.weight) && h.weight >= 0, 'holding weight');
    requireFile(h.coinId === null || (typeof h.coinId === 'string' && h.coinId.length > 0), 'coin id');
    requireFile(h.counted === undefined || typeof h.counted === 'boolean', 'counted flag');
  }
}

function validateCalendar(item) {
  requireFile(item && typeof item.asOf === 'string' && finite(Date.parse(item.asOf)), 'asOf');
  requireFile(Number.isInteger(item.window) && item.window >= 1 && item.window <= 60, 'window');
  requireFile(typeof item.yearStart === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.yearStart), 'yearStart');
}

async function loadFiles(options) {
  async function read(name) {
    const path = resolve(options.data, name);
    try { return JSON.parse(await readFile(path, 'utf8')); }
    catch { throw new RecheckError(`Cannot read valid JSON: ${path}`); }
  }
  const [published, answers] = await Promise.all([read('recheck.json'), read('samples.json')]);
  requireFile(published && published.samples && typeof published.samples === 'object'
    && !Array.isArray(published.samples), 'samples object');
  requireFile(Array.isArray(answers), 'samples.json must be an array');
  requireFile(finite(published._meta?.tolerancePct) && published._meta.tolerancePct >= 0, 'tolerancePct');
  const ids = options.samples.length ? options.samples : Object.keys(published.samples);
  requireFile(ids.length > 0, 'no samples');
  for (const id of ids) {
    if (!Object.hasOwn(published.samples, id)) throw new RecheckError('Unknown sample id');
    const s = published.samples[id];
    validateCalendar(s);
    requireFile(typeof s.currency === 'string' && /^[a-z]{3}$/i.test(s.currency), 'currency');
    requireFile(finite(s.bill) && s.bill >= 0 && finite(s.couldSellNow) && s.couldSellNow >= 0, 'bill or sale value');
    requireFile(Array.isArray(s.stretchValues) && s.stretchValues.length > 0
      && s.stretchValues.every(value => finite(value) && value >= 0), 'stretch values');
    requireFile(typeof s.shortMap === 'string' && typeof s.fillMap === 'string', 'maps');
    requireFile(s.worst && finite(s.worst.value), 'worst');
    requireFile(finite(s.shortBy) && finite(s.spare) && typeof s.verdict === 'string', 'outcome');
    requireFile(Array.isArray(s.drops), 'drops');
    requireFile(s.observed === undefined || (s.observed !== null && typeof s.observed === 'object'), 'observed');
    requireFile(finite(s.uncountedWeight) && s.uncountedWeight >= 0, 'uncountedWeight');
    validateHoldings(s.holdings);
    requireFile(answers[s.answerKey]?.funnel && answers[s.answerKey]?.inputs, 'answerKey or answer');
    if (s.afterSwap !== undefined) {
      requireFile(s.afterSwap && finite(s.afterSwap.couldSellNow) && s.afterSwap.couldSellNow >= 0
        && finite(s.afterSwap.worst), 'afterSwap');
      validateHoldings(s.afterSwap.holdings);
    }
  }
  if (options.cohort) {
    const c = published.cohort;
    validateCalendar(c);
    requireFile(Array.isArray(c.wallets) && c.published?.short, 'cohort wallets or counts');
    for (const w of c.wallets) {
      requireFile(w && typeof w.id === 'string' && finite(w.janMin) && w.janMin >= 0, 'cohort wallet');
      if (Object.hasOwn(w, 'janMinReal')) {
        requireFile(w.janMinReal === null || (finite(w.janMinReal) && w.janMinReal >= 0), 'janMinReal');
      }
      validateHoldings(w.holdings);
    }
    if (Object.hasOwn(c, 'realPriceSet')) {
      const set = c.realPriceSet;
      requireFile(set && Number.isInteger(set.wallets) && set.wallets >= 0 && set.short
        && MULTIPLES.every(m => Number.isInteger(set.short[m]) && set.short[m] >= 0), 'realPriceSet counts');
    }
  }
  return { published, answers, ids };
}

function collector() {
  const checks = [];
  return {
    checks,
    check(scope, name, ok, detail) { checks.push({ scope, name, status: ok ? 'ok' : 'fail', ...(detail ? { detail } : {}) }); },
    skip(scope, name, detail) { checks.push({ scope, name, status: 'skip', detail }); },
  };
}

function compareDrops(expected, actual, scope, name, out) {
  out.check(scope, name, Array.isArray(actual) && actual.length === expected.length
    && actual.every((d, i) => d?.firstStart === expected[i].firstStart && d?.lastStart === expected[i].lastStart));
  if (Array.isArray(actual) && actual.some(d => d?.observed === undefined)) {
    out.skip(scope, name + ' observation flags', 'older file omits observation flags where absent');
  }
  out.check(scope, name + ' available observation flags', Array.isArray(actual)
    && actual.every((d, i) => d?.observed === undefined || d.observed === expected[i]?.observed));
}

function compareObserved(expected, actual, answerShape, scope, name, out, numberEqual = relativeStrict) {
  if (actual === undefined) { out.skip(scope, name, 'older file omits observed view'); return; }
  const window = expected.worstWindow;
  out.check(scope, name, actual !== null && actual.stretches === expected.stretches
    && actual.shortStretches === expected.shortStretches
    && (expected.worst === null ? actual.worst === null : numberEqual(actual.worst, expected.worst))
    && (answerShape
      ? actual.firstStart === expected.firstStart && isDeepStrictEqual(actual.worstWindow, window)
        && actual.worstIsObserved === expected.worstIsObserved
      : actual.worstStart === (window?.start ?? null)));
}

function relativeStrict(a, b) { return relative(a, b, 1e-9); }

function checkAnswer(s, answer, summary, id, out) {
  const f = answer.funnel;
  out.check(id, 'answer sale value and outcome', relativeStrict(f.couldSellNow, s.couldSellNow)
    && relativeStrict(f.worstStretch, s.worst.value) && absolute(answer.shortBy, s.shortBy)
    && absolute(answer.spare, s.spare) && answer.verdict === s.verdict);
  out.check(id, 'answer maps and worst dates', f.shortMap === s.shortMap && f.fillMap === s.fillMap
    && isDeepStrictEqual(f.worstWindow, { start: s.worst.start, end: s.worst.end }));
  out.check(id, 'answer stretch counts and reach', f.windowsChecked === s.stretchValues.length
    && f.shortStretches === summary.shortStretches && f.filledStretches === summary.filledStretches
    && f.firstStart === summary.firstStart && f.lastStart === summary.lastStart);
  if (f.shortDrops === undefined) out.skip(id, 'answer drops', 'older file omits shortDrops');
  else compareDrops(summary.drops, f.shortDrops, id, 'answer drops', out);
  compareObserved(summary.observed, f.observed, true, id, 'answer observed view', out);
  out.check(id, 'answer calendar and inputs', answer.asOf === s.asOf
    && answer.inputs.currency.toLowerCase() === s.currency.toLowerCase()
    && answer.inputs.window === s.window && answer.inputs.bill === s.bill);
  if (Array.isArray(answer.holdings) && answer.holdings.length) {
    const total = answer.holdings.reduce((sum, h) => sum + h.couldSellLocal, 0);
    const key = h => JSON.stringify([h.coinId, h.symbol]);
    const groups = holdings => {
      const result = new Map();
      for (const h of counted(holdings)) result.set(key(h), (result.get(key(h)) ?? 0) + h.weight);
      return result;
    };
    const fromAnswer = groups(answer.holdings.map(h => ({ ...h, weight: h.couldSellLocal / total })));
    const fromRecheck = groups(s.holdings);
    out.check(id, 'weights from all sale values', finite(total) && total > 0
      && fromAnswer.size === fromRecheck.size
      && [...fromRecheck].every(([key, weight]) => relativeStrict(weight, fromAnswer.get(key))));
  }
  if (s.afterSwap) {
    const after = answer.protect?.after;
    const gap = s.afterSwap.worst - s.bill;
    out.check(id, 'answer after-swap worst', relativeStrict(after?.worstStretch, s.afterSwap.worst)
      && after?.verdict === (s.afterSwap.worst < s.bill ? 'short' : 'covered'),
    `${gap < 0 ? 'short' : 'covered'}: ${s.currency} ${s.afterSwap.worst.toFixed(2)} worst vs ${s.currency} ${s.bill.toFixed(2)} bill, ${s.currency} ${Math.abs(gap).toFixed(2)} ${gap < 0 ? 'short' : 'spare'}`);
  }
}

function checkArithmetic(s, answer, id, out) {
  const cal = calendar(s.asOf, s.window);
  out.check(id, 'calendar, stretch count and binary maps', s.yearStart === date(cal.yearStart)
    && s.stretchValues.length === cal.count && [s.shortMap, s.fillMap].every(map =>
      map.length === cal.count && /^[01]+$/.test(map)));
  const summary = summarize(s.stretchValues, s.fillMap, cal, s.bill);
  out.check(id, 'published minimum and dates', relativeStrict(s.worst.value, summary.worst)
    && isDeepStrictEqual({ start: s.worst.start, end: s.worst.end }, summary.worstWindow),
  `worst ${summary.worstWindow.start} to ${summary.worstWindow.end}: ${s.currency} ${summary.worst.toFixed(2)}`);
  out.check(id, 'short map from values', s.shortMap === summary.shortMap);
  out.check(id, 'shortfall, spare and verdict', absolute(s.shortBy, summary.shortBy)
    && absolute(s.spare, summary.spare) && s.verdict === summary.verdict);
  compareDrops(summary.drops, s.drops, id, 'published drops', out);
  compareObserved(summary.observed, s.observed, false, id, 'published observed view', out);
  const weight = counted(s.holdings).reduce((sum, h) => sum + h.weight, s.uncountedWeight);
  out.check(id, 'counted and uncounted weights sum to one', absolute(weight, 1, 1e-6));
  checkAnswer(s, answer, summary, id, out);
  if (!s.afterSwap) out.skip(id, 'after-swap replay', 'published weights after the swap are absent');
}

function counts(wallets, field = 'janMin') {
  return Object.fromEntries(MULTIPLES.map(m => [m, wallets.filter(w => w[field] < 1 / m).length]));
}

function hasRealPriceView(c) {
  return Object.hasOwn(c, 'realPriceSet') && c.wallets.every(w => Object.hasOwn(w, 'janMinReal'));
}

function checkRealPriceSet(wallets, published, out, refetched = false, detail = '') {
  // Null means no real-price January stretch; it must never count as a zero ratio.
  const real = wallets.filter(w => w.janMinReal !== null);
  const actual = { wallets: real.length, short: counts(real, 'janMinReal') };
  const name = (refetched ? 'refetched ' : '') + REAL_HEADLINE;
  const suffix = detail ? '; ' + detail : '';
  out.check('cohort', name + ' wallets', actual.wallets === published.wallets,
    `${actual.wallets} wallets; ${published.wallets} published${suffix}`);
  for (const m of MULTIPLES) out.check('cohort', `${name} short at ${m} times the bill`, actual.short[m] === published.short[m],
    `${actual.short[m]} of ${actual.wallets}; ${published.short[m]} published${suffix}`);
  return actual;
}

function checkCohort(c, out) {
  const actual = counts(c.wallets);
  out.check('cohort', 'calendar and January definition', c.yearStart === date(calendar(c.asOf, c.window).yearStart)
    && c.window === 21 && c.currency === 'usd'
    && c.january?.from === '2026-01-01' && c.january?.to === '2026-01-31');
  out.check('cohort', 'published wallet count', c.published.of === c.wallets.length,
    `${c.wallets.length} wallets`);
  for (const m of MULTIPLES) out.check('cohort', `January short at ${m} times the bill`, actual[m] === c.published.short[m],
    `${actual[m]} of ${c.wallets.length}; ${c.published.short[m]} published`);
  const known = c.wallets.filter(w => Object.hasOwn(w, 'janMinReal') && w.janMinReal !== null);
  if (c.wallets.some(w => Object.hasOwn(w, 'janMinReal'))) {
    out.check('cohort', 'real-price January minima are no lower than overall minima',
      known.every(w => {
        // Decimal JSON values can round a difference of exactly 1e-6 upward.
        const roundoff = Number.EPSILON * Math.max(1, w.janMin, w.janMinReal);
        return w.janMin - w.janMinReal <= 1e-6 + roundoff;
      }), `${known.length} non-null minima; absolute tolerance 0.000001`);
  }
  if (hasRealPriceView(c)) checkRealPriceSet(c.wallets, c.realPriceSet, out);
  else out.skip('cohort', REAL_HEADLINE, 'older or incomplete file omits janMinReal or realPriceSet');
}

function firstReachable(item, reachStart) {
  return Math.min(365 - item.window, Math.max(0, Math.ceil((reachStart - calendar(item.asOf, item.window).yearStart) / DAY)));
}

async function samplePrices(s, client) {
  const series = new Map();
  // Sequential requests also keep Demo rate limiting simple and deterministic.
  for (const h of counted([...s.holdings, ...(s.afterSwap?.holdings ?? [])])) {
    if (!h.coinId) throw new RecheckError('A sample needs on-chain candles; cannot refetch it');
    series.set(h.coinId, await client.get(h.coinId, 'usd'));
  }
  let fx = null;
  if (s.currency.toLowerCase() !== 'usd') {
    const local = await client.get('usd-coin', s.currency.toLowerCase());
    const usd = await client.get('usd-coin', 'usd');
    fx = exchangeRates(local, usd);
  }
  return { series, fx };
}

async function checkSamplePrices(s, answer, id, client, tolerance, out) {
  const first = firstReachable(s, client.reachStart);
  const total = 365 - s.window;
  const reach = { compared: total - first, published: total, skipped: first };
  if (first) out.skip(id, 'early stretches', `${first} of ${total}: before Demo reach ${date(client.reachStart)}; stand-ins use reachable history`);
  if (first === total) {
    out.skip(id, 'price replay', `0 of ${total} stretches are reachable`);
    return reach;
  }
  const { series, fx } = await samplePrices(s, client);
  const computed = replay(s, series, fx, first);
  const published = summarize(s.stretchValues, s.fillMap, calendar(s.asOf, s.window), s.bill, first);
  let agree = 0, largest = 0;
  for (let i = first; i < total; i++) {
    if (relative(computed.values[i], s.stretchValues[i], tolerance)) agree++;
    largest = Math.max(largest, gapPct(computed.values[i], s.stretchValues[i]));
  }
  reach.agree = agree;
  reach.largestGapPct = finite(largest) ? largest : null;
  out.check(id, 'refetched stretch values', agree === total - first,
    `${agree} of ${total - first} agree within ${tolerance * 100}% (${total} published; largest gap ${largest.toFixed(4)}%)`);
  out.check(id, 'refetched worst dates and shortfall', isDeepStrictEqual(computed.worstWindow, published.worstWindow)
    && absolute(computed.shortBy, published.shortBy, s.bill * tolerance),
  `worst ${computed.worstWindow.start} to ${computed.worstWindow.end}; short by ${s.currency} ${computed.shortBy.toFixed(2)} vs ${published.shortBy.toFixed(2)} published${first ? ' in reachable stretches' : ''}`);
  out.check(id, 'refetched short and fill maps', computed.shortMap.slice(first) === s.shortMap.slice(first)
    && computed.fillMap.slice(first) === s.fillMap.slice(first));
  compareDrops(published.drops, computed.drops, id, 'refetched drops', out);
  compareObserved(published.observed, computed.observed, true, id, 'refetched observed view', out,
    (a, b) => absolute(a, b, s.bill * tolerance));
  if (s.afterSwap) {
    const after = replay({ ...s, ...s.afterSwap }, series, fx, first);
    if (first) out.skip(id, 'refetched after-swap worst', 'full-year after-swap minimum cannot be compared with partial reach');
    else out.check(id, 'refetched after-swap worst', relative(after.worst, s.afterSwap.worst, tolerance)
      && relative(after.worst, answer.protect?.after?.worstStretch, tolerance));
  }
  return reach;
}

async function checkCohortPrices(c, client, limit, tolerance, out) {
  const eligible = c.wallets.filter(w => counted(w.holdings).every(h => h.coinId));
  const onchain = c.wallets.length - eligible.length;
  if (onchain) out.skip('cohort', 'on-chain wallets', `${onchain} need on-chain candles; skipped`);
  const selected = eligible.slice(0, limit);
  if (selected.length < eligible.length) out.skip('cohort', 'wallet limit', `${eligible.length - selected.length} eligible wallets beyond --limit; skipped`);
  const cal = calendar(c.asOf, c.window);
  const january = Array.from({ length: cal.count }, (_, i) => i).filter(i => {
    const start = date(cal.yearStart + i * DAY);
    return start >= '2026-01-01' && start <= '2026-01-31';
  });
  const first = firstReachable(c, client.reachStart);
  if (first) out.skip('cohort', 'early stretches', `${first} of ${cal.count} per wallet: before Demo reach ${date(client.reachStart)}; stand-ins use reachable history`);
  if (january.length !== 31 || january.some(i => i < first)) {
    out.skip('cohort', 'January replay', 'complete January is outside the reachable published year; no January minima recomputed');
    return { recomputed: 0, publishedOnly: c.wallets.length, onchain, comparedStretches: cal.count - first,
      publishedStretches: cal.count, skippedStretches: first };
  }
  const recomputed = new Map();
  for (const w of selected) {
    const sample = { ...c, holdings: w.holdings, couldSellNow: 1, bill: 0 };
    const { series } = await samplePrices(sample, client);
    const result = replay(sample, series, null, first);
    const janMin = Math.min(...january.map(i => result.values[i]));
    out.check(`cohort/${w.id}`, 'refetched January minimum', relative(janMin, w.janMin, tolerance),
      `${janMin.toFixed(6)} vs ${w.janMin.toFixed(6)} published`);
    const real = january.filter(i => result.fillMap[i] === '0');
    const janMinReal = real.length ? Math.min(...real.map(i => result.values[i])) : null;
    if (Object.hasOwn(w, 'janMinReal')) {
      const agrees = janMinReal === null || w.janMinReal === null
        ? janMinReal === w.janMinReal : relative(janMinReal, w.janMinReal, tolerance);
      const format = value => value === null ? 'null' : value.toFixed(6);
      out.check(`cohort/${w.id}`, 'refetched January minimum with real prices', agrees,
        `${format(janMinReal)} vs ${format(w.janMinReal)} published`);
    }
    recomputed.set(w, { janMin, janMinReal });
  }
  // Skipped wallets retain their published minima. Label the mixed recount explicitly.
  const mixed = c.wallets.map(w => recomputed.get(w) ?? w);
  const short = counts(mixed);
  const detail = `${recomputed.size} recomputed, ${c.wallets.length - recomputed.size} published only`;
  for (const m of MULTIPLES) out.check('cohort', `refetched headline at ${m} times the bill`, short[m] === c.published.short[m],
    `${short[m]} of ${c.wallets.length}; ${detail}`);
  let realPriceSet;
  if (hasRealPriceView(c)) realPriceSet = checkRealPriceSet(mixed, c.realPriceSet, out, true, detail);
  else out.skip('cohort', 'refetched ' + REAL_HEADLINE, 'older or incomplete file omits janMinReal or realPriceSet');
  return { recomputed: recomputed.size, publishedOnly: c.wallets.length - recomputed.size, onchain,
    comparedStretches: cal.count - first, publishedStretches: cal.count, skippedStretches: first, short,
    ...(realPriceSet ? { realPriceSet } : {}) };
}

// Redact at the output boundary as well as discarding untrusted exception messages.
function redact(value, secrets) {
  const clean = text => secrets.reduce((s, key) => s.split(key).join('[REDACTED]'), text);
  if (typeof value === 'string') return clean(value);
  if (Array.isArray(value)) return value.map(v => redact(v, secrets));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .map(([k, v]) => [clean(k), redact(v, secrets)]));
  return value;
}

export async function run({ argv = process.argv.slice(2), env = process.env, fetch: fetchImpl = globalThis.fetch,
  now = Date.now, wait = sleep, stdout = text => process.stdout.write(text), stderr = text => process.stderr.write(text) } = {}) {
  const secrets = [env.COINGECKO_PRO_API_KEY, env.COINGECKO_DEMO_API_KEY].filter(key => typeof key === 'string' && key.length);
  const hasKey = secrets.length > 0;
  let options;
  let report = { mode: hasKey ? 'prices' : 'arithmetic', checks: [], reach: {} };
  try {
    options = parseArgs(argv);
    if (options.help) { stdout(HELP + '\n'); return 0; }
    const { published, answers, ids } = await loadFiles(options);
    const out = collector();
    report.checks = out.checks;
    for (const id of ids) checkArithmetic(published.samples[id], answers[published.samples[id].answerKey], id, out);
    if (options.cohort) checkCohort(published.cohort, out);
    if (hasKey) {
      const starts = ids.map(id => calendar(published.samples[id].asOf, published.samples[id].window).yearStart);
      if (options.cohort) starts.push(calendar(published.cohort.asOf, published.cohort.window).yearStart);
      const client = createPriceClient({ env, fetch: fetchImpl, now, wait, yearStart: Math.min(...starts) });
      report.keyType = client.pro ? 'Pro' : 'Demo';
      report.tolerancePct = published._meta.tolerancePct;
      for (const id of ids) report.reach[id] = await checkSamplePrices(published.samples[id], answers[published.samples[id].answerKey],
        id, client, published._meta.tolerancePct / 100, out);
      if (options.cohort) report.reach.cohort = await checkCohortPrices(published.cohort, client, options.limit,
        published._meta.tolerancePct / 100, out);
    }
    const passed = report.checks.filter(c => c.status === 'ok').length;
    const failed = report.checks.filter(c => c.status === 'fail').length;
    const skipped = report.checks.filter(c => c.status === 'skip').length;
    report.summary = { passed, failed, skipped, exitCode: failed ? 1 : 0 };
  } catch (error) {
    report.error = error instanceof RecheckError ? error.message : 'Unexpected file or request error';
    report.summary = { passed: report.checks.filter(c => c.status === 'ok').length,
      failed: report.checks.filter(c => c.status === 'fail').length,
      skipped: report.checks.filter(c => c.status === 'skip').length, exitCode: 2 };
  }
  report = redact(report, secrets);
  if (options?.json || (!options && argv.includes('--json'))) stdout(JSON.stringify(report, null, 2) + '\n');
  else {
    for (const c of report.checks) stdout(`${c.scope}: ${c.name}: ${c.status.toUpperCase()}${c.detail ? ` (${c.detail})` : ''}\n`);
    if (report.error) stderr('Error: ' + report.error + '\n');
    const { passed, failed, skipped, exitCode } = report.summary;
    stdout(`Summary: ${passed} checks passed, ${failed} failed, ${skipped} skipped; ${hasKey ? 'price replay' : 'published arithmetic only (no key)'}; ${exitCode === 0 ? 'OK' : exitCode === 1 ? 'FAIL' : 'ERROR'}\n`);
  }
  return report.summary.exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await run();
}
