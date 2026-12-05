// Re-reads a private list of cohort wallets and measures what a headline could rest on:
// shown value vs what Jupiter would pay at full size, bills short with no price move, how fast the
// worst stretch turns covered into short, and which tokens carry the shortfall.
// Usage: node --env-file=<key file> scripts/headline-probe.mjs --rows <private rows.json> --out <dir> [--budget 1500]
// Writes <out>/headline-probe.json (aggregates, no addresses) and <out>/headline-probe-rows_PRIVATE.json (mode 600).
import { readFile, writeFile, mkdir, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { createClient } from '../lib/server/coingecko.mjs';
import { loadSaleQuotes } from '../lib/server/sale-quotes.mjs';
import { loadBalances } from '../lib/engine/holdings.mjs';
import { loadHistory } from '../lib/engine/history.mjs';
import { median } from '../lib/engine/rates.mjs';
import { prepareHoldings, applyHistory, evaluate, replay } from '../lib/engine/replay.mjs';
import { DAY, utcDay } from '../lib/engine/time.mjs';
import { SOL, TARGETS } from '../lib/currencies.mjs';

const HOLD = 1.5, WINDOW = 21;
const STABLE_IDS = new Set(['usd-coin', 'tether', 'euro-coin', 'paypal-usd', 'usds', 'ethena-usde', 'usd1-wlfi',
  'first-digital-usd', 'global-dollar', 'dai', 'ondo-us-dollar-yield', 'agora-dollar', 'stasis-eurs']);
const STABLE_SYMBOLS = new Set(['USDC', 'USDT', 'EURC', 'PYUSD', 'USDS', 'USDE', 'USD1', 'FDUSD', 'USDG', 'DAI', 'USDY', 'AUSD']);

export function tokenClass(h) {
  if (h.mint === SOL.mint) return 'sol';
  if (STABLE_IDS.has(h.coinId) || STABLE_SYMBOLS.has(String(h.symbol).toUpperCase())) return 'stable';
  return h.coinId ? 'listed' : 'onchainOnly';
}

function paced(getter, gapMs) {
  let queue = Promise.resolve(), last = 0;
  return (...args) => {
    const run = queue.then(async () => { await wait(Math.max(0, last + gapMs - Date.now())); last = Date.now(); return getter(...args); });
    queue = run.catch(() => {});
    return run;
  };
}

// Value path inside one stretch (USD): ratio of the sale value on each day to day 0, same weights as replay().
export function stretchPath(holdings, start, window) {
  const total = holdings.reduce((s, h) => s + h.couldSellUsd, 0);
  const assets = holdings.filter(h => h.counted && h.couldSellUsd > 0);
  const s0 = Date.parse(start);
  const path = [];
  let filled = false;
  for (let k = 0; k <= window; k++) {
    const day = utcDay(s0 + k * DAY);
    path.push(assets.reduce((sum, h) => {
      const p0 = h.prices.get(start), pk = h.prices.get(day);
      let r;
      if (p0 > 0 && pk > 0) r = pk / p0;
      else {
        filled = true;
        const known = [...h.prices.values()];
        r = 1 + ((h.worstInWindow ?? 1) - 1) * k / window;
        if (!known.length) r = 0;
      }
      return sum + h.couldSellUsd / total * r;
    }, 0));
  }
  return { path, filled };
}

const pct = (n, d) => d ? Number((n / d * 100).toFixed(1)) : null;
const q = (values, p) => { const s = [...values].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))] : null; };

