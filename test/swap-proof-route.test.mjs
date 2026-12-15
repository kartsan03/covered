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

const PUBLIC_RPC = 'https://api.mainnet-beta.solana.com';
const PRIMARY_RPC = 'https://rpc.example/private?api-key=SECRET';

function setRpcUrl(t, url) {
  const previous = process.env.SOLANA_RPC_URL;
  if (url === undefined) delete process.env.SOLANA_RPC_URL;
  else process.env.SOLANA_RPC_URL = url;
  t.after(() => {
    if (previous === undefined) delete process.env.SOLANA_RPC_URL;
    else process.env.SOLANA_RPC_URL = previous;
  });
}

test('swap proof uses only a healthy configured RPC with a 6 s timeout', async t => {
  setRpcUrl(t, `  ${PRIMARY_RPC}  `);
  const timeout = t.mock.method(AbortSignal, 'timeout', () => new AbortController().signal);
  const fetchImpl = t.mock.fn(async () => Response.json({ result: tx() }));
  assert.equal((await verifySwapProof({ fetchImpl })).slot, 478283730);
  assert.deepEqual(fetchImpl.mock.calls.map(call => call.arguments[0]), [PRIMARY_RPC]);
  assert.deepEqual(timeout.mock.calls.map(call => call.arguments[0]), [6000]);
});

test('swap proof falls back on transport, HTTP, JSON, RPC and null transaction failures', async t => {
  setRpcUrl(t, PRIMARY_RPC);
  const timeout = t.mock.method(AbortSignal, 'timeout', () => new AbortController().signal);
  for (const fail of [
    () => { throw new DOMException('timeout', 'TimeoutError'); },
    () => new Response(null, { status: 429 }),
    () => new Response('invalid JSON'),
    () => Response.json({ error: { message: PRIMARY_RPC } }),
    () => Response.json({ result: null }),
  ]) {
    const fetchImpl = t.mock.fn(async url => url === PRIMARY_RPC ? fail() : Response.json({ result: tx() }));
    assert.equal((await verifySwapProof({ fetchImpl })).slot, 478283730);
    assert.deepEqual(fetchImpl.mock.calls.map(call => call.arguments[0]), [PRIMARY_RPC, PUBLIC_RPC]);
    assert.equal(fetchImpl.mock.calls[0].arguments[1].body, fetchImpl.mock.calls[1].arguments[1].body);
  }
  assert.deepEqual(timeout.mock.calls.map(call => call.arguments[0]), [6000, 20_000, 6000, 20_000, 6000, 20_000, 6000, 20_000, 6000, 20_000]);
});

test('swap proof keeps its public timeout for unset, non-HTTPS and duplicate RPC URLs', async t => {
  setRpcUrl(t, undefined);
  const timeout = t.mock.method(AbortSignal, 'timeout', () => new AbortController().signal);
  for (const url of [undefined, 'http://rpc.example', 'https://invalid host', `${PUBLIC_RPC}/`]) {
    if (url !== undefined) process.env.SOLANA_RPC_URL = url;
    const fetchImpl = t.mock.fn(async () => Response.json({ result: tx() }));
    await verifySwapProof({ fetchImpl });
    assert.deepEqual(fetchImpl.mock.calls.map(call => call.arguments[0]), [PUBLIC_RPC]);
  }
  assert.deepEqual(timeout.mock.calls.map(call => call.arguments[0]), [20_000, 20_000, 20_000, 20_000]);
});

test('swap proof returns the existing 502 without RPC endpoint details', async t => {
  setRpcUrl(t, PRIMARY_RPC);
  const fetchImpl = t.mock.fn(async url => {
    if (url === PRIMARY_RPC) throw new Error(PRIMARY_RPC);
    return Response.json({ error: { message: `SECRET at ${url}` } });
  });
  const response = await createSwapProofHandler({ verify: () => verifySwapProof({ fetchImpl }) }).GET();
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /SECRET|rpc\.example|mainnet-beta/);
  assert.deepEqual(fetchImpl.mock.calls.map(call => call.arguments[0]), [PRIMARY_RPC, PUBLIC_RPC]);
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
