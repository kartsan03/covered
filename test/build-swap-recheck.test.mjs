import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balancesAround } from '../scripts/build-swap-recheck.mjs';

const SOL = 'So11111111111111111111111111111111111111112';
const EURC = 'HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr';
const tx = (meta) => ({
  transaction: { message: { accountKeys: [{ pubkey: 'Signer111' }, { pubkey: 'Pool222' }, 'Other333'] } },
  meta: { err: null, preBalances: [250_000_000, 5, 6], postBalances: [74_529_664, 5, 6], preTokenBalances: [], postTokenBalances: [], ...meta },
});

test('balances around a swap: the signer\'s SOL and only its own tokens, empty accounts left out', () => {
  const pool = { mint: EURC, owner: 'Pool222', uiTokenAmount: { uiAmountString: '5000' } };
  const { signer, before, after } = balancesAround(tx({
    preTokenBalances: [pool, { mint: EURC, owner: 'Signer111', uiTokenAmount: { uiAmountString: '0' } }],
    postTokenBalances: [pool, { mint: EURC, owner: 'Signer111', uiTokenAmount: { uiAmountString: '9.95' } }],
  }));
  assert.equal(signer, 'Signer111');
  assert.deepEqual(before, [{ mint: SOL, amount: 0.25 }]);
  assert.deepEqual(after, [{ mint: SOL, amount: 0.074529664 }, { mint: EURC, amount: 9.95 }]);
});

test('balances around a missing or failed transaction throw', () => {
  assert.throws(() => balancesAround(null), /not found/);
  assert.throws(() => balancesAround(tx({ err: { InstructionError: [0, 'Custom'] } })), /failed/);
});
