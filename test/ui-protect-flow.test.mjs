import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import * as jsxRuntime from 'react/jsx-runtime';
import * as protectClient from '../lib/client/protect.mjs';
import * as walletClient from '../lib/client/wallet.mjs';
import * as format from '../lib/ui/format.mjs';
import * as currencies from '../lib/currencies.mjs';
import * as base58 from '../lib/ui/base58.mjs';
import example from '../data/fixtures/answer-example.json' with { type: 'json' };
import { isButton, textOf, uiModule } from './ui-components.mjs';

const require = createRequire(import.meta.url);
const { code } = require('next/dist/compiled/babel/core').transformSync(
  readFileSync(new URL('../app/_components/ProtectFlow.jsx', import.meta.url), 'utf8'),
  {
    babelrc: false,
    configFile: false,
    presets: [[require('next/dist/compiled/babel/preset-react'), { runtime: 'automatic' }]],
    plugins: [require('next/dist/compiled/babel/plugin-transform-modules-commonjs')],
  },
);

// Keep hook state between renders and invoke the rendered event handlers. No browser or wallet is needed.
function flow(overrides = {}, answerOverride = null, wallet = { name: 'Phantom' }) {
  const slots = [];
  let cursor = 0;
  const hooks = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useRef(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = { current: initial };
      return slots[i];
    },
    useEffect() {},
  };
  const answer = structuredClone(answerOverride || example);
  answer.inputs.wallet = '11111111111111111111111111111111';
  const session = { wallet, account: { address: answer.inputs.wallet } };
  const module = { exports: {} };
  runInNewContext(code, {
    module, exports: module.exports, AbortController,
    require(name) {
      if (name === 'react') return hooks;
      if (name === 'react/jsx-runtime') return jsxRuntime;
      if (name.endsWith('/wallet.mjs')) return { ...walletClient, findSessionForAddress: () => session };
      if (name.endsWith('/protect.mjs')) return {
        ...protectClient,
        fetchProtectQuote: async () => ({ quote: { transaction: 'original', solIn: 0.5, solMax: 0.51, outAmount: '41.250000' }, quotedAt: Date.now() }),
        pollTxConfirmation: async () => ({ timedOut: true }),
        ...overrides,
      };
      if (name.endsWith('/currencies.mjs')) return currencies;
      if (name.endsWith('/format.mjs')) return format;
      if (name.endsWith('/base58.mjs')) return base58;
      if (name.endsWith('/SwapResultContext.jsx')) return { useSwapResult: () => null };
      const ui = uiModule(name);
      if (ui) return ui;
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  function button(node, label) {
    if (!node) return null;
    if (Array.isArray(node)) return node.map(child => button(child, label)).find(Boolean);
    if (isButton(node) && (label ? node.props.children === label : node.props.className === 'btn-primary')) return node;
    return button(node.props?.children, label);
  }
  function text(node) {
    if (node == null || typeof node === 'boolean') return '';
    if (typeof node !== 'object') return String(node);
    if (Array.isArray(node)) return node.map(text).join('');
    return text(node.props?.children);
  }
  function nodes(node, predicate) {
    if (!node) return [];
    if (Array.isArray(node)) return node.flatMap(child => nodes(child, predicate));
    return [...(predicate(node) ? [node] : []), ...nodes(node.props?.children, predicate)];
  }
  return {
    text() {
      cursor = 0;
      return text(module.exports.default({ answer }));
    },
    button(label) {
      cursor = 0;
      return button(module.exports.default({ answer }), label);
    },
    find(predicate) {
      cursor = 0;
      return nodes(module.exports.default({ answer }), predicate)[0];
    },
  };
}

test('rapid signing clicks send only one swap', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let sends = 0;
  const ui = flow({ signAndSendSwap: async () => { sends++; await pending; return 'signature'; } });
  await ui.button().props.onClick();
  const sign = ui.button('Approve in Phantom').props.onClick;
  const first = sign();
  const second = sign();
  try {
    assert.equal(sends, 1);
  } finally {
    release();
    await Promise.all([first, second]);
  }
});

test('partial swaps explain the remaining shortfall once before and during the quote', async () => {
  const answer = structuredClone(example);
  answer.inputs.bill = 3000000;
  answer.protect.after = { verdict: 'short', worstStretch: 2261732, shortBy: 738268, spare: 0 };
  answer.protect.limitReason = 'All your SOL, keeping 0.02 for fees, gets you to ARS 2,261,732. The rest of the gap sits in other tokens; you can sell some of them yourself.';
  const ui = flow({}, answer);
  function checkOnce() {
    assert.equal(ui.text().split(answer.protect.limitReason).length - 1, 1);
    assert.equal(ui.text().split('ARS 2,261,732').length - 1, 1);
    assert.doesNotMatch(ui.text(), /still short of the bill/);
  }
  checkOnce();
  await ui.button().props.onClick();
  checkOnce();
});

for (const solMax of [0.51, 0.50]) {
  test(`stale quote with the same output and at most ${solMax} SOL proceeds on the first approval`, async () => {
    let quotes = 0;
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const sent = [];
    const requests = [];
    const ui = flow({
      fetchProtectQuote: async input => {
        requests.push(input);
        return {
          quote: { transaction: ++quotes === 1 ? 'old' : 'refreshed', solIn: quotes === 1 ? 0.5 : 0.49, solMax: quotes === 1 ? 0.51 : solMax, outAmount: '41.250000' },
          quotedAt: Date.now() - (quotes === 1 ? 40_000 : 0),
        };
      },
      signAndSendSwap: async input => { sent.push(input.transactionBase64); await pending; return 'signature'; },
    });
    await ui.button().props.onClick();
    const approval = ui.button().props.onClick();
    try {
      // Flush the refresh across VM promise realms while the wallet remains open.
      await new Promise(setImmediate);
      assert.deepEqual(sent, ['refreshed']);
      assert.equal(quotes, 2);
      assert.equal(requests[1].maxSol, example.protect.solLimit ?? example.protect.solEstimate);
      assert.match(ui.text(), new RegExp(`Swaps about 0\\.49 SOL \\(at most ${solMax}\\) for 41\\.25 USDC`));
    } finally {
      release();
      await approval;
    }
  });
}

test('a worse refreshed quote stops for review and the second approval sends the new transaction', async () => {
  let quotes = 0;
  const sent = [];
  const ui = flow({
    fetchProtectQuote: async () => ({
      quote: { transaction: ++quotes === 1 ? 'old' : 'refreshed', solIn: 0.5, solMax: quotes === 1 ? 0.51 : 0.52, outAmount: '41.250000' },
      quotedAt: Date.now() - (quotes === 1 ? 40_000 : 0),
    }),
    signAndSendSwap: async input => { sent.push(input.transactionBase64); return 'signature'; },
  });
  await ui.button().props.onClick();
  await ui.button('Approve in Phantom').props.onClick();
  assert.deepEqual(sent, []);
  assert.equal(quotes, 2);
  assert.match(ui.text(), /The price moved: now at most 0\.52 SOL\. Review and approve again\./);
  assert.match(ui.text(), /Swaps about 0\.5 SOL \(at most 0\.52\)/);
  await ui.button('Approve in Phantom').props.onClick();
  assert.deepEqual(sent, ['refreshed']);
});

test('rapid approvals during a stale-quote refresh fetch and send only once', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let quotes = 0;
  const sent = [];
  const ui = flow({
    fetchProtectQuote: async () => {
      quotes++;
      if (quotes > 1) await pending;
      return { quote: { transaction: 'tx', solIn: 0.5, solMax: 0.51, outAmount: '41.250000' }, quotedAt: quotes === 1 ? 0 : Date.now() };
    },
    signAndSendSwap: async input => { sent.push(input.transactionBase64); return 'signature'; },
  });
  await ui.button().props.onClick();
  const approve = ui.button('Approve in Phantom').props.onClick;
  const first = approve();
  const second = approve();
  try {
    assert.equal(quotes, 2);
    assert.deepEqual(sent, []);
  } finally {
    release();
    await Promise.all([first, second]);
  }
  assert.deepEqual(sent, ['tx']);
});

