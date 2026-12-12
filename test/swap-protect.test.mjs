import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { CURRENCIES, SOL, TARGETS } from '../lib/currencies.mjs';
import { ACTION_HEADERS } from '../lib/server/action-headers.mjs';
import { CheckError } from '../lib/server/check.mjs';
import {
  buildProtectSwap,
  createCheckRouteHandler,
  createProtectActionHandlers,
  createProtectRouteHandler,
  createTxStatusHandler,
  isPublicKey,
  isSignature,
  JUPITER_BASE,
  parseActionAmount,
  validateOutAmountAtomic,
} from '../lib/server/protect-swap.mjs';
import { encodeBase58 } from '../lib/ui/base58.mjs';
import { jupiterHeaders } from '../lib/server/jupiter.mjs';
import { loadSaleQuotes } from '../lib/server/sale-quotes.mjs';
import * as actionRoute from '../app/api/actions/protect/route.js';
import * as protectRoute from '../app/api/protect/route.js';
import * as txRoute from '../app/api/tx/route.js';
import * as checkRoute from '../app/api/check/route.js';
import * as discovery from '../app/actions.json/route.js';

const ORIGIN = 'https://covered.example';
const ACCOUNT = '11111111111111111111111111111111';
const VALID_SIG = encodeBase58(Uint8Array.from({ length: 64 }, (_, i) => (i * 7 + 11) & 255));
const SENTINEL = 'fake-secret-for-leak-detection-only';
const TRANSACTION = Buffer.from('fake unsigned exactout swap bytes').toString('base64');

const usdcQuote = (outAmount = '41250000') => ({
  inputMint: SOL.mint,
  outputMint: TARGETS.USDC.mint,
  inAmount: '575000000',
  outAmount,
  otherAmountThreshold: '577875000',
  swapMode: 'ExactOut',
  slippageBps: 50,
  platformFee: null,
  priceImpactPct: '0.0001004451281869651971221636',
  routePlan: [{ swapInfo: { label: 'Whirlpool' }, percent: 100 }],
});

const eurcQuote = (outAmount = '100000000') => ({
  inputMint: SOL.mint,
  outputMint: TARGETS.EURC.mint,
  inAmount: '1510118814',
  outAmount,
  otherAmountThreshold: '1517669409',
  swapMode: 'ExactOut',
  slippageBps: 50,
  platformFee: null,
  priceImpactPct: '0.0001050807694187048075011931',
  routePlan: [{ swapInfo: { label: 'Whirlpool' }, percent: 100 }],
});

const offline = () => { throw new Error('Unexpected fetch: every test must inject responses.'); };

function assertActionHeaders(response) {
  for (const [name, value] of Object.entries(ACTION_HEADERS)) {
    assert.equal(response.headers.get(name), value, name);
  }
}

test('public keys validate 32 bytes and signatures validate 64 bytes', () => {
  for (const valid of [ACCOUNT, TARGETS.USDC.mint, TARGETS.EURC.mint, SOL.mint]) {
    assert.equal(isPublicKey(valid), true);
  }
  for (const invalid of [null, 123, '', '0'.repeat(32), '1'.repeat(31), '1'.repeat(33), 'z'.repeat(44), '2'.repeat(32), ` ${ACCOUNT}`]) {
    assert.equal(isPublicKey(invalid), false);
  }
  assert.equal(isSignature(VALID_SIG), true);
  assert.equal(isSignature('1'.repeat(64)), true);
  for (const invalid of [null, '', ACCOUNT, '1'.repeat(63), '1'.repeat(65), '0'.repeat(88), 'z'.repeat(88)]) {
    assert.equal(isSignature(invalid), false);
  }
});

test('outAmountAtomic accepts 1..10,000 target units and rejects invalid shapes', () => {
  assert.equal(validateOutAmountAtomic('1', TARGETS.USDC), 1n);
  assert.equal(validateOutAmountAtomic('41250000', TARGETS.USDC), 41250000n);
  assert.equal(validateOutAmountAtomic('10000000000', TARGETS.USDC), 10000000000n);
  for (const bad of ['0', '-1', '01', '10000000001', '41.25', '1e6', '', null, 41250000, ' 100']) {
    assert.equal(validateOutAmountAtomic(bad, TARGETS.USDC), null, String(bad));
  }
  assert.deepEqual(parseActionAmount('70000'), { raw: '70000', value: 70000 });
  assert.deepEqual(parseActionAmount('100.25'), { raw: '100.25', value: 100.25 });
  for (const bad of ['', '0', '-5', '01', '1e5', 'abc', null]) {
    assert.equal(parseActionAmount(bad), null, String(bad));
  }
});

test('buildProtectSwap builds ExactOut SOL -> USDC request and returns exact shape', async () => {
  const calls = [];
  const res = await buildProtectSwap(
    { account: ACCOUNT, currency: 'ARS', outAmountAtomic: '41250000' },
    {
      fetchImpl: async (url, options) => {
        calls.push({ url, options });
        return Response.json(
          calls.length === 1
            ? usdcQuote('41250000')
            : { swapTransaction: TRANSACTION, simulationError: null, privateExtra: SENTINEL },
        );
      },
    },
  );
  assert.equal(res.ok, true);
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.data).sort(), ['outAmount', 'priceImpactPct', 'solIn', 'solMax', 'transaction']);
  assert.equal(res.data.transaction, TRANSACTION);
  assert.equal(res.data.solIn, 0.575);
  assert.equal(res.data.solMax, 0.577875);
  assert.equal(res.data.outAmount, '41.250000');
  assert.equal(res.data.priceImpactPct, 0.01);
  assert.ok(!JSON.stringify(res).includes(SENTINEL));

  assert.equal(calls.length, 2);
  const qUrl = new URL(calls[0].url);
  assert.equal(qUrl.origin + qUrl.pathname, 'https://api.jup.ag/swap/v1/quote');
  assert.deepEqual(Object.fromEntries(qUrl.searchParams), {
    inputMint: SOL.mint,
    outputMint: TARGETS.USDC.mint,
    amount: '41250000',
    swapMode: 'ExactOut',
    slippageBps: '50',
    restrictIntermediateTokens: 'true',
  });
  assert.equal(calls[1].url, 'https://api.jup.ag/swap/v1/swap');
  assert.equal(calls[1].options.method, 'POST');
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    quoteResponse: usdcQuote('41250000'),
    userPublicKey: ACCOUNT,
    dynamicComputeUnitLimit: true,
    prioritizationFeeLamports: 'auto',
  });
});

