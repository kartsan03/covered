import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import * as jsxRuntime from 'react/jsx-runtime';
import * as protectClient from '../lib/client/protect.mjs';
import * as walletClient from '../lib/client/wallet.mjs';
import * as format from '../lib/ui/format.mjs';
import * as base58 from '../lib/ui/base58.mjs';
import example from '../data/fixtures/answer-example.json' with { type: 'json' };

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
function flow(overrides = {}, answerOverride = null) {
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
  const session = { wallet: {}, account: { address: answer.inputs.wallet } };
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
      if (name.endsWith('/format.mjs')) return format;
      if (name.endsWith('/base58.mjs')) return base58;
      if (name.endsWith('/SwapResultContext.jsx')) return { useSwapResult: () => null };
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  function button(node, label) {
    if (!node) return null;
    if (Array.isArray(node)) return node.map(child => button(child, label)).find(Boolean);
    if (node.type === 'button' && (label ? node.props.children === label : node.props.className === 'btn-primary')) return node;
    return button(node.props?.children, label);
  }
  function text(node) {
    if (node == null || typeof node === 'boolean') return '';
    if (typeof node !== 'object') return String(node);
    if (Array.isArray(node)) return node.map(text).join('');
    return text(node.props?.children);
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
  };
}

test('rapid signing clicks send only one swap', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let sends = 0;
  const ui = flow({ signAndSendSwap: async () => { sends++; await pending; return 'signature'; } });
  await ui.button().props.onClick();
  const sign = ui.button('Sign in wallet').props.onClick;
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

test('a refreshed quote must be shown before a second signing click', async () => {
  let quotes = 0;
  const sent = [];
  const ui = flow({
    fetchProtectQuote: async () => ({
      quote: { transaction: ++quotes === 1 ? 'old' : 'refreshed', solIn: 0.5, solMax: 0.51, outAmount: '41.250000' },
      quotedAt: Date.now() - (quotes === 1 ? 40_000 : 0),
    }),
    signAndSendSwap: async input => { sent.push(input.transactionBase64); return 'signature'; },
  });
  await ui.button().props.onClick();
  await ui.button('Sign in wallet').props.onClick();
  assert.deepEqual(sent, []);
  assert.equal(quotes, 2);
  await ui.button('Sign in wallet').props.onClick();
  assert.deepEqual(sent, ['refreshed']);
});
