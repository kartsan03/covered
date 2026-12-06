import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterSwapHoldings } from '../scripts/build-after-swap.mjs';

const answers = JSON.parse(readFileSync(new URL('../data/samples.json', import.meta.url), 'utf8'));
const recheck = JSON.parse(readFileSync(new URL('../data/recheck.json', import.meta.url), 'utf8'));

test('the published after-swap weights follow from each example answer', () => {
  for (const [id, s] of Object.entries(recheck.samples)) {
    const built = afterSwapHoldings(answers[Number(s.answerKey)]);
    assert.ok(built && s.afterSwap, `${id} has a swap and published after-swap holdings`);
    const total = built.holdings.reduce((sum, h) => sum + h.couldSellUsd, 0);
    const counted = built.holdings.filter(h => h.counted);
    assert.deepEqual(counted.map(h => h.symbol), s.afterSwap.holdings.map(h => h.symbol), id);
    counted.forEach((h, i) => assert.ok(Math.abs(h.couldSellUsd / total - s.afterSwap.holdings[i].weight) < 1e-12, `${id} ${h.symbol}`));
    assert.ok(Math.abs(total * built.saleRate / s.afterSwap.couldSellNow - 1) < 1e-12, `${id} sale value`);
    assert.equal(Math.min(...s.afterSwap.stretchValues), s.afterSwap.worst, `${id} worst is the lowest stretch`);
    assert.equal(s.afterSwap.worst, answers[Number(s.answerKey)].protect.after.worstStretch, `${id} worst is the answer's`);
  }
});

const answer = ({ fromMint, holdings, inputEstimate, outAmount }) => ({
  inputs: { sampleId: 'x' }, rate: { usdToLocal: 2, offrampPct: 0 },
  protect: { possible: true, fromMint, targetMint: 'USDC', inputEstimate, outAmount },
  holdings: holdings.map(([mint, amount, priceUsd, couldSellUsd]) => ({ mint, symbol: mint, coinId: mint.toLowerCase(), amount, priceUsd,
    counted: true, reason: null, couldSellLocal: couldSellUsd * 2, valueLocal: amount * priceUsd * 2 })),
});

test('the sold token shrinks pro rata, the network fee comes off SOL, the stablecoin grows at its price', () => {
  const SOL = 'So11111111111111111111111111111111111111112';
  const built = afterSwapHoldings(answer({ fromMint: 'TOK', inputEstimate: 250, outAmount: '30.000000',
    holdings: [['TOK', 1000, 0.1, 90], [SOL, 1, 100, 100], ['USDC', 10, 1, 10]] }));
  const by = Object.fromEntries(built.holdings.map(h => [h.mint, h]));
  assert.ok(Math.abs(by.TOK.couldSellUsd - 67.5) < 1e-9);
  assert.ok(Math.abs(by[SOL].amount - 0.9999) < 1e-12);
  assert.equal(by.USDC.amount, 40);
  assert.equal(by.USDC.couldSellUsd, 40);
});

test('a remainder under 1% of the sale value after the swap counts as zero, as in the app', () => {
  const SOL = 'So11111111111111111111111111111111111111112';
  const built = afterSwapHoldings(answer({ fromMint: SOL, inputEstimate: 0.99, outAmount: '99.000000',
    holdings: [[SOL, 1, 100, 100], ['USDC', 10, 1, 10]] }));
  const sol = built.holdings.find(h => h.mint === SOL);
  assert.equal(sol.counted, false);
  assert.ok(built.holdings.find(h => h.mint === 'USDC').counted);
});