test('Jupiter calls use the main host without a key by default and add the server key only when it is set', async () => {
  assert.equal(JUPITER_BASE, 'https://api.jup.ag/swap/v1');
  const saved = process.env.JUPITER_API_KEY;
  async function run() {
    const calls = [];
    const fetchImpl = async (url, options) => {
      calls.push({ url: new URL(url), headers: options.headers || {} });
      if (calls.length === 1) return Response.json(usdcQuote('41250000'));
      if (calls.length === 2) return Response.json({ swapTransaction: TRANSACTION });
      const u = new URL(url);
      return Response.json({ inputMint: u.searchParams.get('inputMint'), outputMint: TARGETS.USDC.mint, inAmount: u.searchParams.get('amount'),
        outAmount: '5000000', swapMode: 'ExactIn', slippageBps: 50, platformFee: null, priceImpactPct: '0.001', routePlan: [{}] });
    };
    assert.equal((await buildProtectSwap({ account: ACCOUNT, currency: 'ARS', outAmountAtomic: '41250000' }, { fetchImpl })).ok, true);
    const mint = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
    const sale = await loadSaleQuotes([{ mint, symbol: 'JUP', decimals: 6, amount: 10, priceUsd: 0.5 }], { fetchImpl });
    assert.equal(sale.get(mint).status, 'quoted');
    assert.deepEqual(calls.map(c => c.url.origin + c.url.pathname),
      ['https://api.jup.ag/swap/v1/quote', 'https://api.jup.ag/swap/v1/swap', 'https://api.jup.ag/swap/v1/quote']);
    assert.equal(calls[1].headers['Content-Type'], 'application/json');
    return calls.map(c => c.headers['x-api-key']);
  }
  try {
    delete process.env.JUPITER_API_KEY;
    assert.deepEqual(await run(), [undefined, undefined, undefined]);
    process.env.JUPITER_API_KEY = '   ';
    assert.deepEqual(await run(), [undefined, undefined, undefined]);
    process.env.JUPITER_API_KEY = ' test-key ';
    assert.deepEqual(await run(), ['test-key', 'test-key', 'test-key']);
    assert.deepEqual(jupiterHeaders({ accept: 'application/json' }), { accept: 'application/json', 'x-api-key': 'test-key' });
  } finally {
    if (saved === undefined) delete process.env.JUPITER_API_KEY;
    else process.env.JUPITER_API_KEY = saved;
  }
});