test('slow reader can approve an improved quote even after the reviewed refresh expires', async () => {
  let quotes = 0;
  const sent = [];
  const ui = flow({
    fetchProtectQuote: async () => {
      const solMax = [0.51, 0.52, 0.515][quotes++];
      return { quote: { transaction: `tx-${quotes}`, solIn: 0.5, solMax, outAmount: '41.250000' }, quotedAt: 0 };
    },
    signAndSendSwap: async input => { sent.push(input.transactionBase64); return 'signature'; },
  });
  await ui.button().props.onClick();
  await ui.button('Approve in Phantom').props.onClick();
  assert.deepEqual(sent, []);
  assert.match(ui.text(), /The price moved: now at most 0\.52 SOL\. Review and approve again\./);
  await ui.button('Approve in Phantom').props.onClick();
  assert.equal(quotes, 3);
  assert.deepEqual(sent, ['tx-3']);
});

test('changed output or a failed stale-quote refresh never sends a swap', async () => {
  for (const fail of [false, true]) {
    let quotes = 0;
    let sends = 0;
    const ui = flow({
      fetchProtectQuote: async () => {
        quotes++;
        if (fail && quotes > 1) throw new Error('The live swap needs more SOL than this check allowed. Re-check your wallet before swapping.');
        return { quote: { transaction: 'tx', solIn: 0.5, solMax: 0.51, outAmount: quotes === 1 ? '41.250000' : '40.000000' }, quotedAt: 0 };
      },
      signAndSendSwap: async () => { sends++; return 'signature'; },
    });
    await ui.button().props.onClick();
    await ui.button('Approve in Phantom').props.onClick();
    assert.equal(sends, 0);
    assert.match(ui.text(), fail ? /Re-check your wallet before swapping/ : /Review and approve again/);
  }
});

