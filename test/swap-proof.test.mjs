import test from 'node:test';
import assert from 'node:assert/strict';
import { summariseSwap, readSwap, formatSwap } from '../scripts/swap-proof.mjs';

const WALLET = 'Wa11et1111111111111111111111111111111111111';
const EURC = 'HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr';
const JUP = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const tx = {
  slot: 10, blockTime: 1765000000,
  transaction: { signatures: ['sig1'], message: {
    accountKeys: [{ pubkey: WALLET }, { pubkey: 'NewAta111' }, { pubkey: JUP }],
    instructions: [{ programId: 'ComputeBudget111111111111111111111111111111' }, { programId: JUP }] } },
  meta: { err: null, fee: 5000,
    preBalances: [1_000_000_000, 0, 1], postBalances: [747_955_720, 2_039_280, 1],
    preTokenBalances: [], postTokenBalances: [{ owner: WALLET, mint: EURC, uiTokenAmount: { uiAmountString: '9.12' } }],
    innerInstructions: [] },
};

test('swap proof reads the sale, the stablecoin, the fee and the new account deposit', async () => {
  const s = summariseSwap(tx);
  assert.equal(s.wallet, WALLET); assert.equal(s.succeeded, true); assert.equal(s.viaJupiter, true);
  assert.equal(s.networkFeeSol, 0.000005); assert.equal(s.newAccountDepositSol, 0.00203928);
  assert.equal(s.solChange, -0.25204428);
  assert.deepEqual(s.tokens, [{ mint: EURC, change: 9.12 }]);
  assert.match(formatSwap(s, { [EURC]: 'EURC' }), /Received: 9\.12 EURC/);
  assert.throws(() => summariseSwap(tx, 'Other1111'), /not part of this transaction/);
  assert.throws(() => summariseSwap(null), /not found/);
  let sent;
  const fetchImpl = async (_url, init) => { sent = JSON.parse(init.body); return { ok: true, json: async () => ({ result: tx }) }; };
  assert.equal((await readSwap('sig1', { fetchImpl })).signature, 'sig1');
  assert.equal(sent.params[1].commitment, 'finalized'); assert.equal(sent.params[1].maxSupportedTransactionVersion, 1);
});