test('JUPITER_API_BASE moves every Jupiter call to another host, without a trailing slash', () => {
  const script = `
    const { buildProtectSwap } = await import(${JSON.stringify(new URL('../lib/server/protect-swap.mjs', import.meta.url).href)});
    const { JUPITER_BASE } = await import(${JSON.stringify(new URL('../lib/server/jupiter.mjs', import.meta.url).href)});
    const urls = [];
    await buildProtectSwap({ account: '${ACCOUNT}', currency: 'ARS', outAmountAtomic: '41250000' },
      { fetchImpl: async url => { urls.push(url); return Response.json({}); } });
    console.log(JSON.stringify({ JUPITER_BASE, urls }));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...process.env, JUPITER_API_BASE: ' https://jupiter.example/swap/v1// ', JUPITER_API_KEY: '' }, encoding: 'utf8',
  });
  const { JUPITER_BASE: base, urls } = JSON.parse(out);
  assert.equal(base, 'https://jupiter.example/swap/v1');
  assert.equal(urls.length, 1);
  assert.match(urls[0], /^https:\/\/jupiter\.example\/swap\/v1\/quote\?/);
});

test('buildProtectSwap uses EURC as target for EUR', async () => {
  const calls = [];
  const res = await buildProtectSwap(
    { account: ACCOUNT, currency: 'EUR', outAmountAtomic: '100000000' },
    {
      fetchImpl: async (url) => {
        calls.push(url);
        return Response.json(calls.length === 1 ? eurcQuote('100000000') : { swapTransaction: TRANSACTION });
      },
    },
  );
  assert.equal(res.ok, true);
  assert.equal(res.target.symbol, 'EURC');
  const qUrl = new URL(calls[0]);
  assert.equal(qUrl.searchParams.get('outputMint'), TARGETS.EURC.mint);
  assert.equal(res.data.outAmount, '100.000000');
  assert.equal(res.data.solIn, 1.510118814);
  assert.equal(res.data.solMax, 1.517669409);
});

test('buildProtectSwap rejects every malformed or mismatched quote field before calling /swap', async () => {
  const badMutations = [
    { inputMint: TARGETS.USDC.mint },
    { outputMint: TARGETS.EURC.mint },
    { swapMode: 'ExactIn' },
    { outAmount: '41250001' },
    { slippageBps: 100 },
    { platformFee: { amount: '1' } },
    { inAmount: '0' },
    { otherAmountThreshold: '574000000' },
    { routePlan: [] },
  ];
  for (const mutation of badMutations) {
    let calls = 0;
    const res = await buildProtectSwap(
      { account: ACCOUNT, currency: 'ARS', outAmountAtomic: '41250000' },
      {
        fetchImpl: async () => {
          calls++;
          return Response.json({ ...usdcQuote('41250000'), ...mutation });
        },
      },
    );
    assert.equal(res.ok, false, JSON.stringify(mutation));
    assert.equal(res.status, 502);
    assert.equal(calls, 1);
  }
});

test('Jupiter maximum SOL input cannot exceed the stated 0.5% slippage', async () => {
  for (const otherAmountThreshold of ['577875001', '999999999999999999999999999999999999']) {
    let calls = 0;
    const result = await buildProtectSwap(
      { account: ACCOUNT, currency: 'ARS', outAmountAtomic: '41250000' },
      { fetchImpl: async () => Response.json(++calls === 1
        ? { ...usdcQuote(), otherAmountThreshold }
        : { swapTransaction: TRANSACTION }) },
    );
    assert.equal(result.ok, false);
    assert.equal(result.status, 502);
    assert.equal(calls, 1);
  }
});

test('simulationError returns 422 with plain SOL funding message and no upstream text', async () => {
  let calls = 0;
  const res = await buildProtectSwap(
    { account: ACCOUNT, currency: 'ARS', outAmountAtomic: '41250000' },
    {
      fetchImpl: async () => Response.json(++calls === 1 ? usdcQuote('41250000') : {
        swapTransaction: TRANSACTION,
        simulationError: { errorCode: 'INSUFFICIENT_FUNDS', error: SENTINEL },
      }),
    },
  );
  assert.equal(res.ok, false);
  assert.equal(res.status, 422);
  assert.match(res.message, /^This wallet needs about 0\.5779 SOL plus a little for fees\.$/);
  assert.ok(!res.message.includes(SENTINEL));
});

test('missing/malformed swap transaction and upstream HTTP/network/JSON failures return safe 502 errors', async t => {
  const logs = [];
  for (const method of ['log', 'error', 'warn']) t.mock.method(console, method, (...args) => logs.push(args));

  for (const badTx of [null, '', 'not base64!', 'abc']) {
    let calls = 0;
    const res = await buildProtectSwap(
      { account: ACCOUNT, currency: 'ARS', outAmountAtomic: '41250000' },
      { fetchImpl: async () => Response.json(++calls === 1 ? usdcQuote('41250000') : { swapTransaction: badTx }) },
    );
    assert.equal(res.status, 502);
  }

  for (const failAt of [1, 2]) {
    for (const fail of ['http', 'network', 'json']) {
      let calls = 0;
      const res = await buildProtectSwap(
        { account: ACCOUNT, currency: 'ARS', outAmountAtomic: '41250000' },
        {
          fetchImpl: async () => {
            calls++;
            if (calls !== failAt) return Response.json(usdcQuote('41250000'));
            if (fail === 'network') throw new Error(SENTINEL);
            if (fail === 'json') return new Response(SENTINEL);
            return Response.json({ error: SENTINEL }, { status: 400 });
          },
        },
      );
      assert.equal(res.status, 502);
      assert.ok(!res.message.includes(SENTINEL));
    }
  }
  t.mock.restoreAll();
  assert.deepEqual(logs, []);
});

test('POST /api/protect validates inputs and returns quote + transaction with no-store', async () => {
  const badHandler = createProtectRouteHandler({ fetchImpl: offline });
  for (const req of [
    new Request(`${ORIGIN}/api/protect`, { method: 'POST', body: '{' }),
    new Request(`${ORIGIN}/api/protect`, { method: 'POST', body: JSON.stringify({ account: 'bad', currency: 'ARS', outAmountAtomic: '1000000' }) }),
    new Request(`${ORIGIN}/api/protect`, { method: 'POST', body: JSON.stringify({ account: ACCOUNT, currency: 'USD', outAmountAtomic: '1000000' }) }),
    new Request(`${ORIGIN}/api/protect`, { method: 'POST', body: JSON.stringify({ account: ACCOUNT, currency: 'ARS', outAmountAtomic: '10000000001' }) }),
  ]) {
    const r = await badHandler.POST(req);
    assert.equal(r.status, 400);
    assert.equal(r.headers.get('cache-control'), 'no-store');
  }

  let calls = 0;
  const okHandler = createProtectRouteHandler({
    fetchImpl: async () => Response.json(++calls === 1 ? usdcQuote('41250000') : { swapTransaction: TRANSACTION }),
  });
  const okRes = await okHandler.POST(new Request(`${ORIGIN}/api/protect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account: ACCOUNT, currency: 'ARS', outAmountAtomic: '41250000' }),
  }));
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get('cache-control'), 'no-store');
  const body = await okRes.json();
  assert.equal(body.transaction, TRANSACTION);
  assert.equal(body.solIn, 0.575);
  assert.equal(body.solMax, 0.577875);
});

