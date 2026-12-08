import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { createClient } from '../lib/server/coingecko.mjs';
import { loadBalances } from '../lib/engine/holdings.mjs';
import { loadHistory, loadChart, divideSeries } from '../lib/engine/history.mjs';
import { loadRate, median } from '../lib/engine/rates.mjs';
import { prepareHoldings, applyHistory, evaluate } from '../lib/engine/replay.mjs';
import { TARGETS } from '../lib/currencies.mjs';
import { isPublicKey } from '../lib/ui/base58.mjs';

export const COHORT_CURRENCIES = ['ARS', 'TRY', 'PHP', 'NGN', 'USD', 'EUR'];
export const COHORT_SEED = 'covered-cohort-v1';
const HOLDINGS_TO_BILL = 1.5;
const WINDOW = 21;
const HISTORY_NOTE = "CoinGecko keeps about half a year (183 days) of on-chain daily prices; older stretches use that token's own worst 21 days.";

// Fisher-Yates with a stable seed; no addresses influence the seed or enter the public output.
export function seededShuffle(values, seed) {
  let state = 2166136261;
  for (const c of String(seed)) state = Math.imul(state ^ c.charCodeAt(0), 16777619) >>> 0;
  const shuffled = [...values];
  for (let i = shuffled.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = Math.floor(state / 4294967296 * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export function usablePool(pool) {
  const a = pool?.attributes;
  if (typeof a?.name !== 'string' || !isPublicKey(a.address)) return false;
  if ([...a.name].some(c => /\p{L}/u.test(c) && !/[a-z]/i.test(c))) return false;
  const symbols = a.name.split('/').map(s => s.trim().split(/\s+/)[0].toUpperCase());
  return symbols.length === 2 && symbols.every(Boolean) && symbols[0] !== symbols[1];
}

export async function selectWallets(client, { candidates = 400, seed = COHORT_SEED } = {}) {
  const pages = await Promise.all([1, 2].map(page => client.get('/onchain/networks/solana/pools', { sort: 'h24_volume_usd_desc', page })));
  if (pages.some(page => !Array.isArray(page?.data))) throw new Error('Pool data did not load.');
  const unique = new Map(pages.flatMap(page => page.data).filter(usablePool).map(pool => [pool.attributes.address, pool]));
  const pools = [...unique.values()].sort((a, b) => Number(b.attributes.volume_usd?.h24 || 0) - Number(a.attributes.volume_usd?.h24 || 0)).slice(0, 20);
  const frequency = new Map();
  let tradesRead = 0;
  for (const pool of pools) {
    const body = await client.get(`/onchain/networks/solana/pools/${pool.attributes.address}/trades`);
    if (!Array.isArray(body?.data)) throw new Error('Trade data did not load.');
    tradesRead += body.data.length;
    for (const trade of body.data) {
      const a = trade?.attributes;
      if (a?.is_anomalous === true || !isPublicKey(a?.tx_from_address)) continue;
      frequency.set(a.tx_from_address, (frequency.get(a.tx_from_address) || 0) + 1);
    }
  }
  const eligible = [...frequency].filter(([, count]) => count < 3).map(([address]) => address);
  return { addresses: seededShuffle(eligible, seed).slice(0, candidates), poolsUsed: pools.length, tradesRead,
    candidatesFound: eligible.length, highFrequencyDropped: [...frequency.values()].filter(count => count >= 3).length };
}

const percent = (count, total) => total ? Number((count / total * 100).toFixed(2)) : 0;
export function aggregateCohort(rows) {
  return Object.fromEntries(COHORT_CURRENCIES.map(code => {
    const checked = rows.map(row => row.currencies[code]);
    const walletsShort = checked.filter(row => row.short).length;
    const sensitivity = [1.25, 2].map(holdingsToBill => {
      const n = checked.filter(row => row.worstRatio < 1 / holdingsToBill).length;
      return { holdingsToBill, walletsShort: n, walletsChecked: checked.length, pctShort: percent(n, checked.length) };
    });
    return [code, { walletsShort, walletsChecked: checked.length, pctShort: percent(walletsShort, checked.length),
      medianWorstFallPct: checked.length ? Number(median(checked.map(row => (1 - row.worstRatio) * 100)).toFixed(2)) : null, sensitivity }];
  }));
}

// Keep calls below this host's shared 120/minute ceiling, including history calls for new tokens.
function pacedClient() {
  const client = createClient();
  let queue = Promise.resolve(), last = 0;
  return {
    stats: client.stats,
    get(...args) {
      const response = queue.then(async () => {
        await wait(Math.max(0, last + 550 - Date.now()));
        last = Date.now();
        return client.get(...args);
      });
      queue = response.catch(() => {});
      return response;
    },
  };
}

export async function buildCohort({ client = pacedClient(), now = Date.now(), wallets = 150, candidates = 400,
  seed = COHORT_SEED, progress = text => process.stderr.write(`${text}\n`), outputDir, callBudget = Infinity } = {}) {
  // Count actual HTTP attempts when exposed by the client (excluding cache hits); fallback to logical gets for mocks.
  let logicalCalls = 0;
  const paced = client;
  const httpCalls = () => (paced.stats && Number.isFinite(paced.stats.calls) ? paced.stats.calls : logicalCalls);
  client = { get: (...args) => { logicalCalls++; return paced.get(...args); } };
  let stoppedForBudget = false;
  if (![wallets, candidates].every(n => Number.isSafeInteger(n) && n > 0)) throw new Error('Wallet and candidate limits must be positive integers.');
  const selection = await selectWallets(client, { candidates, seed });
  const histories = new Map();
  const historyFor = h => {
    if (!histories.has(h.mint)) histories.set(h.mint, loadHistory(h, client, now).catch(() => null));
    return histories.get(h.mint);
  };
  const usd = await historyFor(TARGETS.USDC);
  if (!usd || usd.size < 30) throw new Error('Dollar history did not load.');
  const currencyData = new Map(await Promise.all(COHORT_CURRENCIES.map(async code => {
    if (code === 'USD') return [code, { fx: new Map([...usd.keys()].map(day => [day, 1])), rate: 1 }];
    const [local, rate] = await Promise.all([loadChart('usd-coin', code.toLowerCase(), client, now), loadRate(code, client, now)]);
    const fx = divideSeries(local, usd);
    if (fx.size < 30) throw new Error('Currency history did not load.');
    return [code, { fx, rate: rate.usdToLocal }];
  })));
  const rows = [];
  let candidatesTried = 0, failedWallets = 0;
  const dropped = { underMinimum: 0, overMaximum: 0, shortHistory: 0 };
  for (const address of selection.addresses) {
    if (httpCalls() >= callBudget) { stoppedForBudget = true; break; }
    candidatesTried++;
    try {
      const loaded = await loadBalances(address, client);
      const prepared = prepareHoldings(loaded.holdings); // Deliberately no Jupiter quotes in this measurement.
      const walletShows = prepared.reduce((sum, h) => sum + h.valueUsd, 0) + loaded.notChecked.valueUsd;
      if (walletShows < 100) dropped.underMinimum++;
      else if (walletShows > 25_000) dropped.overMaximum++;
      else {
        const saleUsd = prepared.reduce((sum, h) => sum + h.couldSellUsd, 0);
        const toLoad = prepared.filter(h => h.couldSellUsd > 0 && (h.counted || h.coinId || h.couldSellUsd >= saleUsd * 0.01));
        await Promise.all(toLoad.map(async h => applyHistory(h, await historyFor(h))));
        const usableUsd = prepared.filter(h => h.historyDays >= 30).reduce((sum, h) => sum + h.couldSellUsd, 0);
        if (saleUsd > 0 && usableUsd >= saleUsd * 0.9) {
          const currencies = Object.fromEntries(COHORT_CURRENCIES.map(code => {
            const { fx, rate } = currencyData.get(code);
            const answer = evaluate(prepared, fx, { bill: saleUsd * rate / HOLDINGS_TO_BILL, window: WINDOW }, rate, now);
            return [code, { short: answer.verdict === 'short', drops: answer.funnel.shortDrops.length, worstRatio: answer.funnel.worstRatio }];
          }));
          rows.push({ address, walletShowsUsd: walletShows, saleUsd, historySaleShare: usableUsd / saleUsd, currencies });
        } else dropped.shortHistory++;
      }
    } catch { failedWallets++; }
    if (candidatesTried % 25 === 0) progress(`Tried ${candidatesTried} wallets; kept ${rows.length} of ${wallets}.`);
    if (rows.length >= wallets) break;
  }
  const calls = httpCalls();
  const date = new Date(now).toISOString().slice(0, 10);
  const cohort = { _meta: { date, asOf: new Date(now).toISOString(), poolsUsed: selection.poolsUsed, tradesRead: selection.tradesRead,
    candidatesFound: selection.candidatesFound, candidatesTried, walletsKept: rows.length, failedWallets, dropped,
    calls, ...(Number.isFinite(callBudget) ? { callBudget, stoppedForBudget } : {}),
    highFrequencyDropped: selection.highFrequencyDropped,
    filters: { walletShowsUsd: { min: 100, max: 25000 }, minimumHistoryDays: 30, minimumHistorySaleShare: 0.9,
      maximumTradesPerAddress: 2, anomalousTrades: 'excluded', equalSymbolPools: 'excluded', nonAsciiLetterPools: 'excluded',
      requestedWallets: wallets, maximumCandidates: candidates, poolSort: 'h24_volume_usd_desc', poolPages: [1, 2] },
    seed, holdingsToBill: HOLDINGS_TO_BILL, windowDays: WINDOW, historyNote: HISTORY_NOTE,
    saleValueNote: "Sale values use CoinGecko's pool-reserve estimate, without Jupiter quotes.",
    source: 'Derived from CoinGecko and GeckoTerminal data' }, ...aggregateCohort(rows) };
  const raw = { _meta: cohort._meta, wallets: rows };
  if (outputDir) {
    await mkdir(join(outputDir, 'raw'), { recursive: true });
    await writeFile(join(outputDir, 'raw', `cohort-${date}.json`), JSON.stringify(raw, null, 2) + '\n', { mode: 0o600 });
    await writeFile(join(outputDir, 'cohort.json'), JSON.stringify(cohort, null, 2) + '\n');
  }
  progress(`Finished: tried ${candidatesTried} wallets; kept ${rows.length} of ${wallets}.`);
  return { cohort, raw };
}

export function parseArgs(args) {
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    if (!['--wallets', '--candidates'].includes(args[i]) || !/^[1-9]\d*$/.test(args[i + 1] || '')) throw new Error('Usage: node scripts/build-cohort.mjs [--wallets 150] [--candidates 400]');
    const key = args[i].slice(2), n = Number(args[i + 1]);
    if (key in options || !Number.isSafeInteger(n)) throw new Error('Invalid or duplicate limit.');
    options[key] = n;
  }
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await buildCohort({ ...parseArgs(process.argv.slice(2)), outputDir: fileURLToPath(new URL('../data/', import.meta.url)) });
  } catch {
    process.stderr.write('Cohort build failed. Check the API key and limits (--wallets 150 --candidates 400), then retry.\n');
    process.exitCode = 1;
  }
}
