// Builds the wallet-set part of data/recheck.json from the private headline rows: per wallet, only token ids and sale
// weights (no address) and the January measure, so anyone can recount the headline and rerun it with their own key.
// Also writes a private analysis next to the rows: the real-price-only split, a SOL-only stress and sale-value
// sensitivity, all on the same wallets and the same year.
// Usage: node --env-file=<key file> scripts/build-recheck.mjs --rows <private rows json> --out <private dir>
import { readFile, writeFile, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { createClient } from '../lib/server/coingecko.mjs';
import { loadHistory } from '../lib/engine/history.mjs';
import { applyHistory, replay } from '../lib/engine/replay.mjs';
import { DAY, utcDay, midnight } from '../lib/engine/time.mjs';
import { SOL, TARGETS } from '../lib/currencies.mjs';

const WINDOW = 21;
const MULTIPLES = [2, 1.5, 1.25];
const round = (n, d = 6) => Number(n.toFixed(d));

/** January 2026 stretches of a replay: their indices and whether each uses a stand-in. */
function januaryIndices(rep) {
  return rep.ratios.map((_, k) => k).filter(k => utcDay(Date.parse(rep.firstStart) + k * DAY).startsWith('2026-01'));
}

/** Replay one wallet with the given sale values per holding (USD); returns the January worst, all and real-price only. */
export function januaryMeasure(holdings, fx, now, saleOf = h => h.couldSellUsd) {
  const set = holdings.map(h => ({ ...h, couldSellUsd: Math.max(0, saleOf(h)) }));
  const rep = replay(set, fx, WINDOW, now);
  const jan = januaryIndices(rep);
  const all = jan.map(k => rep.ratios[k]);
  const real = jan.filter(k => !rep.fills[k]).map(k => rep.ratios[k]);
  const sale = set.reduce((s, h) => s + h.couldSellUsd, 0);
  // Where the real-price January worst happens, each token's loss in dollars (a gain counts as a negative loss).
  const realJan = jan.filter(k => !rep.fills[k]);
  const kReal = realJan.length ? realJan.reduce((a, b) => (rep.ratios[b] < rep.ratios[a] ? b : a)) : null;
  const lossByClass = {};
  if (kReal !== null) {
    const start = utcDay(Date.parse(rep.firstStart) + kReal * DAY), end = utcDay(Date.parse(start) + WINDOW * DAY);
    for (const h of set.filter(h => h.counted && h.couldSellUsd > 0)) {
      const r = h.prices.get(end) / h.prices.get(start);
      lossByClass[h.cls] = (lossByClass[h.cls] || 0) + h.couldSellUsd * (1 - r);
    }
  }
  return { sale, janMin: all.length ? Math.min(...all) : null, janMinReal: real.length ? Math.min(...real) : null, janFilled: jan.some(k => rep.fills[k]), lossByClass };
}

export async function buildRecheck({ rowsFile, outDir, client = createClient({ callsPerMinute: 250 }) }) {
  const { asOf, rows } = JSON.parse(await readFile(rowsFile, 'utf8'));
  const now = Date.parse(asOf);
  if (!Number.isFinite(now)) throw new Error('rows file has no asOf');
  const histories = new Map();
  const historyFor = h => {
    // One call at a time, and a failed history stops the build: a missing series would silently change a wallet.
    if (!histories.has(h.mint)) {
      const previous = [...histories.values()].at(-1) || Promise.resolve();
      histories.set(h.mint, previous.catch(() => null).then(() => loadHistory(h, client, now)).catch(error => {
        throw new Error(`history for ${h.symbol} did not load (${error.code || error.message})`);
      }));
    }
    return histories.get(h.mint);
  };
  // Dollar wallets: fx is 1 on every day the dollar coin has a price (as in the headline run).
  const usd = await historyFor(TARGETS.USDC);
  const fx = new Map([...usd.keys()].map(day => [day, 1]));
  const sol = await historyFor({ mint: SOL.mint, coinId: 'solana' });
  const solRep = replay([{ mint: SOL.mint, counted: true, couldSellUsd: 1, prices: sol }], fx, WINDOW, now);
  const solJanMin = Math.min(...januaryIndices(solRep).map(k => solRep.ratios[k]));

  const wallets = [], analysis = [];
  for (const row of rows) {
    const holdings = [];
    for (const h of row.holdings) {
      const counted = h.reason === null && h.couldSellUsd > 0;
      const held = { mint: h.mint, symbol: h.symbol, coinId: h.coinId, cls: h.cls, valueUsd: h.valueUsd, couldSellUsd: h.couldSellUsd, counted, reason: h.reason, prices: new Map() };
      if (counted) applyHistory(held, await historyFor(held));
      holdings.push(held);
    }
    const total = holdings.reduce((s, h) => s + h.couldSellUsd, 0);
    const base = januaryMeasure(holdings, fx, now);
    // Sale-value sensitivity: the price-impact haircut doubled, and none at all (price tag).
    const doubled = januaryMeasure(holdings, fx, now, h => h.valueUsd - 2 * (h.valueUsd - h.couldSellUsd));
    const priceTag = januaryMeasure(holdings, fx, now, h => h.valueUsd);
    const counted = holdings.filter(h => h.counted);
    wallets.push({
      holdings: counted.map(h => ({ symbol: h.symbol, coinId: h.coinId ?? null, ...(h.coinId ? {} : { mint: h.mint }), weight: round(h.couldSellUsd / total) })),
      uncountedWeight: round(holdings.filter(h => !h.counted).reduce((s, h) => s + h.couldSellUsd, 0) / total),
      janMin: round(row.janMinRatio),
      // The same minimum over January stretches where every counted token has a real price at both ends; null if none.
      janMinReal: base.janMinReal === null ? null : round(base.janMinReal),
    });
    analysis.push({ janMinPublished: row.janMinRatio, janMin: base.janMin, janMinReal: base.janMinReal, janFilled: base.janFilled, sale: base.sale, lossByClass: base.lossByClass,
      doubled, priceTag, solShare: row.solShare });
  }
  // Public ids carry no order from the source: sort by the measure itself.
  const order = wallets.map((_, i) => i).sort((a, b) => wallets[a].janMin - wallets[b].janMin);
  const published = order.map((i, n) => ({ id: `w${String(n + 1).padStart(3, '0')}`, ...wallets[i] }));

  const count = (list, pick) => Object.fromEntries(MULTIPLES.map(m => [String(m), list.filter(x => pick(x, m)).length]));
  const summary = {
    asOf, wallets: rows.length,
    published: count(analysis, (x, m) => x.janMinPublished < 1 / m),
    recomputed: count(analysis, (x, m) => x.janMin !== null && x.janMin < 1 / m),
    largestGapPct: round(Math.max(...analysis.map(x => Math.abs(x.janMin / x.janMinPublished - 1) * 100)), 4),
    realPricesOnly: count(analysis, (x, m) => x.janMinReal !== null && x.janMinReal < 1 / m),
    walletsWithAStandInJanuaryStretch: analysis.filter(x => x.janFilled).length,
    walletsWithNoRealPriceJanuaryStretch: analysis.filter(x => x.janMinReal === null).length,
    todayOnlyCheck: count(analysis, () => false),
    solOnlyStress: { solJanMin: round(solJanMin, 4), short: count(analysis, (_, m) => solJanMin < 1 / m) },
    haircutDoubled: count(analysis, (x, m) => x.doubled.janMin !== null && x.doubled.sale * x.doubled.janMin < x.sale / m),
    priceTagNoHaircut: count(analysis, (x, m) => x.priceTag.janMin !== null && x.priceTag.sale * x.priceTag.janMin < x.sale / m),
    coingeckoCalls: client.stats?.calls ?? null,
  };
  // The 79-style set: wallets with a real price for every token in some January stretch.
  const real = analysis.filter(x => x.janMinReal !== null);
  const shortReal = m => real.filter(x => x.janMinReal < 1 / m);
  const classTotals = list => list.reduce((acc, x) => { for (const [k, v] of Object.entries(x.lossByClass)) acc[k] = (acc[k] || 0) + v; return acc; }, {});
  const share = (list, cls) => { const t = classTotals(list); const all = Object.values(t).reduce((s, v) => s + v, 0); return all > 0 ? round((t[cls] || 0) / all * 100, 1) : null; };
  summary.realPriceSet = {
    wallets: real.length,
    short: Object.fromEntries(MULTIPLES.map(m => [String(m), shortReal(m).length])),
    solShareOfLossPct: Object.fromEntries(MULTIPLES.map(m => [String(m), share(shortReal(m), 'sol')])),
    lossShareByClassPct15: Object.fromEntries(['sol', 'stable', 'listed', 'onchainOnly'].map(c => [c, share(shortReal(1.5), c)])),
    solOnlyRule: Object.fromEntries(MULTIPLES.map(m => {
      const flags = solJanMin < 1 / m;
      const wrong = real.filter(x => flags !== (x.janMinReal < 1 / m)).length;
      return [String(m), { flagsAll: flags, replayShort: shortReal(m).length, ruleWrongFor: wrong }];
    })),
  };
  const cohort = { asOf, yearStart: utcDay(midnight(now) - 364 * DAY), window: WINDOW, currency: 'usd',
    january: { from: '2026-01-01', to: '2026-01-31' }, published: { of: rows.length, short: summary.published },
    realPriceSet: { wallets: summary.realPriceSet.wallets, short: summary.realPriceSet.short }, wallets: published };
  const target = new URL('../data/recheck.json', import.meta.url);
  const current = await readFile(target, 'utf8').then(JSON.parse).catch(() => ({}));
  await writeFile(target, JSON.stringify({ ...current, _meta: { ...(current._meta || {}), tolerancePct: 0.5, note: 'Derived numbers only: no price series, no wallet addresses.' }, cohort }, null, 1) + '\n');
  // The home headline counts only wallets with a real CoinGecko price for every token in January 2026 (owner 12-05).
  const headlineFile = new URL('../data/headline.json', import.meta.url);
  const headline = JSON.parse(await readFile(headlineFile, 'utf8'));
  const rule = summary.realPriceSet.solOnlyRule['1.5'];
  headline.realPriceSet = {
    definition: 'Wallets with a real CoinGecko price for every counted token on both ends of at least one 21-day stretch starting in January 2026',
    wallets: summary.realPriceSet.wallets, of: rows.length, short: summary.realPriceSet.short,
    solShareOfShortfallPct: summary.realPriceSet.solShareOfLossPct['1.5'],
    solOnlyRule: { solJanuaryWorstPct: round((solJanMin - 1) * 100, 1), flaggedAt15: rule.flagsAll ? summary.realPriceSet.wallets : 0,
      replayShortAt15: rule.replayShort, disagreeAt15: rule.ruleWrongFor },
    // What simpler checks would have said on the same wallets, per multiple of the bill (counts of wallets short).
    baselines: {
      solOnly: Object.fromEntries(MULTIPLES.map(m => [String(m), solJanMin < 1 / m ? real.length : 0])),
      replay: summary.realPriceSet.short,
      haircutDoubled: Object.fromEntries(MULTIPLES.map(m => [String(m), real.filter(x => x.doubled.janMinReal !== null && x.doubled.sale * x.doubled.janMinReal < x.sale / m).length])),
      noHaircut: Object.fromEntries(MULTIPLES.map(m => [String(m), real.filter(x => x.priceTag.janMinReal !== null && x.priceTag.sale * x.priceTag.janMinReal < x.sale / m).length])),
    },
    script: 'scripts/build-recheck.mjs',
  };
  await writeFile(headlineFile, JSON.stringify(headline, null, 2) + '\n');
  const privateFile = join(outDir, 'recheck-analysis_PRIVATE.json');
  await writeFile(privateFile, JSON.stringify({ summary, analysis }, null, 1) + '\n', { mode: 0o600 });
  await chmod(privateFile, 0o600);
  return summary;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const get = flag => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };
  if (!get('--rows') || !get('--out')) throw new Error('Usage: node --env-file=<key> scripts/build-recheck.mjs --rows <private rows> --out <private dir>');
  console.log(JSON.stringify(await buildRecheck({ rowsFile: get('--rows'), outDir: get('--out') }), null, 1));
}