test('GET /api/tx validates signature, queries configured RPC, and hides upstream details', async () => {
  const offlineTx = createTxStatusHandler({ fetchImpl: offline });
  for (const url of [
    `${ORIGIN}/api/tx`,
    `${ORIGIN}/api/tx?sig=invalid`,
    `${ORIGIN}/api/tx?sig=${ACCOUNT}`,
    `${ORIGIN}/api/tx?sig=${VALID_SIG}&sig=${VALID_SIG}`,
  ]) {
    const r = await offlineTx.GET(new Request(url));
    assert.equal(r.status, 400);
  }

  const rpcCalls = [];
  const handler = createTxStatusHandler({
    getRpcUrl: () => `https://rpc.example/?api-key=${SENTINEL}`,
    fetchImpl: async (url, options) => {
      rpcCalls.push({ url, body: JSON.parse(options.body) });
      const idx = rpcCalls.length;
      if (idx === 1) return Response.json({ result: { value: [null] } });
      if (idx === 2) return Response.json({ result: { value: [{ confirmationStatus: 'confirmed', err: null }] } });
      if (idx === 3) return Response.json({ result: { value: [{ confirmationStatus: 'confirmed', err: { InstructionError: [0, 'Custom'] } }] } });
      throw new Error(SENTINEL);
    },
  });

  const pending = await handler.GET(new Request(`${ORIGIN}/api/tx?sig=${VALID_SIG}`));
  assert.equal(pending.status, 200);
  assert.deepEqual(await pending.json(), { status: 'pending', confirmed: false, failed: false });
  assert.equal(rpcCalls[0].body.method, 'getSignatureStatuses');
  assert.deepEqual(rpcCalls[0].body.params, [[VALID_SIG], { searchTransactionHistory: true }]);

  const confirmed = await handler.GET(new Request(`${ORIGIN}/api/tx?sig=${VALID_SIG}`));
  assert.deepEqual(await confirmed.json(), { status: 'confirmed', confirmed: true, failed: false });

  const failed = await handler.GET(new Request(`${ORIGIN}/api/tx?sig=${VALID_SIG}`));
  const failBody = await failed.json();
  assert.equal(failBody.failed, true);
  assert.equal(failBody.confirmed, false);
  assert.ok(failBody.message);

  const errRes = await handler.GET(new Request(`${ORIGIN}/api/tx?sig=${VALID_SIG}`));
  assert.equal(errRes.status, 502);
  const errText = await errRes.text();
  assert.ok(!errText.includes(SENTINEL));
});

test('GET /api/check passes fresh=true, maps CheckError, and masks unexpected errors', async () => {
  const fixedNow = () => Date.parse('2026-12-02T12:00:00Z');
  const received = [];
  const okHandler = createCheckRouteHandler({
    now: fixedNow,
    runCheckImpl: async input => {
      received.push(input);
      return { verdict: 'covered', spare: 2000 };
    },
  });

  const badRes = await okHandler.GET(new Request(`${ORIGIN}/api/check?c=ARS&b=450000&d=2026-12-01&w=${ACCOUNT}`));
  assert.equal(badRes.status, 400);
  assert.equal((await badRes.json()).field, 'dueDate');

  const okRes = await okHandler.GET(new Request(`${ORIGIN}/api/check?c=ARS&b=450000&d=2026-12-23&w=${ACCOUNT}&fresh=1`));
  assert.equal(okRes.status, 200);
  assert.deepEqual(received[0], { currency: 'ARS', bill: 450000, dueDate: '2026-12-23', wallet: ACCOUNT, fresh: true });

  const checkErrHandler = createCheckRouteHandler({
    now: fixedNow,
    runCheckImpl: async () => { throw new CheckError('INVALID_WALLET', 'Wallet not found on Solana.', 400); },
  });
  const ceRes = await checkErrHandler.GET(new Request(`${ORIGIN}/api/check?c=ARS&b=450000&d=2026-12-23&w=${ACCOUNT}`));
  assert.equal(ceRes.status, 400);
  assert.deepEqual(await ceRes.json(), { code: 'INVALID_WALLET', field: 'wallet', message: 'Wallet not found on Solana.' });

  const boomHandler = createCheckRouteHandler({
    now: fixedNow,
    runCheckImpl: async () => { throw new Error(SENTINEL); },
  });
  const boomRes = await boomHandler.GET(new Request(`${ORIGIN}/api/check?c=ARS&b=450000&d=2026-12-23&w=${ACCOUNT}`));
  assert.equal(boomRes.status, 502);
  const boomBody = await boomRes.json();
  assert.equal(boomBody.message, 'Prices are not loading right now. Try again in a minute.');
  assert.ok(!JSON.stringify(boomBody).includes(SENTINEL));
});

test('/api/actions/protect GET, OPTIONS and actions.json have spec CORS headers, icon, attribution and parameters', async () => {
  for (const handler of [actionRoute.OPTIONS, discovery.OPTIONS]) {
    const res = await handler();
    assertActionHeaders(res);
    assert.equal(res.status, 204);
    assert.equal(await res.text(), '');
  }
  const discRes = discovery.GET();
  assertActionHeaders(discRes);
  assert.deepEqual(await discRes.json(), { rules: [{ pathPattern: '/api/actions/**', apiPath: '/api/actions/**' }] });

  const handlers = createProtectActionHandlers({ fetchImpl: offline });
  const getRes = await handlers.GET(new Request(`${ORIGIN}/api/actions/protect`));
  assertActionHeaders(getRes);
  assert.equal(getRes.status, 200);
  const body = await getRes.json();
  assert.equal(body.type, 'action');
  assert.equal(body.title, 'Protect a bill in your currency');
  assert.equal(body.icon, `${ORIGIN}/card`);
  assert.match(body.description, /Data provided by CoinGecko/);
  assert.match(body.description, /On-chain data provided by GeckoTerminal/);

  const action = body.links.actions[0];
  assert.equal(action.type, 'transaction');
  assert.equal(action.href, `${ORIGIN}/api/actions/protect?currency={currency}&amount={amount}`);
  const [curParam, amtParam] = action.parameters;
  assert.equal(curParam.type, 'select');
  assert.equal(curParam.name, 'currency');
  assert.equal(curParam.options.length, 44);
  assert.deepEqual(curParam.options.map(option => option.value), CURRENCIES.map(c => c.code));
  assert.deepEqual(curParam.options.filter(option => option.selected).map(option => option.value), ['ARS']);
  assert.deepEqual(curParam.options.map(option => option.label), CURRENCIES.map(c => `${c.code} — ${c.name}`));
  assert.equal(amtParam.type, 'number');
  assert.equal(amtParam.name, 'amount');
});