export async function probe({ addresses, client, fetchImpl, now = Date.now(), budget = 1500, progress = () => {} }) {
  let calls = 0;
  const cg = { get: (...args) => { calls++; return client.get(...args); } };
  const histories = new Map();
  const historyFor = h => {
    if (!histories.has(h.mint)) histories.set(h.mint, loadHistory(h, cg, now).catch(() => null));
    return histories.get(h.mint);
  };
  const usd = await historyFor(TARGETS.USDC);
  if (!usd || usd.size < 30) throw new Error('Dollar history did not load.');
  const fx = new Map([...usd.keys()].map(day => [day, 1]));
  const rows = [];
  const dropped = { underMinimum: 0, overMaximum: 0, shortHistory: 0, failed: 0, notTried: 0 };
  let quoteCounts = { quoted: 0, no_route: 0, unanswered: 0 };
  for (const [i, address] of addresses.entries()) {
    if (calls >= budget) { dropped.notTried = addresses.length - i; break; }
    try {
      const loaded = await loadBalances(address, cg);
      // Dust (under $1 shown) keeps the pool-reserve rule; quoting hundreds of spam tokens would only slow the run.
      const quotes = await loadSaleQuotes(loaded.holdings.filter(h => h.amount * h.priceUsd >= 1), { fetchImpl, timeoutMs: 10_000, concurrency: 1 });
      for (const quote of quotes.values()) quoteCounts[quote.status] = (quoteCounts[quote.status] || 0) + 1;
      const pool = prepareHoldings(loaded.holdings);
      const jup = prepareHoldings(loaded.holdings, quotes);
      const shown = jup.reduce((s, h) => s + h.valueUsd, 0) + loaded.notChecked.valueUsd;
      if (shown < 100) { dropped.underMinimum++; continue; }
      if (shown > 25_000) { dropped.overMaximum++; continue; }
      // Only counted holdings enter the replay, so only they need prices.
      for (const set of [pool, jup]) await Promise.all(set.filter(h => h.counted && h.couldSellUsd > 0).map(async h => applyHistory(h, await historyFor(h))));
      const sell = jup.reduce((s, h) => s + h.couldSellUsd, 0);
      const sellPool = pool.reduce((s, h) => s + h.couldSellUsd, 0);
      const usable = jup.filter(h => h.historyDays >= 30).reduce((s, h) => s + h.couldSellUsd, 0);
      if (!(sell > 0) || usable < sell * 0.9) { dropped.shortHistory++; continue; }
      const bySale = evaluate(jup, fx, { bill: sell / HOLD, window: WINDOW }, 1, now);
      const byShown = evaluate(jup, fx, { bill: shown / HOLD, window: WINDOW }, 1, now);
      const byPool = evaluate(pool, fx, { bill: sellPool / HOLD, window: WINDOW }, 1, now);
      const rep = replay(jup, fx, WINDOW, now);
      for (const h of jup) h.worstInWindow = rep.worstWindowRatios.get(h.mint);
      const { path, filled } = rep.worstWindow ? stretchPath(jup, rep.worstWindow.start, WINDOW) : { path: [], filled: false };
      // Worst ratio among the stretches that start in January 2026 ("if January 2026 came back").
      const janRatios = rep.ratios.filter((_, k) => utcDay(Date.parse(rep.firstStart) + k * DAY).startsWith('2026-01'));
      const janMinRatio = janRatios.length ? Math.min(...janRatios) : null;
      const firstShortDay = path.findIndex(r => r < 1 / HOLD);
      const lowestDay = path.length ? path.indexOf(Math.min(...path)) : -1;
      // Loss inside the worst stretch, per token: sale value times the fall (uncounted sellable tokens count as lost).
      const losses = jup.filter(h => h.couldSellUsd > 0).map(h => ({ mint: h.mint, symbol: h.symbol, cls: tokenClass(h),
        lossUsd: h.couldSellUsd * (1 - (h.counted ? (rep.worstWindowRatios.get(h.mint) ?? 0) : 0)) }));
      // Counterfactual: the same stretch with the long-tail tokens held flat (SOL and stablecoins move as they did).
      const flatTail = jup.reduce((s, h) => {
        if (!(h.couldSellUsd > 0)) return s;
        const cls = tokenClass(h);
        const r = cls === 'listed' || cls === 'onchainOnly' ? 1 : (h.counted ? (rep.worstWindowRatios.get(h.mint) ?? 0) : 0);
        return s + h.couldSellUsd * r;
      }, 0);
      const solShare = jup.filter(h => h.mint === SOL.mint).reduce((s, h) => s + h.couldSellUsd, 0) / sell;
      rows.push({ address, shownUsd: shown, sellUsd: sell, sellPoolUsd: sellPool, notCheckedUsd: loaded.notChecked.valueUsd,
        haircut: 1 - sell / shown, solShare,
        shortSale: bySale.verdict === 'short', shortShown: byShown.verdict === 'short', shortPool: byPool.verdict === 'short',
        worstRatio: rep.worstRatio, janMinRatio, worstStart: rep.worstWindow?.start ?? null, firstShortDay, lowestDay, pathFilled: filled,
        flatTailShort: flatTail < sell / HOLD,
        holdings: jup.map(h => ({ mint: h.mint, symbol: h.symbol, coinId: h.coinId, cls: tokenClass(h), valueUsd: h.valueUsd,
          couldSellUsd: h.couldSellUsd, saleSource: h.saleSource ?? null, impactPct: h.impactPct ?? null, reason: h.reason ?? null,
          quote: quotes.get(h.mint)?.status ?? null, historyDays: h.historyDays })),
        losses });
    } catch { dropped.failed++; }
    progress(`${i + 1}/${addresses.length} tried, ${rows.length} kept, ${calls} CoinGecko calls`);
  }
  return { rows, dropped, calls, quoteCounts };
}

