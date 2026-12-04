import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '../lib/server/coingecko.mjs';
import { runCheck } from '../lib/server/check.mjs';
import { buildSavings } from '../lib/engine/savings.mjs';
import { SAMPLES, sampleInput } from '../lib/samples.mjs';
import { createFixtureFetch } from './fixture-fetch.mjs';
import { loadSaleQuotes } from '../lib/server/sale-quotes.mjs';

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
  const samples = [];
  for (const sample of SAMPLES) {
    const start = client.stats.calls;
    const answer = await runCheck(sampleInput(sample, time), { ...deps, client, ...(!fixtures ? { loadSaleQuotes } : {}) }).catch(error => {
      if (fixtures?.missing.length) throw new Error(fixtures.missing.join('\n'));
      throw error;
    });
    samples.push(answer);
    console.log(JSON.stringify({ sample: sample.id, verdict: answer.verdict, shortBy: answer.shortBy, spare: answer.spare,
      worstRatio: answer.funnel.worstRatio, worstWindow: answer.funnel.worstWindow, protect: answer.protect?.outAmount ?? null,
      possible: answer.protect?.possible ?? null, calls: client.stats.calls - start }));
  }
  await writeFile(new URL('samples.json', data), JSON.stringify(samples, null, 2) + '\n');
  console.log(`Derived data written; ${client.stats.calls} CoinGecko calls${raw ? ' served offline' : ''}.`);
  return { samples, savings, calls: client.stats.calls };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length && (args[0] !== '--raw' || args.length !== 2)) throw new Error('Usage: node scripts/build-derived.mjs [--raw directory]');
  await buildDerived({ raw: args[1] });
}
