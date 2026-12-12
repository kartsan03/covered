import test from 'node:test';
import assert from 'node:assert/strict';
import { createSwapProofHandler, getSwapProof, sameBalances, STALE_QUOTE, verifySwapProof } from '../lib/server/swap-proof.mjs';
import { getSamples } from '../lib/server/check.mjs';

const proof = getSwapProof();
const WALLET = 'Wa11et1111111111111111111111111111111111111';
const EURC = 'HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr';
const SOL = 'So11111111111111111111111111111111111111112';
const JUP = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const tx = ({ solAfter = 74_529_664, eurcAfter = '9.95' } = {}) => ({
  slot: 478283730, blockTime: 1765045909,
  transaction: { signatures: [proof.signature], message: { accountKeys: [{ pubkey: WALLET }, { pubkey: 'NewAta111' }, { pubkey: JUP }], instructions: [{ programId: JUP }] } },
  meta: { err: null, fee: 8839, preBalances: [250_000_000, 0, 1], postBalances: [solAfter, 1_488_440, 1], preTokenBalances: [],
    postTokenBalances: [{ owner: WALLET, mint: EURC, uiTokenAmount: { uiAmountString: eurcAfter } }], innerInstructions: [] },
});

test('published proof: the chain-built answers are short in 66 of 344 stretches before the swap and none after', () => {
  assert.match(proof.signature, /^3PPYKW3Z/);
  assert.equal(proof.currency, 'EUR'); assert.equal(proof.bill, 12); assert.equal(proof.dueDate, '2026-12-27'); assert.equal(proof.window, 21);
  assert.equal(proof.before.windowsChecked, 344); assert.equal(proof.before.shortStretches, 66); assert.equal(proof.after.shortStretches, 0);
  assert.equal(proof.before.shortMap.split('1').length - 1, 66); assert.equal(proof.after.shortMap, '0'.repeat(344));
  assert.equal(proof.before.verdict, 'short'); assert.equal(proof.after.verdict, 'covered');
  assert.deepEqual(proof.before.holdings.map(h => [h.symbol, h.amount]), [['SOL', 0.25]]);
  assert.equal(STALE_QUOTE.heldMs, 35_500);
});

test('the proof chart is the same wallet\'s year: 344 windows each side, short exactly where the published maps say', () => {
  const { wave, bill, before, after } = proof;
  assert.equal(wave.values.length, 344); assert.equal(wave.after.length, 344);
  const map = values => values.map(v => (v < bill ? '1' : '0')).join('');
  assert.equal(map(wave.values), before.shortMap); assert.equal(map(wave.after), after.shortMap);
  assert.ok(Math.abs(Math.min(...wave.values) - before.worstStretch) <= 1e-4);
  assert.ok(Math.abs(Math.min(...wave.after) - after.worstStretch) <= 1e-4);
});

test('re-reading the proof: one getTransaction for the published signature with no Origin header, and both balance sets compared', async () => {
  let sent;
  const fetchImpl = async (url, init) => { sent = { url, init }; return { ok: true, json: async () => ({ result: tx() }) }; };
  const v = await verifySwapProof({ rpcUrl: 'https://rpc.example', fetchImpl });
  assert.equal(sent.url, 'https://rpc.example');
  const body = JSON.parse(sent.init.body);
  assert.equal(body.method, 'getTransaction'); assert.equal(body.params[0], proof.signature); assert.equal(body.params[1].commitment, 'finalized');
  assert.deepEqual(Object.keys(sent.init.headers), ['content-type']);
  assert.deepEqual(v.matches, { before: true, after: true });
  assert.equal(v.solBefore, 0.25); assert.equal(v.solAfter, 0.074529664);
  assert.deepEqual(v.tokens, [{ mint: EURC, symbol: 'EURC', before: 0, after: 9.95 }]);
  const off = await verifySwapProof({ rpcUrl: 'https://rpc.example', fetchImpl: async () => ({ ok: true, json: async () => ({ result: tx({ eurcAfter: '9.94' }) }) }) });
  assert.deepEqual(off.matches, { before: true, after: false });
  assert.equal(sameBalances([{ mint: SOL, amount: 0.25 }], 0.25, new Map([[EURC, 1]])), false, 'a token the answer never saw breaks the match');
});

test('swap-proof route: takes no input, reads Solana at most once per five minutes, and answers a plain 502 when Solana does not', async () => {
  let reads = 0, now = 0;
  const handler = createSwapProofHandler({ verify: async () => ({ read: ++reads }), now: () => now });
  assert.equal(handler.GET.length, 0);
  const first = await handler.GET();
  assert.equal(first.status, 200); assert.equal(first.headers.get('cache-control'), 'no-store');
  now = 299_999; await handler.GET(); assert.equal(reads, 1);
  now = 300_000; assert.deepEqual(await (await handler.GET()).json(), { read: 2 });
  const failing = createSwapProofHandler({ verify: async () => { throw new Error('Solana answered 403'); } });
  const res = await failing.GET();
  assert.equal(res.status, 502);
  assert.match((await res.json()).message, /^Solana did not answer just now\. The record above is unchanged/);
});

test('examples carry the after-swap stretch map of their rerun: ARS 1 to 0, TRY 39 to 0, PHP 117 to 9 (still short)', () => {
  const counts = Object.fromEntries(getSamples().map(a => [a.inputs.sampleId, [a.funnel.shortStretches, a.protect.after.shortStretches, a.protect.after.shortMap.length === a.funnel.windowsChecked]]));
  assert.deepEqual(counts, { ars: [1, 0, true], try: [39, 0, true], php: [117, 9, true] });
});