test('approve button names the connected wallet and falls back when unnamed', async () => {
  for (const name of ['Phantom', 'Solflare', '']) {
    const ui = flow({}, null, { name });
    await ui.button().props.onClick();
    assert.ok(ui.button(name ? `Approve in ${name}` : 'Approve in your wallet'));
  }
});

test('swap review states custody, zero fee, price movement, base-size risk warning, unified rounding and wallet swap hint', async () => {
  const arsAnswer = structuredClone(example);
  arsAnswer.inputs.currency = 'ARS';
  arsAnswer.inputs.bill = 3000000;
  arsAnswer.protect.after = { verdict: 'short', worstStretch: 1984431.65, shortBy: 1015568.35, spare: 0 };
  arsAnswer.protect.limitReason = 'All your SOL, keeping 0.02 for fees, gets you to ARS 1,984,431. The rest of the gap sits in other tokens; you can sell some of them yourself.';
  const ui = flow({
    fetchProtectQuote: async () => ({
      quote: { transaction: 'tx', solIn: 16.6678, solMax: 16.7511, outAmount: '1206.830000', priceImpactPct: 0.04 },
      quotedAt: Date.now(),
    }),
  }, arsAnswer);

  // Before opening quote: unified rounding + wallet swap hint
  const before = ui.text();
  assert.match(before, /gets you to ARS 1,984,432\./);
  assert.doesNotMatch(before, /1,984,431/);
  assert.match(before, /To sell other tokens, use the swap screen in your wallet app\./);

  await ui.button().props.onClick();
  const review = ui.text();
  assert.match(review, /The USDC stays in your wallet\. Covered charges no fee\./);
  assert.match(review, /Price moves 0\.04% because of your swap\./);
  assert.doesNotMatch(review, /Price impact/);
  assert.match(review, /Turning USDC into Argentine pesos costs extra, and USDC's issuer can freeze tokens\. History, not a forecast\./);
  assert.match(review, /gets you to ARS 1,984,432\./);
  assert.doesNotMatch(review, /1,984,431/);
  assert.match(review, /To sell other tokens, use the swap screen in your wallet app\./);

  const riskNode = ui.find(node => node.type === 'p' && String(node.props?.children || '').startsWith('Turning USDC into'));
  assert.ok(riskNode);
  assert.match(riskNode.props.className, /\bbase\b/);
  assert.doesNotMatch(riskNode.props.className, /\bmeta\b/);

  // EUR bill uses EURC and euros
  const eurAnswer = structuredClone(example);
  eurAnswer.inputs.currency = 'EUR';
  eurAnswer.protect.target = 'EURC';
  eurAnswer.protect.limitReason = null;
  const eurUi = flow({
    fetchProtectQuote: async () => ({
      quote: { transaction: 'tx', solIn: 6.25, solMax: 6.28, outAmount: '500.000000', priceImpactPct: 0.02 },
      quotedAt: Date.now(),
    }),
  }, eurAnswer);
  await eurUi.button().props.onClick();
  const eurReview = eurUi.text();
  assert.match(eurReview, /The EURC stays in your wallet\. Covered charges no fee\./);
  assert.match(eurReview, /Turning EURC into euros costs extra, and EURC's issuer can freeze tokens\. History, not a forecast\./);

  // No-SOL state also includes wallet swap guidance
  const noSolAnswer = structuredClone(example);
  noSolAnswer.protect.possible = false;
  noSolAnswer.protect.limitReason = 'There is no SOL available to swap after keeping 0.02 for fees. You can sell some of your other tokens yourself.';
  const noSolUi = flow({}, noSolAnswer);
  assert.match(noSolUi.text(), /To sell other tokens, use the swap screen in your wallet app\./);
});

test('review explains the chosen non-SOL token and carries its input ceiling through quoting and signing',async()=>{
  const answer=structuredClone(example);
  const mint='JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
  Object.assign(answer.protect,{fromMint:mint,fromDecimals:6,fromSymbol:'JUP',inputEstimate:90,inputLimit:91,riskShare:0.8,solEstimate:0,solLimit:0});
  let request,sends=0;
  const ui=flow({fetchProtectQuote:async r=>{
    request=r;return {quote:{transaction:'token-swap',inputMint:mint,inputAmountAtomic:'90000000',inputMaxAtomic:'90450000',inputIn:90,inputMax:90.45,outAmount:'41.250000'},quotedAt:Date.now()};
  },signAndSendSwap:async()=>{sends++;return 'sig';}},answer);
  assert.match(ui.text(),/Swaps about 90 JUP \(at most 91\)/);
  assert.match(ui.text(),/JUP caused 80% of the drop in the worst stretch\./);
  await ui.button().props.onClick();
  assert.equal(request.inputMint,mint);assert.equal(request.inputDecimals,6);assert.equal(request.inputLimit,91);assert.equal(request.maxSol,undefined);
  assert.match(ui.text(),/Swaps about 90 JUP \(at most 90.45\)/);
  assert.match(ui.text(),/JUP caused 80%/);
  await ui.button('Approve in Phantom').props.onClick();assert.equal(sends,1);
});
