// Every number the README quotes about the first sample must match data/samples.json (rebuild both together).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const [ars] = JSON.parse(readFileSync(new URL('../data/samples.json', import.meta.url), 'utf8'));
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
  for (const claim of claims) assert.ok(readme.includes(claim), `README is missing: ${claim}`);
  assert.equal(ars.verdict, 'short'); assert.equal(ars.protect.after.verdict, 'covered');
  assert.deepEqual(new Set(ars.rate.exchanges.map(e => e.name)), new Set(['Bitso', 'Binance']));
});