export function summarise({ rows, dropped, calls, quoteCounts }, asOf) {
  const n = rows.length;
  const haircuts = rows.map(r => r.haircut);
  const tokens = new Map();
  for (const r of rows) for (const h of r.holdings) {
    const gap = h.valueUsd - h.couldSellUsd;
    if (!(h.valueUsd > 0)) continue;
    const t = tokens.get(h.mint) || { symbol: h.symbol, cls: h.cls, wallets: 0, walletsWithGap: 0, shownUsd: 0, sellUsd: 0, gapUsd: 0, noRoute: 0 };
    t.wallets++; t.shownUsd += h.valueUsd; t.sellUsd += h.couldSellUsd; t.gapUsd += gap;
    if (gap > h.valueUsd * 0.05) t.walletsWithGap++;
    if (h.quote === 'no_route') t.noRoute++;
    tokens.set(h.mint, t);
  }
  const totalGap = [...tokens.values()].reduce((s, t) => s + t.gapUsd, 0);
  const gapByClass = {};
  for (const t of tokens.values()) gapByClass[t.cls] = (gapByClass[t.cls] || 0) + t.gapUsd;
  const short = rows.filter(r => r.shortSale);
  const classLoss = {};
  for (const r of short) for (const l of r.losses) classLoss[l.cls] = (classLoss[l.cls] || 0) + l.lossUsd;
  const lossTotal = Object.values(classLoss).reduce((s, v) => s + v, 0);
  const tailShare = short.map(r => {
    const all = r.losses.reduce((s, l) => s + l.lossUsd, 0);
    const tail = r.losses.filter(l => l.cls === 'listed' || l.cls === 'onchainOnly').reduce((s, l) => s + l.lossUsd, 0);
    return all > 0 ? tail / all : 0;
  });
  const days = short.map(r => r.firstShortDay).filter(d => d >= 0);
  const noSol = rows.filter(r => r.solShare < 0.05);
  return {
    asOf, walletsKept: n, dropped, coingeckoCalls: calls, jupiterQuotes: quoteCounts,
    a_haircut: {
      medianPct: Number((median(haircuts) * 100).toFixed(2)),
      walletsOver: Object.fromEntries([0.05, 0.1, 0.2, 1 / 3, 0.5].map(t => [`${(t * 100).toFixed(0)}%`, { n: haircuts.filter(h => h > t).length, pct: pct(haircuts.filter(h => h > t).length, n) }])),
      shownUsd: Math.round(rows.reduce((s, r) => s + r.shownUsd, 0)), sellUsd: Math.round(rows.reduce((s, r) => s + r.sellUsd, 0)),
      notCheckedUsd: Math.round(rows.reduce((s, r) => s + r.notCheckedUsd, 0)),
      gapByClassUsd: Object.fromEntries(Object.entries(gapByClass).map(([k, v]) => [k, Math.round(v)])),
      topTokensByGap: [...tokens.values()].sort((a, b) => b.gapUsd - a.gapUsd).slice(0, 12).map(t => ({ ...t, shownUsd: Math.round(t.shownUsd), sellUsd: Math.round(t.sellUsd), gapUsd: Math.round(t.gapUsd), shareOfGap: pct(t.gapUsd, totalGap) })),
    },
    sensitivity: [2, 1.5, 1.25].map(times => {
      const anyShort = rows.filter(r => r.worstRatio < 1 / times).length;
      const janShort = rows.filter(r => r.janMinRatio !== null && r.janMinRatio < 1 / times).length;
      return { holdingsToBill: times, walletsShort: anyShort, janStretchShort: janShort, of: n, pct: pct(anyShort, n), janPct: pct(janShort, n) };
    }),
    b_noMoveShort: { n: rows.filter(r => r.sellUsd < r.shownUsd / HOLD).length, of: n, pct: pct(rows.filter(r => r.sellUsd < r.shownUsd / HOLD).length, n) },
    shortCounts: { billFromJupiterSale: short.length, billFromShownValue: rows.filter(r => r.shortShown).length, billFromPoolSale: rows.filter(r => r.shortPool).length, of: n },
    c_speed: { shortWallets: short.length, withPath: days.length, filledPaths: short.filter(r => r.pathFilled).length,
      medianDaysToShort: median(days), p25: q(days, 0.25), p75: q(days, 0.75), within7: days.filter(d => d <= 7).length, within14: days.filter(d => d <= 14).length,
      medianDaysToLowest: median(short.map(r => r.lowestDay).filter(d => d >= 0)),
      worstStarts: Object.entries(short.reduce((m, r) => { const k = r.worstStart?.slice(0, 7); m[k] = (m[k] || 0) + 1; return m; }, {})).sort() },
    d_tail: { shortWallets: short.length, lossShareByClassPct: Object.fromEntries(Object.entries(classLoss).map(([k, v]) => [k, pct(v, lossTotal)])),
      medianTailSharePct: short.length ? Number((median(tailShare) * 100).toFixed(1)) : null,
      coveredIfTailHeldFlat: short.filter(r => !r.flatTailShort).length,
      walletsWithUnder5pctSol: noSol.length, shortAmongThem: noSol.filter(r => r.shortSale).length },
  };
}