test('/api/actions/protect POST converts ARS via getRate, EUR 1:1 to EURC, supports body.data and rejects bad inputs', async () => {
  const rateCalls = [];
  let jupCalls = 0;
  const handlers = createProtectActionHandlers({
    getRateImpl: async code => {
      rateCalls.push(code);
      return { currency: code, usdToLocal: 1736.1, source: 'local' };
    },
    fetchImpl: async url => {
      jupCalls++;
      if (url.includes(TARGETS.EURC.mint)) {
        return Response.json(eurcQuote('100000000'));
      }
      if (url.includes('/quote?')) {
        const outAmt = new URL(url).searchParams.get('amount');
        return Response.json(usdcQuote(outAmt));
      }
      return Response.json({ swapTransaction: TRANSACTION });
    },
  });

  // ARS conversion: 70000 / 1736.1 = 40.320258 USDC -> 40320258 atomic
  const arsRes = await handlers.POST(new Request(`${ORIGIN}/api/actions/protect?currency=ARS&amount=70000`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account: ACCOUNT }),
  }));
  assertActionHeaders(arsRes);
  assert.equal(arsRes.status, 200);
  const arsBody = await arsRes.json();
  assert.deepEqual(Object.keys(arsBody).sort(), ['message', 'transaction', 'type']);
  assert.equal(arsBody.type, 'transaction');
  assert.equal(arsBody.transaction, TRANSACTION);
  assert.match(arsBody.message, /about/);
  assert.match(arsBody.message, /ARS 70,000/);
  assert.match(arsBody.message, /40\.32 USDC/);
  assert.deepEqual(rateCalls, ['ARS']);

  // EUR conversion: 100 EUR -> 100 EURC directly (via body.data)
  const eurRes = await handlers.POST(new Request(`${ORIGIN}/api/actions/protect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account: ACCOUNT, data: { currency: 'EUR', amount: '100' } }),
  }));
  assertActionHeaders(eurRes);
  assert.equal(eurRes.status, 200);
  const eurBody = await eurRes.json();
  assert.match(eurBody.message, /100\.00 EURC/);
  assert.equal(jupCalls, 4);

  // Validation failures never reach Jupiter
  const strictHandlers = createProtectActionHandlers({
    fetchImpl: offline,
    getRateImpl: async () => ({ usdToLocal: 1 }),
  });
  for (const req of [
    new Request(`${ORIGIN}/api/actions/protect?currency=ARS&currency=EUR&amount=100`, { method: 'POST', body: JSON.stringify({ account: ACCOUNT }) }),
    new Request(`${ORIGIN}/api/actions/protect?currency=ARS&amount=70000`, { method: 'POST', body: '{' }),
    new Request(`${ORIGIN}/api/actions/protect?currency=ARS&amount=70000`, { method: 'POST', body: JSON.stringify({ account: 'bad' }) }),
    new Request(`${ORIGIN}/api/actions/protect?currency=XXX&amount=70000`, { method: 'POST', body: JSON.stringify({ account: ACCOUNT }) }),
    new Request(`${ORIGIN}/api/actions/protect?currency=ARS&amount=0`, { method: 'POST', body: JSON.stringify({ account: ACCOUNT }) }),
    new Request(`${ORIGIN}/api/actions/protect?currency=EUR&amount=10001`, { method: 'POST', body: JSON.stringify({ account: ACCOUNT }) }),
  ]) {
    const r = await strictHandlers.POST(req);
    assertActionHeaders(r);
    assert.equal(r.status, 400);
  }

  // getRate failure returns 502 without leaking sentinel
  const downRateHandlers = createProtectActionHandlers({
    fetchImpl: offline,
    getRateImpl: async () => { throw new Error(SENTINEL); },
  });
  const downRes = await downRateHandlers.POST(new Request(`${ORIGIN}/api/actions/protect?currency=ARS&amount=70000`, {
    method: 'POST',
    body: JSON.stringify({ account: ACCOUNT }),
  }));
  assertActionHeaders(downRes);
  assert.equal(downRes.status, 502);
  const downText = await downRes.text();
  assert.ok(!downText.includes(SENTINEL));
});

test('Next route modules export live handlers wired to global fetch', async t => {
  const original = process.env.COINGECKO_API_KEY;
  t.after(() => { if (original === undefined) delete process.env.COINGECKO_API_KEY; else process.env.COINGECKO_API_KEY = original; });
  process.env.COINGECKO_API_KEY = 'test-key-for-route-wiring';
  t.mock.method(globalThis, 'fetch', async (url) => {
    const u = String(url);
    // The Blink converts the bill currency with the real rate engine: reference rate only (no local tickers).
    if (u.includes('pro-api.coingecko.com') && u.includes('/simple/price')) return Response.json({ 'usd-coin': { usd: 1, ars: 1600 }, tether: { usd: 1 } });
    if (u.includes('pro-api.coingecko.com') && u.includes('/tickers')) return Response.json({ tickers: [] });
    if (u.includes('/quote?')) {
      const outAmt = new URL(u).searchParams.get('amount');
      return Response.json(usdcQuote(outAmt));
    }
    if (u.includes('/swap')) {
      return Response.json({ swapTransaction: TRANSACTION });
    }
    return Response.json({ result: { value: [{ confirmationStatus: 'confirmed', err: null }] } });
  });

  const pRes = await protectRoute.POST(new Request(`${ORIGIN}/api/protect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account: ACCOUNT, currency: 'ARS', outAmountAtomic: '41250000' }),
  }));
  assert.equal(pRes.status, 200);
  assert.equal((await pRes.json()).transaction, TRANSACTION);

  const aRes = await actionRoute.POST(new Request(`${ORIGIN}/api/actions/protect?currency=ARS&amount=70000`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account: ACCOUNT }),
  }));
  assertActionHeaders(aRes);
  assert.equal(aRes.status, 200);
  assert.equal((await aRes.json()).transaction, TRANSACTION);

  const txRes = await txRoute.GET(new Request(`${ORIGIN}/api/tx?sig=${VALID_SIG}`));
  assert.equal(txRes.status, 200);
  assert.equal((await txRes.json()).confirmed, true);

  assert.equal(typeof checkRoute.GET, 'function');
});

