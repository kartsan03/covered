// Every number the README quotes about the first sample and real-wallet cohort must match data/*.json.
import test from 'node:test';
import { shortDrops } from '../lib/engine/replay.mjs';
import { formatCohortPct, sensitivityPct } from '../lib/ui/cohort.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const [ars] = JSON.parse(readFileSync(new URL('../data/samples.json', import.meta.url), 'utf8'));
const cohort = JSON.parse(readFileSync(new URL('../data/cohort.json', import.meta.url), 'utf8'));
const n = v => Math.round(v).toLocaleString('en-US');
const pct = r => `${Math.abs((r - 1) * 100).toFixed(1)}%`;
const day = d => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const holding = sym => ars.holdings.find(h => h.symbol === sym);

test('README quotes the first sample exactly as data/samples.json has it', () => {
  const claims = [
    `ARS ${n(ars.inputs.bill)} due in ${ars.inputs.daysUntilDue} days`,
    `ARS ${n(ars.shortBy)} short`,
    `would leave ARS ${n(ars.funnel.worstStretch)}`,
    `ARS ${n(ars.funnel.walletShows)} the wallet shows`,
    `(${day(ars.funnel.worstWindow.start)} to ${day(ars.funnel.worstWindow.end)} ${ars.funnel.worstWindow.end.slice(0, 4)})`,
    `SOL fell ${pct(holding('SOL').worstRatio)}`,
    `JUP ${pct(holding('JUP').worstRatio)}`,
    `USDC lost ${pct(holding('USDC').worstRatio)}`,
    `ARS ${n(ars.rate.usdToLocal)} per dollar, ${ars.rate.gapPct.toFixed(2)}% more`,
    `about ${ars.protect.solEstimate.toFixed(2)} SOL for ${Number(ars.protect.outAmount).toFixed(2)} USDC`,
    `would leave ARS ${n(ars.protect.after.worstStretch)}`,
  ];
  // The stretch count and the dates of the first and last short stretch (from the per-stretch map).
  const f = ars.funnel, startOf = i => new Date(Date.parse(f.firstStart) + i * 86_400_000).toISOString().slice(0, 10);
  const [first, last] = [startOf(f.shortMap.indexOf('1')), startOf(f.shortMap.lastIndexOf('1'))];
  const [d1, d2] = [day(first), day(last)];
  claims.push(`${f.shortStretches} of the past year's ${f.windowsChecked} stretches of 21 days`,
    d1.split(' ')[1] === d2.split(' ')[1] ? `between ${d1.split(' ')[0]} and ${d2} ${last.slice(0, 4)}` : `between ${d1} and ${d2} ${last.slice(0, 4)}`);
  const drops = shortDrops(f.shortMap, f.firstStart, ars.inputs.window);
  assert.equal(drops.length, 1);
  claims.push(`one drop. ${f.shortStretches} of the past year's`, `not ${f.shortStretches} separate events`);
  for (const claim of claims) assert.ok(readme.includes(claim), `README is missing: ${claim}`);
  assert.equal(ars.verdict, 'short'); assert.equal(ars.protect.after.verdict, 'covered');
  assert.deepEqual(new Set(ars.rate.exchanges.map(e => e.name)), new Set(['Bitso', 'Binance']));
});

test('README quotes the real-wallet cohort exactly as data/cohort.json has it', () => {
  const meta = cohort._meta;
  const usd = cohort.USD;
  const s2 = usd.sensitivity.find(s => s.holdingsToBill === 2);
  const s125 = usd.sensitivity.find(s => s.holdingsToBill === 1.25);
  assert.ok(s2 && s125);

  const dateLabel = `${day(meta.date)} ${meta.date.slice(0, 4)}`;
  const claims = [
    `## ${meta.walletsKept} trading wallets, one bill`,
    `On ${dateLabel}, **${formatCohortPct(usd.pctShort)} of ${meta.walletsKept} wallets trading on Solana's busiest pools (${usd.walletsShort} of ${usd.walletsChecked}, in US dollars)**`,
    `held ${meta.holdingsToBill} times over`,
    `worst ${meta.windowDays} days`,
    `median worst ${meta.windowDays}-day fall: ${usd.medianWorstFallPct.toFixed(1)}%`,
    `Held 2 times over: **${formatCohortPct(sensitivityPct(usd, 2))} (${s2.walletsShort} of ${s2.walletsChecked})**`,
    `Held 1.25 times over: **${formatCohortPct(sensitivityPct(usd, 1.25))} (${s125.walletsShort} of ${s125.walletsChecked})**`,
    `${meta.poolsUsed} busiest Solana pools`,
    `${n(meta.tradesRead)} trades`,
    `${n(meta.highFrequencyDropped)} addresses`,
    `${n(meta.candidatesFound)} remaining addresses`,
    `${n(meta.candidatesTried)} were checked`,
    `keep ${meta.walletsKept} wallets`,
    `$${n(meta.filters.walletShowsUsd.min)} to $${n(meta.filters.walletShowsUsd.max)}`,
    `${Math.round(meta.filters.minimumHistorySaleShare * 100)}% of sale value`,
    `${meta.filters.minimumHistoryDays} or more days`,
    `${n(meta.dropped.underMinimum)} held under $${n(meta.filters.walletShowsUsd.min)}`,
    `${n(meta.dropped.overMaximum)} held over $${n(meta.filters.walletShowsUsd.max)}`,
    `${n(meta.dropped.shortHistory)} had too little price history`,
  ];
  // The cross-currency range quoted in the README.
  const pcts = ['ARS', 'TRY', 'PHP', 'NGN', 'USD', 'EUR'].map(code => Math.round(cohort[code].pctShort));
  claims.push(`between ${Math.min(...pcts)}% and ${Math.max(...pcts)}%`);
  for (const claim of claims) assert.ok(readme.includes(claim), `README is missing cohort claim: ${claim}`);
});

test('README follows Covered voice and wording rules', () => {
  assert.doesNotMatch(readme, /\brent\b/i);
  assert.doesNotMatch(readme, /\b(safe|count on|guaranteed)\b/i);
  assert.doesNotMatch(readme, /\b(I|me|my|mine|we|us|our|ours)\b/);
});