// Aggregates only, for data/headline.json: the home headline and the README quote these numbers.
export function publicHeadline(summary, startedAt, selectedOn = '2026-12-04') {
  const s = summary.sensitivity;
  return {
    _meta: {
      date: summary.asOf.slice(0, 10), readFrom: startedAt, readTo: summary.asOf, selectedOn,
      walletsReread: summary.walletsKept + Object.values(summary.dropped).reduce((a, b) => a + b, 0) - (summary.dropped.notTried || 0),
      walletsKept: summary.walletsKept,
      dropped: { underMinimum: summary.dropped.underMinimum, overMaximum: summary.dropped.overMaximum, shortHistory: summary.dropped.shortHistory, failed: summary.dropped.failed },
      windowDays: WINDOW, currency: 'USD', january: 'Stretches of 21 days that start between 1 and 31 Jan 2026',
      saleValues: "Jupiter quotes at full size for each holding worth $1 or more; CoinGecko's pool-reserve estimate for the rest; tokens CoinGecko gives no value count as zero",
      jupiterQuotes: summary.jupiterQuotes, coingeckoCalls: summary.coingeckoCalls,
      source: 'Derived from CoinGecko, GeckoTerminal and Jupiter data', script: 'scripts/headline-probe.mjs',
    },
    sensitivity: s.map(x => ({ holdingsToBill: x.holdingsToBill, walletsShort: x.walletsShort, januaryShort: x.janStretchShort, walletsChecked: x.of })),
    solShareOfShortfallPct: summary.d_tail.lossShareByClassPct.sol,
    shortAtOnePointFive: summary.d_tail.shortWallets,
  };
}

async function main() {
  const startedAt = new Date().toISOString();
  const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, a) => (v.startsWith('--') ? [...acc, [v.slice(2), a[i + 1]]] : acc), []));
  if (!args.rows || !args.out) throw new Error('Usage: --rows <private rows.json> --out <dir> [--budget N]');
  const source = JSON.parse(await readFile(args.rows, 'utf8'));
  const addresses = (source.wallets || source).map(r => r.address).slice(0, Number(args.limit || Infinity));
  const base = createClient();
  const client = { get: paced((...a) => base.get(...a), 550) };
  const fetchImpl = paced((...a) => globalThis.fetch(...a), 1100);
  const result = await probe({ addresses, client, fetchImpl, budget: Number(args.budget || 1500), progress: t => process.stderr.write(`${t}\n`) });
  await mkdir(args.out, { recursive: true });
  const asOf = new Date().toISOString();
  const privatePath = join(args.out, 'headline-probe-rows_PRIVATE.json');
  await writeFile(privatePath, JSON.stringify({ asOf, ...result }), { mode: 0o600 });
  await chmod(privatePath, 0o600);
  const summary = summarise(result, asOf);
  if (args.limit) summary.limitedTo = Number(args.limit);
  await writeFile(join(args.out, 'headline-probe.json'), `${JSON.stringify(summary, null, 2)}\n`);
  await writeFile(join(args.out, 'headline.json'), `${JSON.stringify(publicHeadline(summary, startedAt), null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(error => { process.stderr.write(`${error.message}\n`); process.exit(1); });
