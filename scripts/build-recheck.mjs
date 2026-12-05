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
  return { sale, janMin: all.length ? Math.min(...all) : null, janMinReal: real.length ? Math.min(...real) : null, janFilled: jan.some(k => rep.fills[k]) };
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
      const held = { mint: h.mint, symbol: h.symbol, coinId: h.coinId, valueUsd: h.valueUsd, couldSellUsd: h.couldSellUsd, counted, reason: h.reason, prices: new Map() };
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
    });
    analysis.push({ janMinPublished: row.janMinRatio, janMin: base.janMin, janMinReal: base.janMinReal, janFilled: base.janFilled, sale: base.sale,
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
  const cohort = { asOf, yearStart: utcDay(midnight(now) - 364 * DAY), window: WINDOW, currency: 'usd',
    january: { from: '2026-01-01', to: '2026-01-31' }, published: { of: rows.length, short: summary.published }, wallets: published };
  const target = new URL('../data/recheck.json', import.meta.url);
  const current = await readFile(target, 'utf8').then(JSON.parse).catch(() => ({}));
  await writeFile(target, JSON.stringify({ ...current, _meta: { ...(current._meta || {}), tolerancePct: 0.5, note: 'Derived numbers only: no price series, no wallet addresses.' }, cohort }, null, 1) + '\n');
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
