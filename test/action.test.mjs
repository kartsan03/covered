import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuySolHandlers, isPublicKey, parseAmount, AMOUNT_PATTERN, USDC_MINT, SOL_MINT } from '../lib/server/buy-sol.mjs';
import { ACTION_HEADERS } from '../lib/server/action-headers.mjs';
import * as route from '../app/api/actions/buy-sol/route.js';
import * as discovery from '../app/actions.json/route.js';

const ORIGIN = 'https://honest.example';
const ACCOUNT = '11111111111111111111111111111111';
const SENTINEL = 'fake-secret-for-leak-detection-only';
const TRANSACTION = Buffer.from('fake unsigned transaction bytes').toString('base64');
const quote = (amount = '10000000') => ({
  inputMint: USDC_MINT, outputMint: SOL_MINT, inAmount: amount, outAmount: '137250000',
  otherAmountThreshold: '136563750', swapMode: 'ExactIn', slippageBps: 50,
  platformFee: null, routePlan: [{ percent: 100 }],
});
const getRequest = () => new Request(`${ORIGIN}/api/actions/buy-sol`);
const postRequest = (amount = '10', body = { account: ACCOUNT }) => new Request(`${ORIGIN}/api/actions/buy-sol?amount=${encodeURIComponent(amount)}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
function headers(response) {
  for (const [name, value] of Object.entries(ACTION_HEADERS)) assert.equal(response.headers.get(name), value, name);
}
const offline = () => { throw new Error('Unexpected fetch: every test must inject responses.'); };

test('GET has spec headers, absolute icon, preset actions and bounded custom amount; no key means no price request', async () => {
  const handlers = createBuySolHandlers({ fetchImpl: offline, getApiKey: () => undefined });
  const response = await handlers.GET(getRequest()); headers(response);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.type, 'action');
  assert.equal(body.icon, `${ORIGIN}/card?w=10&m=12`);
  assert.match(body.description, /Data provided by CoinGecko/);
  assert.doesNotMatch(body.description, /SOL now/);
  const [ten, twentyFive, custom] = body.links.actions;
  assert.equal(ten.href, `${ORIGIN}/api/actions/buy-sol?amount=10`);
  assert.equal(twentyFive.href, `${ORIGIN}/api/actions/buy-sol?amount=25`);
  assert.equal(custom.href, `${ORIGIN}/api/actions/buy-sol?amount={amount}`);
  assert.equal(custom.type, 'transaction');
  assert.deepEqual(custom.parameters[0], {
    name: 'amount', label: 'USDC amount (1–500)', type: 'number', required: true,
    pattern: AMOUNT_PATTERN, patternDescription: 'Enter 1–500 USDC, with up to 6 decimal places.', min: 1, max: 500,
  });
});

test('price key is read per request, price cached five minutes, and cached price omitted after key removal', async () => {
  let time = 0, calls = 0, key;
  const handlers = createBuySolHandlers({
    getApiKey: () => key, now: () => time,
    fetchImpl: async (url, options) => {
      calls++;
      assert.equal(url, 'https://pro-api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd');
      assert.equal(new Headers(options.headers).get('x-cg-pro-api-key'), SENTINEL);
      assert.equal(options.cache, 'no-store');
      return Response.json({ solana: { usd: 123.45 } });
    },
  });
  await handlers.GET(getRequest()); assert.equal(calls, 0);
  key = SENTINEL;
  const first = await handlers.GET(getRequest());
  const text = await first.text();
  assert.match(text, /SOL now: \$123.45/); assert.ok(!text.includes(SENTINEL));
  assert.ok(!JSON.stringify([...first.headers]).includes(SENTINEL));
  time = 299999; await handlers.GET(getRequest()); assert.equal(calls, 1);
  time = 300000; await handlers.GET(getRequest()); assert.equal(calls, 2);
  key = undefined;
  assert.doesNotMatch(await (await handlers.GET(getRequest())).text(), /SOL now/);
  assert.equal(calls, 2);
});

test('price upstream failures omit price; upstream bodies and exceptions are never reflected or logged', async t => {
  const logs = [];
  for (const method of ['log', 'error', 'warn']) t.mock.method(console, method, (...args) => logs.push(args));
  for (const fetchImpl of [
    async () => { throw new Error(SENTINEL); },
    async () => Response.json({ error: SENTINEL }, { status: 401 }),
    async () => Response.json({ solana: { usd: SENTINEL } }),
    async () => new Response(SENTINEL),
  ]) {
    const h = createBuySolHandlers({ fetchImpl, getApiKey: () => SENTINEL });
    const r = await h.GET(getRequest()); headers(r);
    const text = await r.text();
    assert.equal(r.status, 200); assert.ok(!text.includes(SENTINEL)); assert.doesNotMatch(text, /SOL now/);
  }
  t.mock.restoreAll();
  assert.deepEqual(logs, []);
});

test('OPTIONS and actions.json discovery are cross-origin and advertise v2.3 mainnet', async () => {
  for (const handler of [route.OPTIONS, discovery.OPTIONS]) {
    const response = await handler(); headers(response);
    assert.equal(response.status, 204); assert.equal(await response.text(), '');
  }
  const response = discovery.GET(); headers(response);
  assert.deepEqual(await response.json(), { rules: [{ pathPattern: '/api/actions/**', apiPath: '/api/actions/**' }] });
});

test('public keys validate base58 and exactly 32 decoded bytes', () => {
  for (const valid of [ACCOUNT, USDC_MINT, SOL_MINT]) assert.equal(isPublicKey(valid), true);
  for (const invalid of [null, 123, '', '0'.repeat(32), '1'.repeat(31), '1'.repeat(33), 'z'.repeat(44), '2'.repeat(32), 'a'.repeat(45), ` ${ACCOUNT}`]) {
    assert.equal(isPublicKey(invalid), false);
  }
});

test('amount parser accepts 1–500 USDC with exact micro-USDC and rejects coercion', () => {
  assert.deepEqual(parseAmount('1'), { usd: 1, micro: '1000000' });
  assert.deepEqual(parseAmount('1.000001'), { usd: 1.000001, micro: '1000001' });
  assert.deepEqual(parseAmount('25.123456'), { usd: 25.123456, micro: '25123456' });
  assert.deepEqual(parseAmount('500.000000'), { usd: 500, micro: '500000000' });
  for (const raw of ['', '0', '-1', '0.999999', '500.000001', '501', '1000', '1e2', 'NaN', 'Infinity', ' 10', '01', '1.0000001', '1.', null, 10]) {
    assert.equal(parseAmount(raw), null, String(raw));
  }
});

test('POST builds exact USDC-to-SOL Jupiter requests and returns only the Action transaction', async () => {
  const calls = [];
  const handlers = createBuySolHandlers({ getApiKey: () => SENTINEL, fetchImpl: async (url, options) => {
    calls.push({ url, options });
    return Response.json(calls.length === 1 ? quote('25123456') : { swapTransaction: TRANSACTION, simulationError: null, privateExtra: SENTINEL });
  } });
  const response = await handlers.POST(postRequest('25.123456')); headers(response);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(Object.keys(body).sort(), ['message', 'transaction', 'type']);
  assert.equal(body.type, 'transaction'); assert.equal(body.transaction, TRANSACTION);
  assert.match(body.message, /25.123456 USDC/);
  assert.ok(!JSON.stringify(body).includes(SENTINEL));
  assert.equal(calls.length, 2);
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, 'https://lite-api.jup.ag/swap/v1/quote');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    inputMint: USDC_MINT, outputMint: SOL_MINT, amount: '25123456', swapMode: 'ExactIn', slippageBps: '50', restrictIntermediateTokens: 'true',
  });
  assert.equal(calls[1].url, 'https://lite-api.jup.ag/swap/v1/swap');
  assert.equal(calls[1].options.method, 'POST');
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    quoteResponse: quote('25123456'), userPublicKey: ACCOUNT, dynamicComputeUnitLimit: true, prioritizationFeeLamports: 'auto',
  });
  assert.ok(!JSON.stringify(calls).includes(SENTINEL));
});

test('invalid wallet, JSON, amount, and duplicate amounts never reach Jupiter', async () => {
  const h = createBuySolHandlers({ fetchImpl: offline, getApiKey: () => undefined });
  const invalid = [
    postRequest('0'), postRequest('501'), postRequest('1e2'), postRequest('10', { account: 'z'.repeat(44) }),
    postRequest('10', {}), postRequest('10', null),
    new Request(`${ORIGIN}/api/actions/buy-sol?amount=10&amount=25`, { method: 'POST', body: JSON.stringify({ account: ACCOUNT }) }),
    new Request(`${ORIGIN}/api/actions/buy-sol`, { method: 'POST', body: '{' }),
  ];
  for (const req of invalid) {
    const response = await h.POST(req); headers(response);
    assert.equal(response.status, 400);
    const body = await response.json(); assert.deepEqual(Object.keys(body), ['message']); assert.ok(body.message);
  }
});

test('Jupiter HTTP, malformed response, and network error paths have safe spec errors and CORS', async t => {
  const logs = [];
  for (const method of ['log', 'error', 'warn']) t.mock.method(console, method, (...args) => logs.push(args));
  for (const failAt of [1, 2]) {
    for (const fail of ['http', 'network', 'json']) {
      let calls = 0;
      const h = createBuySolHandlers({ fetchImpl: async () => {
        calls++;
        if (calls !== failAt) return Response.json(quote());
        if (fail === 'network') throw new Error(SENTINEL);
        if (fail === 'json') return new Response(SENTINEL);
        return Response.json({ error: SENTINEL }, { status: 429 });
      } });
      const r = await h.POST(postRequest()); headers(r);
      assert.equal(r.status, 502);
      const body = await r.json(); assert.deepEqual(Object.keys(body), ['message']);
      assert.ok(!JSON.stringify(body).includes(SENTINEL));
    }
  }
  t.mock.restoreAll();
  assert.deepEqual(logs, []);
});

test('simulationError rejects an included transaction with a plain 4xx funding message', async () => {
  for (const amount of ['10', '25']) {
    let calls = 0;
    const h = createBuySolHandlers({ fetchImpl: async () => Response.json(++calls === 1 ? quote(`${amount}000000`) : {
      swapTransaction: TRANSACTION,
      simulationError: { errorCode: 'TRANSACTION_ERROR', error: 'Attempt to debit an account but found no record of a prior credit.' },
    }) });
    const r = await h.POST(postRequest(amount)); headers(r);
    assert.equal(r.status, 422);
    assert.deepEqual(await r.json(), { message: `This wallet needs at least $${amount} of USDC and a little SOL for fees.` });
  }
});

test('unexpected quote mints, fees, amounts, slippage, modes, and missing routes are rejected', async () => {
  for (const change of [
    { inputMint: SOL_MINT }, { outputMint: USDC_MINT }, { platformFee: { amount: '1' } },
    { inAmount: '25000000' }, { outAmount: '0' }, { swapMode: 'ExactOut' }, { slippageBps: 100 }, { routePlan: [] },
  ]) {
    let calls = 0;
    const h = createBuySolHandlers({ fetchImpl: async () => { calls++; return Response.json({ ...quote(), ...change }); } });
    assert.equal((await h.POST(postRequest())).status, 502); assert.equal(calls, 1);
  }
});

test('missing or malformed swap transaction is a safe error', async () => {
  for (const swapTransaction of [null, '', 'not base64!', 'abc']) {
    let calls = 0;
    const h = createBuySolHandlers({ fetchImpl: async () => Response.json(++calls === 1 ? quote() : { swapTransaction }) });
    assert.equal((await h.POST(postRequest())).status, 502);
  }
});

test('actual Next route exports use injected global fetch and request-time environment', async t => {
  const original = process.env.COINGECKO_API_KEY;
  t.after(() => { if (original === undefined) delete process.env.COINGECKO_API_KEY; else process.env.COINGECKO_API_KEY = original; });
  delete process.env.COINGECKO_API_KEY;
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    calls++;
    if (url.includes('simple/price')) return Response.json({ solana: { usd: 100 } });
    return Response.json(url.includes('/quote?') ? quote() : { swapTransaction: TRANSACTION });
  });
  assert.doesNotMatch(await (await route.GET(getRequest())).text(), /SOL now/); assert.equal(calls, 0);
  process.env.COINGECKO_API_KEY = SENTINEL;
  const get = await route.GET(getRequest()); headers(get);
  assert.match(await get.text(), /SOL now: \$100.00/); assert.equal(calls, 1);
  const post = await route.POST(postRequest()); headers(post);
  assert.equal((await post.json()).transaction, TRANSACTION); assert.equal(calls, 3);
});