test('generic ExactOut swaps validate the source and reject a moved input ceiling before building a transaction', async () => {
  const mint='JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
  const quote={...usdcQuote(),inputMint:mint,inAmount:'90000000',otherAmountThreshold:'90450000'};
  for(const [inputLimit,status,callsExpected] of [['90450000',200,2],['90449999',409,1]]) {
    const calls=[];
    const res=await buildProtectSwap({account:ACCOUNT,currency:'ARS',outAmountAtomic:'41250000',inputMint:mint,inputLimit},{fetchImpl:async(url)=>{
      calls.push(url);return Response.json(calls.length===1?quote:{swapTransaction:TRANSACTION});
    }});
    assert.equal(res.status,status);assert.equal(calls.length,callsExpected);
    assert.equal(new URL(calls[0]).searchParams.get('inputMint'),mint);
    if(res.ok) {assert.equal(res.data.inputAmountAtomic,'90000000'); assert.equal(res.data.inputMaxAtomic,'90450000'); assert.equal(res.data.inputMint,mint);}
    else assert.equal(res.message,'The price moved; check again.');
  }
  for(const bad of [{inputMint:'bad'},{inputMint:TARGETS.USDC.mint},{inputLimit:'0'},{inputLimit:100},{inputLimit:'-1'},{inputLimit:'1.2'}]) {
    const res=await buildProtectSwap({account:ACCOUNT,currency:'ARS',outAmountAtomic:'41250000',...bad},{fetchImpl:offline});
    assert.equal(res.status,400);
  }
  const handler=createProtectRouteHandler({fetchImpl:async url=>url.includes('/quote?')?Response.json(quote):Response.json({swapTransaction:TRANSACTION})});
  const response=await handler.POST(new Request(`${ORIGIN}/api/protect`,{method:'POST',body:JSON.stringify({account:ACCOUNT,currency:'ARS',outAmountAtomic:'41250000',inputMint:mint,inputLimit:'90449999'})}));
  assert.equal(response.status,409);
});

// End-to-end deadlines: the browser waits for the work the server is allowed to do.
const { CHECK_REQUEST_TIMEOUT_MS, PROTECT_REQUEST_TIMEOUT_MS, TX_REQUEST_TIMEOUT_MS, fetchFreshCheck, fetchProtectQuote } = await import('../lib/client/protect.mjs');
const { BALANCE_TIMEOUT_MS, RETRY_TIMEOUT_MS } = await import('../lib/server/coingecko.mjs');
const { JUPITER_CALL_TIMEOUT_MS, PROTECT_SERVER_BUDGET_MS } = await import('../lib/server/protect-swap.mjs');

// An upstream that answers after `ms`, or rejects as fetch does when its signal aborts first.
const answerAfter = (ms, value, signal) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => resolve(typeof value === 'function' ? value() : Response.json(value)), ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
});
// The browser helpers talk to the real route handler; aborting their signal cancels the request.
const browserTo = handler => (path, init = {}) => new Promise((resolve, reject) => {
  init.signal?.addEventListener('abort', () => reject(init.signal.reason), { once: true });
  handler(new Request(`${ORIGIN}${path}`, init)).then(resolve, reject);
});

test('every browser deadline outlasts the server work it waits for', () => {
  // Protect: two sequential Jupiter calls fit the server budget, and the browser waits longer than the budget.
  assert.ok(JUPITER_CALL_TIMEOUT_MS <= PROTECT_SERVER_BUDGET_MS && PROTECT_SERVER_BUDGET_MS >= 2 * 5_250);
  assert.ok(PROTECT_REQUEST_TIMEOUT_MS >= PROTECT_SERVER_BUDGET_MS + 5_000);
  // A fresh balance check: CoinGecko's first balance read and its one retry end before the browser gives up.
  assert.ok(CHECK_REQUEST_TIMEOUT_MS > BALANCE_TIMEOUT_MS + RETRY_TIMEOUT_MS + 1_000);
  // /api/tx asks Solana for up to 10 s.
  assert.ok(TX_REQUEST_TIMEOUT_MS > 10_000);
});

test('a 5.25 s quote plus a 5.25 s swap build, and a 10.5 s fresh balance check, both reach the browser', { timeout: 30_000 }, async () => {
  let calls = 0;
  const protect = createProtectRouteHandler({
    fetchImpl: (_url, init) => answerAfter(5_250, ++calls === 1 ? usdcQuote('41250000') : { swapTransaction: TRANSACTION }, init.signal),
  });
  const check = createCheckRouteHandler({
    now: () => Date.parse('2026-12-02T12:00:00Z'),
    runCheckImpl: input => answerAfter(10_500, () => ({ verdict: 'covered', fresh: input.fresh, holdings: [] })),
  });
  const started = Date.now();
  const [quoted, fresh] = await Promise.all([
    fetchProtectQuote({ account: ACCOUNT, currency: 'ARS', outAmountAtomic: '41250000' }, { fetchImpl: browserTo(protect.POST) }),
    fetchFreshCheck({ currency: 'ARS', bill: 450000, dueDate: '2026-12-23', wallet: ACCOUNT }, { fetchImpl: browserTo(check.GET) }),
  ]);
  assert.ok(Date.now() - started >= 10_500);
  assert.equal(calls, 2);
  assert.equal(quoted.quote.transaction, TRANSACTION);
  assert.equal(quoted.quote.solMax, 0.577875);
  assert.deepEqual(fresh, { verdict: 'covered', fresh: true, holdings: [] });
});

