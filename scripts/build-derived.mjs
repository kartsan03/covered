import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '../lib/server/coingecko.mjs';
import { runCheck } from '../lib/server/check.mjs';
import { buildSavings } from '../lib/engine/savings.mjs';
import { SAMPLES, sampleInput } from '../lib/samples.mjs';
import { createFixtureFetch } from './fixture-fetch.mjs';
import { loadSaleQuotes } from '../lib/server/sale-quotes.mjs';
import { loadMintRules } from '../lib/server/token-accounts.mjs';
import { replay } from '../lib/engine/replay.mjs';
import { readFile } from 'node:fs/promises';
import { GRID_DAYS, billSteps, summarisePoint, assertGridMatchesAnswer } from '../lib/sample-grid.mjs';

// One Jupiter sale quote and one mint-rule read per token list for the whole build, so the grid's answers use exactly
// the inputs of the sample answers they sit next to.
const memo = load => { const seen = new Map(); return arg => { const key = JSON.stringify(arg, (k, v) => (v instanceof Map ? [...v] : v));
  if (!seen.has(key)) seen.set(key, load(arg)); return seen.get(key); }; };

/** What scripts/recheck.mjs needs to rerun one sample: sale weights, the value of every stretch, and the answer's results. */
export function recheckSample(answer, captured, index) {
  const f = answer.funnel;
  const held = captured.prepared;
  const total = held.reduce((s, h) => s + h.couldSellUsd, 0);
  const counted = held.filter(h => h.counted && h.couldSellUsd > 0);
  const rep = replay(held, captured.fx, answer.inputs.window, captured.time);
  return { answerKey: String(index), asOf: answer.asOf, yearStart: f.firstStart, window: answer.inputs.window,
    currency: answer.inputs.currency, bill: answer.inputs.bill, couldSellNow: f.couldSellNow,
    holdings: counted.map(h => ({ symbol: h.symbol, coinId: h.coinId ?? null, ...(h.coinId ? {} : { mint: h.mint }), weight: h.couldSellUsd / total, counted: true })),
    uncountedWeight: held.filter(h => !counted.includes(h)).reduce((s, h) => s + h.couldSellUsd, 0) / total,
    stretchValues: rep.ratios.map(r => f.couldSellNow * r), fillMap: f.fillMap, shortMap: f.shortMap,
    worst: { value: f.worstStretch, start: f.worstWindow?.start ?? null, end: f.worstWindow?.end ?? null },
    shortBy: answer.shortBy, spare: answer.spare, verdict: answer.verdict, drops: f.shortDrops,
    observed: { stretches: f.observed.stretches, shortStretches: f.observed.shortStretches, worst: f.observed.worst ?? null, worstStart: f.observed.worstWindow?.start ?? null } };
}

export async function buildDerived({ raw } = {}) {
  const fixtures = raw ? await createFixtureFetch(resolve(raw)) : null;
  const time = fixtures ? fixtures.now() : Date.now();
  const deps = { now: () => time, cache: new Map(), ...(fixtures ? { fetchImpl: fixtures.fetchImpl, getApiKey: () => 'offline-fixtures' } : {}) };
  const client = createClient(deps);
  const usdProxy = Boolean(fixtures && !fixtures.hasExact('/coins/usd-coin/market_chart?vs_currency=usd&days=1095&interval=daily'));
  const savings = await buildSavings(client, time, { usdProxy }).catch(error => {
    if (fixtures?.missing.length) throw new Error(fixtures.missing.join('\n'));
    throw error;
  });
  const data = new URL('../data/', import.meta.url);
  await mkdir(data, { recursive: true });
  await writeFile(new URL('savings.json', data), JSON.stringify(savings, null, 2) + '\n');
  const samples = [], recheck = {}, grids = {};
  const live = !fixtures ? { loadSaleQuotes: memo(loadSaleQuotes), loadMintRules: memo(loadMintRules) } : {};
  for (const sample of SAMPLES) {
    const start = client.stats.calls;
    let captured = null;
    const answer = await runCheck(sampleInput(sample, time), { ...deps, client, ...live,
      onReplay: r => { captured = r; } }).catch(error => {
      if (fixtures?.missing.length) throw new Error(fixtures.missing.join('\n'));
      throw error;
    });
    samples.push(answer);
    recheck[sample.id] = recheckSample(answer, captured, samples.length - 1);
    const points = [];
    for (const days of GRID_DAYS) {
      for (const bill of billSteps(answer.funnel.couldSellNow, sample.bill)) {
        points.push(summarisePoint(await runCheck(sampleInput({ ...sample, bill, days }, time), { ...deps, client, ...live })));
      }
    }
    grids[sample.id] = { asOf: answer.asOf, currency: sample.currency, couldSellNow: answer.funnel.couldSellNow, days: GRID_DAYS, points };
    assertGridMatchesAnswer(grids[sample.id], answer);
    console.log(JSON.stringify({ sample: sample.id, verdict: answer.verdict, shortBy: answer.shortBy, spare: answer.spare,
      worstRatio: answer.funnel.worstRatio, worstWindow: answer.funnel.worstWindow, protect: answer.protect?.outAmount ?? null,
      possible: answer.protect?.possible ?? null, calls: client.stats.calls - start }));
  }
  await writeFile(new URL('samples.json', data), JSON.stringify(samples, null, 2) + '\n');
  await writeFile(new URL('sample-grid.json', data), JSON.stringify({ _meta: { built: new Date(time).toISOString(),
    note: 'The example wallets at other bills and due dates, from the same prices and quotes as samples.json.' }, samples: grids }) + '\n');
  const recheckFile = new URL('recheck.json', data);
  const current = await readFile(recheckFile, 'utf8').then(JSON.parse).catch(() => ({}));
  await writeFile(recheckFile, JSON.stringify({ ...current, _meta: { ...(current._meta || {}), built: new Date(time).toISOString(), tolerancePct: 0.5,
    note: 'Derived numbers only: no price series, no wallet addresses.' }, samples: recheck }, null, 1) + '\n');
  console.log(`Derived data written; ${client.stats.calls} CoinGecko calls${raw ? ' served offline' : ''}.`);
  return { samples, savings, calls: client.stats.calls };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length && (args[0] !== '--raw' || args.length !== 2)) throw new Error('Usage: node scripts/build-derived.mjs [--raw directory]');
  await buildDerived({ raw: args[1] });
}
