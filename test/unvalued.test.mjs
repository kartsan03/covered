import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBalance, loadBalances } from '../lib/engine/holdings.mjs';
import { prepareHoldings, UNVALUED } from '../lib/engine/replay.mjs';
import { loadSaleQuotes } from '../lib/server/sale-quotes.mjs';
import { SOL } from '../lib/currencies.mjs';

// A look-alike token as CoinGecko's wallet balances return it: a last price, no value, almost no reserve.
const lookalike = { network: 'solana', token_type: 'spl', address: '5GMRaMwB6abzdHL8PaJqdLJ7NLEVgGFHi61rvHsnHBT7', name: 'USD Coin', symbol: 'USDC',
  decimals: 6, coingecko_coin_id: null, balance_raw: '12264087449', balance: '12264.087449', price_usd: '0.982200386059183', value_usd: null,
  total_reserve_in_usd: '0.317792' };
const sol = { network: 'solana', token_type: 'native', address: SOL.nativeAddress, name: 'Solana', symbol: 'SOL', decimals: 9,
  coingecko_coin_id: 'solana', balance_raw: '9000000000', balance: '9', price_usd: '140', value_usd: '1260', total_reserve_in_usd: '16000000000' };

test('a balance CoinGecko gives no value is marked unvalued and adds nothing to the reported total', () => {
  const h = normalizeBalance(lookalike);
  assert.equal(h.unvalued, true);
  assert.equal(h.reportedValueUsd, 0);
  assert.equal(h.priceUsd > 0, true);
});

test('a balance without the value field keeps the price times amount fallback', () => {
  const { value_usd, ...noField } = lookalike;
  const h = normalizeBalance(noField);
  assert.equal(h.unvalued, undefined);
  assert.ok(Math.abs(h.reportedValueUsd - 12264.087449 * 0.982200386059183) < 1e-6);
});

test('an unvalued token shows zero, sells for zero and is not counted, even with a quote', () => {
  const holdings = [normalizeBalance(sol), normalizeBalance(lookalike)];
  const quotes = new Map([[lookalike.address, { status: 'quoted', couldSellUsd: 12000, impactPct: 1 }]]);
  const [s, l] = prepareHoldings(holdings, quotes);
  assert.equal(l.valueUsd, 0);
  assert.equal(l.couldSellUsd, 0);
  assert.equal(l.counted, false);
  assert.equal(l.reason, UNVALUED);
  assert.equal(s.counted, true);
  assert.equal(s.valueUsd, 1260);
});

test('no sale quote is requested for an unvalued token', async () => {
  const requested = [];
  const fetchImpl = async url => { requested.push(String(url)); return { ok: false, status: 500, json: async () => ({}) }; };
  await loadSaleQuotes([normalizeBalance(lookalike)], { fetchImpl });
  assert.deepEqual(requested, []);
});

test("the wallet's shown total matches CoinGecko's total when it holds an unvalued look-alike", async () => {
  const client = { get: async () => ({ data: { attributes: { total_value_usd: '1260', total_holdings: 2, balances: [sol, lookalike] } } }) };
  const loaded = await loadBalances('wallet', client);
  const prepared = prepareHoldings(loaded.holdings);
  const shown = prepared.reduce((sum, h) => sum + h.valueUsd, 0) + loaded.notChecked.valueUsd;
  assert.equal(shown, 1260);
  assert.equal(loaded.notChecked.valueUsd, 0);
});
