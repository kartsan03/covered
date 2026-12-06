// Adds each example's holdings after its protecting swap to data/recheck.json, so a rerun can replay the swap too:
// the sale weights after the swap and the value of every stretch. It starts from the published answer
// (data/samples.json: amounts, sale values, the swap's sold and received amounts) and the same price history, and
// stops unless its worst stretch equals the answer's own "after the swap" figure.
// Usage: node --env-file=<key file> scripts/build-after-swap.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '../lib/server/coingecko.mjs';
import { loadFx, loadHistory } from '../lib/engine/history.mjs';
import { applyHistory, evaluate, replay } from '../lib/engine/replay.mjs';
import { NETWORK_FEE_SOL } from '../lib/engine/protect.mjs';
import { SOL, CURRENCIES } from '../lib/currencies.mjs';

const MATCH = 1e-9;

/** Sale values (USD) after the swap, from the answer: the source shrinks pro rata, the target grows at its price. */
export function afterSwapHoldings(answer) {
  const p = answer.protect;
  if (!p?.possible) return null;
  const saleRate = answer.rate.usdToLocal * (1 - (answer.rate.offrampPct || 0) / 100);
  const before = answer.holdings.map(h => ({ mint: h.mint, symbol: h.symbol, coinId: h.coinId ?? null, amount: h.amount,
    priceUsd: h.priceUsd, counted: h.counted, reason: h.reason ?? null, couldSellUsd: h.couldSellLocal / saleRate, valueUsd: h.valueLocal / answer.rate.usdToLocal }));
  const isSol = p.fromMint === SOL.mint;
  const out = Number(p.outAmount);
  const after = before.map(h => {
    const left = h.mint === p.fromMint ? Math.max(0, h.amount - p.inputEstimate)
      : !isSol && h.mint === SOL.mint ? h.amount - NETWORK_FEE_SOL : h.amount;
    // The target stablecoin counts at its priced value; every other sale value scales with the amount left.
    const couldSellUsd = h.mint === p.targetMint ? left * h.priceUsd : h.couldSellUsd * (h.amount > 0 ? left / h.amount : 0);
    const share = h.amount > 0 ? left / h.amount : 0;
    return { ...h, amount: left, couldSellUsd, valueUsd: h.valueUsd * share };
  });
  const target = after.find(h => h.mint === p.targetMint);
  if (!target) throw new Error(`${answer.inputs.sampleId}: the swap target is not in the wallet yet; not handled`);
  target.amount += out;
  target.couldSellUsd = target.amount * target.priceUsd;
  target.valueUsd = target.couldSellUsd;
  // The app's own rule (prepareHoldings): the largest holdings count until they make 99% of the sale value; the rest
  // count as zero. A swap can push a small remainder (such as the SOL kept for fees) under that line.
  const total = after.reduce((s, h) => s + h.couldSellUsd, 0);
  let selected = 0;
  for (const h of [...after].sort((x, y) => y.couldSellUsd - x.couldSellUsd)) {
    const eligible = h.counted || h.reason === 'small: counted as zero';
    h.counted = eligible && h.couldSellUsd > 0 && selected < total * 0.99;
    if (h.counted) selected += h.couldSellUsd;
  }
  return { saleRate, holdings: after };
}

export async function buildAfterSwap({ client = createClient({ callsPerMinute: 250 }) } = {}) {
  const samplesFile = new URL('../data/samples.json', import.meta.url);
  const recheckFile = new URL('../data/recheck.json', import.meta.url);
  const answers = JSON.parse(await readFile(samplesFile, 'utf8'));
  const recheck = JSON.parse(await readFile(recheckFile, 'utf8'));
  const report = [];
  for (const [id, published] of Object.entries(recheck.samples)) {
    const answer = answers[Number(published.answerKey)];
    const built = afterSwapHoldings(answer);
    if (!built) { delete published.afterSwap; report.push({ id, afterSwap: 'no swap offered' }); continue; }
    const time = Date.parse(answer.asOf);
    // The answer is from an earlier day: ask for enough extra days to reach the first day of its year.
    const extra = Math.max(0, Math.ceil((Date.now() - time) / 86_400_000));
    const reach = { ...client, get: (path, params) => client.get(path, params?.days ? { ...params, days: params.days + extra } : params) };
    const vs = CURRENCIES.find(c => c.code === answer.inputs.currency).vs;
    const fx = await loadFx(vs, reach, time);
    for (const h of built.holdings) if (h.counted) applyHistory(h, await loadHistory(h, reach, time));
    if (!built.holdings.every(h => !h.counted || h.historyDays >= 30)) throw new Error(`${id}: a counted token lost its history`);
    const result = evaluate(built.holdings, fx, answer.inputs, answer.rate.usdToLocal, time, built.saleRate);
    const expected = answer.protect.after.worstStretch;
    const gap = Math.abs(result.funnel.worstStretch / expected - 1);
    if (!(gap <= MATCH)) throw new Error(`${id}: after-swap worst ${result.funnel.worstStretch} does not match the answer's ${expected}`);
    const rep = replay(built.holdings, fx, answer.inputs.window, time);
    const total = built.holdings.reduce((s, h) => s + h.couldSellUsd, 0);
    const counted = built.holdings.filter(h => h.counted && h.couldSellUsd > 0);
    published.afterSwap = {
      couldSellNow: result.funnel.couldSellNow,
      holdings: counted.map(h => ({ symbol: h.symbol, coinId: h.coinId, ...(h.coinId ? {} : { mint: h.mint }), weight: h.couldSellUsd / total, counted: true })),
      uncountedWeight: built.holdings.filter(h => !counted.includes(h)).reduce((s, h) => s + h.couldSellUsd, 0) / total,
      stretchValues: rep.ratios.map(r => result.funnel.couldSellNow * r),
      fillMap: result.funnel.fillMap, shortMap: result.funnel.shortMap,
      worst: result.funnel.worstStretch,
      worstWindow: { start: result.funnel.worstWindow?.start ?? null, end: result.funnel.worstWindow?.end ?? null },
      verdict: result.verdict, shortBy: result.shortBy, spare: result.spare,
    };
    report.push({ id, worst: result.funnel.worstStretch, published: expected, gap, verdict: result.verdict });
  }
  await writeFile(recheckFile, JSON.stringify(recheck, null, 1) + '\n');
  return { report, calls: client.stats?.calls ?? null };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(JSON.stringify(await buildAfterSwap(), null, 1));
}
