// Every number the README quotes about the first sample and real-wallet cohort must match data/*.json.
import test from 'node:test';
import { shortDrops } from '../lib/engine/replay.mjs';
import { headlineLines } from '../lib/ui/headline.mjs';
import { formatHoldingAmount } from '../lib/ui/format.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const [ars] = JSON.parse(readFileSync(new URL('../data/samples.json', import.meta.url), 'utf8'));
const cohort = JSON.parse(readFileSync(new URL('../data/cohort.json', import.meta.url), 'utf8'));
const headline = JSON.parse(readFileSync(new URL('../data/headline.json', import.meta.url), 'utf8'));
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
    `it could sell for ARS ${n(ars.funnel.couldSellNow)}`,
    `Jupiter would pay ${((1 - holding('HUAHUA').couldSellLocal / holding('HUAHUA').valueLocal) * 100).toFixed(1)}% less than HUAHUA's price`,
    `HUAHUA fell ${pct(holding('HUAHUA').worstRatio)}`,
    `SOL ${pct(holding('SOL').worstRatio)}`,
    `USDC lost ${pct(holding('USDC').worstRatio)}`,
    `ARS ${n(ars.rate.usdToLocal)} per dollar, ${ars.rate.gapPct.toFixed(2)}% more`,
    `about ${formatHoldingAmount(ars.protect.inputEstimate)} ${ars.protect.fromSymbol} for ${Number(ars.protect.outAmount).toFixed(2)} USDC`,
    `${ars.protect.fromSymbol} caused ${Math.round(ars.protect.riskShare * 100)}% of the drop`,
    `would leave ARS ${n(ars.protect.after.worstStretch)}`,
  ];
  // The stretch count and each drop's range of start dates (stretches that start a few days apart are one drop).
  const f = ars.funnel;
  const drops = shortDrops(f.shortMap, f.firstStart, ars.inputs.window);
  const words = ['no', 'one', 'two', 'three', 'four', 'five'];
  assert.ok(drops.length >= 1 && drops.length < words.length);
  claims.push(`${f.shortStretches} of the past year's ${f.windowsChecked} stretches of 21 days`,
    `${words[drops.length]} drop${drops.length === 1 ? '' : 's'}.`,
    drops.map(d => `${day(d.firstStart)} to ${day(d.lastStart)} ${d.lastStart.slice(0, 4)}`).join(' and '),
    `not ${f.shortStretches} separate events`);
  for (const claim of claims) assert.ok(readme.includes(claim), `README is missing: ${claim}`);
  assert.equal(ars.verdict, 'short'); assert.equal(ars.protect.after.verdict, 'covered');
  assert.deepEqual(new Set(ars.rate.exchanges.map(e => e.name)), new Set(['Bitso', 'Binance']));
});

test('README quotes the headline exactly as data/headline.json has it, and the 4 Dec selection as data/cohort.json has it', () => {
  const hm = headline._meta;
  const lines = headlineLines(headline);
  const at = t => headline.sensitivity.find(s => s.holdingsToBill === t);
  const hDate = `${day(hm.date)} ${hm.date.slice(0, 4)}`;
  const time = iso => iso.slice(11, 16);
  const claims = [
    `## ${hm.walletsKept} trading wallets, one bill`,
    `${lines.lead} ${lines.second}`,
    `**Twice the bill:** ${at(2).januaryShort} of ${hm.walletsKept} wallets would have missed a bill due in ${hm.windowDays} days, in a stretch starting in January 2026.`,
    `**1.5 times the bill:** ${at(1.5).januaryShort} of ${hm.walletsKept} would have. SOL's own fall was ${headline.solShareOfShortfallPct}% of their shortfall. Held 1.25 times over: ${at(1.25).januaryShort} of ${hm.walletsKept}.`,
    `**Measured on ${hDate}** (${time(hm.readFrom)} to ${time(hm.readTo)} UTC), in US dollars`,
    `On ${hDate} the same ${hm.walletsReread} were read again: ${hm.walletsKept} still qualified (${hm.dropped.underMinimum} now held under $100 and ${hm.dropped.shortHistory} had too little price history).`,
  ];
  // The headline counts shortfalls in January stretches; every number in it is from the one 5 Dec dataset.
  assert.equal(headline.shortAtOnePointFive, at(1.5).walletsShort);
  const meta = cohort._meta;
  const sDate = `${day(meta.date)} ${meta.date.slice(0, 4)}`;
  assert.equal(hm.selectedOn, meta.date);
  assert.equal(hm.walletsReread, meta.walletsKept);
  claims.push(
    `How the wallets were picked, on ${sDate}:`,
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
  );
  for (const claim of claims) assert.ok(readme.includes(claim), `README is missing headline claim: ${claim}`);
});

test('README follows Covered voice and wording rules', () => {
  assert.doesNotMatch(readme, /\brent\b/i);
  assert.doesNotMatch(readme, /\b(safe|count on|guaranteed)\b/i);
  assert.doesNotMatch(readme, /\b(I|me|my|mine|we|us|our|ours)\b/);
});