test('the quote and the swap build share one 16 s budget, and a spent budget stops before building', async () => {
  const saved = AbortSignal.timeout;
  const durations = [];
  AbortSignal.timeout = ms => { durations.push(ms); return new AbortController().signal; };
  try {
    let clock = 0;
    let calls = 0;
    const build = fetchImpl => buildProtectSwap({ account: ACCOUNT, currency: 'ARS', outAmountAtomic: '41250000' }, { fetchImpl, now: () => clock });
    // A 12 s quote leaves the swap build 4 s.
    const ok = await build(async () => {
      clock += ++calls === 1 ? 12_000 : 1_000;
      return Response.json(calls === 1 ? usdcQuote('41250000') : { swapTransaction: TRANSACTION });
    });
    assert.equal(ok.ok, true);
    assert.deepEqual(durations, [10_000, 4_000]);
    // A quote that uses the whole budget gets an answer at once instead of a swap build nobody will wait for.
    durations.length = 0; clock = 0; calls = 0;
    const spent = await build(async () => { calls++; clock += 16_000; return Response.json(usdcQuote('41250000')); });
    assert.deepEqual([spent.ok, spent.status, calls], [false, 504, 1]);
    assert.doesNotMatch(spent.message, /https?:|jup\.ag/);
  } finally {
    AbortSignal.timeout = saved;
  }
});

// One deadline for a whole check: the actual browser helper, the GET route and the check engine, with CoinGecko balances
// paginated. Time runs 20x faster: every AbortSignal.timeout and upstream delay is divided by SCALE and the engine's
// clock is multiplied by it, so 24 s of server budget take 1.2 s.
const { runCheck } = await import('../lib/server/check.mjs');
const { CHECK_SERVER_BUDGET_MS } = await import('../lib/server/protect-swap.mjs');
const SCALE = 20;
const DAY_MS = 86_400_000;

function pagedWallet(pageMs) {
  let started = performance.now();
  const base = Date.parse('2026-12-02T12:00:00Z');
  const clock = () => base + (performance.now() - started) * SCALE;
  const sol = { network: 'solana', address: SOL.nativeAddress, token_type: 'native', symbol: 'SOL', name: 'Solana', decimals: 9,
    coingecko_coin_id: 'solana', balance: '10', price_usd: '100', value_usd: '1000', total_reserve_in_usd: '1000000000' };
  const usdc = { network: 'solana', address: TARGETS.USDC.mint, token_type: 'spl', symbol: 'USDC', name: 'USDC', decimals: 6,
    coingecko_coin_id: 'usd-coin', balance: '100', price_usd: '1', value_usd: '100', total_reserve_in_usd: '1000000000' };
  const dust = i => ({ network: 'solana', address: `Dust${String(i).padStart(40, '1')}`, token_type: 'spl', symbol: 'DUST', name: 'Dust',
    decimals: 6, balance: '1', price_usd: '0', value_usd: '0' });
  // Page one is full and holds under 99% of the value, so the engine must read page two, where the USDC is.
  const pages = [[sol, ...Array.from({ length: 99 }, (_, i) => dust(i))], [usdc]].map(balances => ({ data: { attributes: {
    total_value_usd: '1100', total_holdings: 101, balances } } }));
  const year = value => ({ prices: Array.from({ length: 365 }, (_, i) => [Math.floor(base / DAY_MS) * DAY_MS - i * DAY_MS, value]) });
  const balanceCalls = [];
  const fetchImpl = async (raw, init) => {
    const url = new URL(raw);
    const path = url.pathname.replace('/api/v3', '');
    if (path.includes('/balances')) {
      const page = Number(url.searchParams.get('page'));
      balanceCalls.push({ page, at: clock(), signal: init.signal });
      return answerAfter(pageMs / SCALE, () => Response.json(pages[page - 1]), init.signal);
    }
    if (path === '/simple/price') return Response.json({ 'usd-coin': { usd: 1, ars: 100 }, tether: { usd: 1, ars: 100 } });
    if (path.endsWith('/tickers')) return Response.json({ tickers: [] });
    if (path.endsWith('/market_chart')) return Response.json(year(path.includes('/solana/') ? 100 : url.searchParams.get('vs_currency') === 'ars' ? 100 : 1));
    if (path.includes('/ohlcv/')) return Response.json({ data: { attributes: { ohlcv_list: [] } } });
    if (path.endsWith('/pools')) return Response.json({ data: [] });
    throw new Error(`Unmapped request ${path}`);
  };
  const served = [];
  let finished;
  const serverDone = new Promise(resolve => { finished = resolve; });
  // The route's own budget reaches the engine through the options it passes; the test adds only the fake upstream.
  const route = budgetMs => createCheckRouteHandler({ now: clock, budgetMs, runCheckImpl: async (input, options) => {
    try {
      const answer = await runCheck(input, { fetchImpl, getApiKey: () => 'test-key', now: clock, cache: new Map(), retryWait: async () => {}, ...options });
      served.push({ ok: true, at: clock() });
      return answer;
    } catch (error) {
      served.push({ ok: false, at: clock() });
      throw error;
    } finally {
      finished();
    }
  } });
  async function browserCheck(budgetMs) {
    started = performance.now();
    const outcome = await fetchFreshCheck({ currency: 'ARS', bill: 50_000, dueDate: '2026-12-23', wallet: ACCOUNT }, { fetchImpl: browserTo(route(budgetMs).GET) })
      .then(answer => ({ answer }), error => ({ error }));
    return { ...outcome, at: clock() - base };
  }
  return { browserCheck, served, serverDone, balanceCalls, base };
}

async function scaledTime(run) {
  const realTimeout = AbortSignal.timeout;
  AbortSignal.timeout = ms => realTimeout.call(AbortSignal, Math.max(1, Math.ceil(ms / SCALE)));
  try {
    return await run();
  } finally {
    AbortSignal.timeout = realTimeout;
  }
}

test('a fresh check budget is shorter than the browser wait by at least the replay time', () => {
  assert.equal(CHECK_SERVER_BUDGET_MS, 24_000);
  assert.equal(CHECK_REQUEST_TIMEOUT_MS, 32_000);
  assert.ok(CHECK_REQUEST_TIMEOUT_MS - CHECK_SERVER_BUDGET_MS >= 8_000);
});

test('scaled clock: without one deadline, two 16.5 s balance pages make the browser give up on a check the server then finishes', { timeout: 20_000 }, () => scaledTime(async () => {
  // Control: the race the shared deadline removes (budgetMs 0 turns the deadline off).
  const wallet = pagedWallet(16_500);
  const { error, at } = await wallet.browserCheck(0);
  assert.equal(error?.name, 'TimeoutError');
  await wallet.serverDone;
  assert.equal(wallet.served[0].ok, true);
  assert.ok(wallet.served[0].at - wallet.base > at, 'the server finished after the browser stopped waiting');
}));

test('scaled clock: with the shared 24 s deadline, the same reads end in a clean 503 inside the browser wait, and no call starts after it', { timeout: 20_000 }, () => scaledTime(async () => {
  const wallet = pagedWallet(16_500);
  const { error, at } = await wallet.browserCheck(CHECK_SERVER_BUDGET_MS);
  assert.notEqual(error?.name, 'TimeoutError');
  assert.equal(error?.message, 'Price data is unavailable. Please try again.');
  assert.ok(at >= CHECK_SERVER_BUDGET_MS && at < CHECK_REQUEST_TIMEOUT_MS, `answered at ${at} ms`);
  await wallet.serverDone;
  assert.equal(wallet.served.length, 1);
  assert.equal(wallet.served[0].ok, false);
  assert.ok(wallet.served[0].at - wallet.base <= at);
  // Page two was cut off at the deadline, and nothing (no retry, no later page) started after it.
  assert.deepEqual([...new Set(wallet.balanceCalls.map(c => c.page))], [1, 2]);
  assert.equal(wallet.balanceCalls.find(c => c.page === 2).signal.aborted, true);
  for (const call of wallet.balanceCalls) assert.ok(call.at - wallet.base < CHECK_SERVER_BUDGET_MS, `call at ${call.at - wallet.base} ms`);
}));

test('scaled clock: two 11 s balance pages fit the shared deadline and the browser gets the answer with page two in it', { timeout: 20_000 }, () => scaledTime(async () => {
  const wallet = pagedWallet(11_000);
  const { answer, error, at } = await wallet.browserCheck(CHECK_SERVER_BUDGET_MS);
  assert.equal(error, undefined);
  assert.equal(answer.inputs.currency, 'ARS');
  assert.equal(answer.holdings.find(h => h.mint === TARGETS.USDC.mint)?.amount, 100);
  assert.equal(answer.holdings.find(h => h.mint === SOL.mint)?.amount, 10);
  assert.ok(at >= 22_000 && at < CHECK_REQUEST_TIMEOUT_MS, `answered at ${at} ms`);
  assert.deepEqual(wallet.balanceCalls.map(c => c.page), [1, 2]);
  assert.equal(wallet.served[0].ok, true);
}));

test('sale quotes, mint rules and locked-account reads get only what is left of the check deadline', async () => {
  const holdings = [{ mint: SOL.mint, symbol: 'SOL', amount: 1, amountString: '1', decimals: 9, priceUsd: 100 }];
  let calls = 0;
  const fetchImpl = async () => { calls++; return Response.json({}); };
  // A spent deadline: no Jupiter call, the quote counts as unanswered.
  const spent = await loadSaleQuotes(holdings, { fetchImpl, deadline: 1_000, now: () => 1_000 });
  assert.equal(calls, 0);
  assert.deepEqual(spent.get(SOL.mint), { status: 'unanswered' });
  // 300 ms left: the quote waits at most 300 ms, not its usual 4 s.
  const saved = globalThis.setTimeout;
  const waits = [];
  globalThis.setTimeout = (fn, ms, ...rest) => { waits.push(ms); return saved(fn, ms, ...rest); };
  try {
    await loadSaleQuotes(holdings, { fetchImpl, deadline: 1_300, now: () => 1_000 });
  } finally {
    globalThis.setTimeout = saved;
  }
  assert.deepEqual(waits, [300]);
  // The engine hands Solana's two reads the rest of the budget too.
  const asked = [];
  const deps = {
    fetchImpl: async () => { throw new Error('offline'); }, getApiKey: () => 'k', cache: new Map(), retryWait: async () => {},
    now: () => 5_000, deadline: 5_700,
    loadLockedMints: async (_wallet, options) => { asked.push(['locks', options.timeoutMs]); return { checked: true, locked: new Map() }; },
    loadMintRules: async (_mints, options) => { asked.push(['rules', options.timeoutMs]); return { checked: true, rules: new Map() }; },
  };
  await assert.rejects(runCheck({ currency: 'ARS', bill: 1, dueDate: '1970-01-22', wallet: ACCOUNT }, deps));
  assert.deepEqual(asked.filter(([name]) => name === 'locks').map(([, ms]) => ms), [700, 700]);
});
