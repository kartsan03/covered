import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import * as format from '../lib/ui/format.mjs';
import * as checkInput from '../lib/ui/check-input.mjs';
import * as base58 from '../lib/ui/base58.mjs';
import * as currencies from '../lib/currencies.mjs';
import * as walletClient from '../lib/client/wallet.mjs';
import * as copyLink from '../lib/client/copy-link.mjs';
import * as ical from '../lib/ui/ical.mjs';
import * as cardQuery from '../lib/ui/card-query.mjs';
import example from '../data/fixtures/answer-example.json' with { type: 'json' };

const require = createRequire(import.meta.url);
const compiled = new Map();
const shared = {
  '../../lib/ui/format.mjs': format,
  '../../lib/ui/check-input.mjs': checkInput,
  '../../lib/ui/base58.mjs': base58,
  '../../lib/currencies.mjs': currencies,
  '../../lib/client/wallet.mjs': walletClient,
  '../../lib/client/copy-link.mjs': copyLink,
  '../../lib/ui/ical.mjs': ical,
  '../../lib/ui/card-query.mjs': cardQuery,
};

function load(file, imports = {}, globals = {}) {
  if (!compiled.has(file)) {
    compiled.set(file, require('next/dist/compiled/babel/core').transformSync(
      readFileSync(new URL(`../app/${file}`, import.meta.url), 'utf8'),
      {
        babelrc: false, configFile: false,
        presets: [[require('next/dist/compiled/babel/preset-react'), { runtime: 'automatic' }]],
        plugins: [require('next/dist/compiled/babel/plugin-transform-modules-commonjs')],
      },
    ).code);
  }
  const module = { exports: {} };
  const modules = { react: React, 'react/jsx-runtime': jsxRuntime, ...shared, ...imports };
  runInNewContext(compiled.get(file), {
    module, exports: module.exports, URL, URLSearchParams, setTimeout, clearTimeout, ...globals,
    require(name) {
      if (name in modules) return modules[name];
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return module.exports.default;
}

// Match the existing protect-flow tests: retain hook state and invoke the actual UI handlers.
function mountable(file, props, imports = {}, globals = {}) {
  const slots = [];
  const effects = [];
  let cursor = 0;
  const hooks = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useEffect(effect, deps) {
      const i = cursor++;
      if (!(i in slots) || deps.some((value, j) => !Object.is(value, slots[i][j]))) {
        slots[i] = deps;
        effects.push(effect);
      }
    },
  };
  const Component = load(file, { ...imports, react: hooks }, globals);
  function render() {
    cursor = 0;
    return Component(props);
  }
  function nodes(node, predicate) {
    if (!node) return [];
    if (Array.isArray(node)) return node.flatMap(child => nodes(child, predicate));
    return [...(predicate(node) ? [node] : []), ...nodes(node.props?.children, predicate)];
  }
  return {
    render,
    html: () => renderToStaticMarkup(render()),
    mount: () => { for (const effect of effects.splice(0)) effect(); },
    find: predicate => nodes(render(), predicate)[0],
    all: predicate => nodes(render(), predicate),
  };
}

const ACCOUNT = 'HWYA7D1111111111111111111111111111111113QE';
const formProps = { initial: {}, minDate: '2026-12-02', maxDate: '2027-12-02' };
const browser = { window: { location: { origin: 'https://covered.example' } }, navigator: { language: 'en-PH' } };
const formImports = {
  'next/navigation': { useRouter: () => ({ push() {} }) },
  '../../lib/client/wallet.mjs': { ...walletClient, isMobileBrowser: () => false, subscribeWallets: () => () => {} },
};

test('form hydrates with ARS then applies locale currency without replacing an explicit currency', () => {
  const server = mountable('check/CheckForm.jsx', formProps, formImports);
  const client = mountable('check/CheckForm.jsx', formProps, formImports, browser);
  assert.equal(server.html(), client.html());
  assert.equal(client.find(node => node.props?.id === 'field-currency').props.value, 'ARS');
  assert.equal(client.find(node => node.props?.id === 'field-bill').props.placeholder, undefined);
  client.mount();
  assert.equal(client.find(node => node.props?.id === 'field-currency').props.value, 'PHP');
  const explicit = mountable('check/CheckForm.jsx', { ...formProps, initial: { currency: 'EUR' } }, formImports, browser);
  explicit.render();
  explicit.mount();
  assert.equal(explicit.find(node => node.props?.id === 'field-currency').props.value, 'EUR');
});

test('connecting Phantom shows the named wallet, another-wallet action and one explicit check button', async () => {
  const phantom = { name: 'Phantom' };
  const ui = mountable('check/CheckForm.jsx', formProps, {
    ...formImports,
    '../../lib/client/wallet.mjs': {
      ...formImports['../../lib/client/wallet.mjs'],
      subscribeWallets: callback => { callback([phantom]); return () => {}; },
      connectWallet: async () => ({ wallet: phantom, address: ACCOUNT }),
    },
  }, browser);
  ui.render();
  ui.mount();
  assert.match(ui.html(), /Your wallet \(Phantom, Solflare or another Solana wallet\)/);
  ui.find(node => node.type === 'button' && node.props.children === 'Connect wallet').props.onClick();
  await ui.find(node => node.type === 'button' && node.props.children === 'Phantom').props.onClick();
  assert.match(ui.html(), /Connected: Phantom · <span class="code">HWYA…3QE/);
  assert.ok(ui.find(node => node.type === 'button' && node.props.children === 'Use another wallet'));
  assert.equal(ui.all(node => node.type === 'button' && node.props.type === 'submit').length, 1);
  ui.find(node => node.props?.id === 'field-wallet').props.onChange({ target: { value: 'another address' } });
  assert.doesNotMatch(ui.html(), /Connected:/);
});

test('as-of time keeps UTC through hydration and switches to local time after mount', () => {
  const props = { asOf: '2026-12-02T16:44:00Z' };
  const imports = { '../../lib/ui/format.mjs': { ...format, formatLocalAsOf: iso => format.formatLocalAsOf(iso, 'Asia/Manila') } };
  const server = mountable('_components/LocalAsOf.jsx', props, imports);
  const client = mountable('_components/LocalAsOf.jsx', props, imports, browser);
  assert.equal(server.html(), client.html());
  client.mount();
  assert.match(client.html(), /title="16:44 UTC · 2 Dec"/);
  assert.match(client.html(), /As of 00:44 local time · 3 Dec/);
});

test('copy control exposes a read-only link on failure and confirms a successful retry', async () => {
  const globals = { ...browser, navigator: {} };
  const ui = mountable('_components/CopyLinkButton.jsx', { path: '/check?c=PHP' }, {}, globals);
  const button = () => ui.find(node => node.type === 'button');
  await button().props.onClick();
  const field = ui.find(node => node.type === 'input');
  assert.equal(field.props.readOnly, true);
  assert.equal(field.props.value, 'https://covered.example/check?c=PHP');
  assert.match(ui.html(), /Copy this link/);
  globals.navigator.clipboard = { writeText: async () => {} };
  await button().props.onClick();
  assert.equal(button().props.children, 'Link copied');
  assert.equal(ui.find(node => node.type === 'input'), undefined);
});

test('reminder control confirms the downloaded weekday and reports failed downloads', async () => {
  const downloaded = [];
  let revoked;
  const globals = {
    fetch: async () => new Response('BEGIN:VCALENDAR', { headers: { 'X-Reminder-Start-Date': '2026-12-09' } }),
    URL: { createObjectURL: () => 'blob:calendar', revokeObjectURL: url => { revoked = url; } },
    document: {
      body: { appendChild() {} },
      createElement: () => ({ click() { downloaded.push([this.href, this.download]); }, remove() {} }),
    },
    setTimeout: fn => fn(),
  };
  const props = { path: '/api/reminder.ics?c=PHP&b=15000&d=2026-12-30', dueDate: '2026-12-30' };
  const ui = mountable('_components/ReminderLink.jsx', props, {}, globals);
  assert.match(ui.html(), /Add a weekly reminder to my calendar/);
  await ui.find(node => node.type === 'a').props.onClick({ preventDefault() {} });
  assert.deepEqual(downloaded, [['blob:calendar', 'covered-reminder.ics']]);
  assert.equal(revoked, 'blob:calendar');
  assert.match(ui.html(), /Saved covered-reminder\.ics\. Open it to add a reminder every Wednesday until 30 Dec\./);
  const failed = mountable('_components/ReminderLink.jsx', props, {}, { fetch: async () => new Response('', { status: 400 }) });
  await failed.find(node => node.type === 'a').props.onClick({ preventDefault() {} });
  assert.match(failed.html(), /Could not save the reminder\. Try again\./);
  assert.doesNotMatch(failed.html(), /Saved covered-reminder/);
});

function answerComponent() {
  return load('_components/AnswerDisplay.jsx', {
    'next/link': 'a',
    './CopyLinkButton.jsx': load('_components/CopyLinkButton.jsx'),
    './Footer.jsx': load('_components/Footer.jsx'),
    './LastCheckBanner.jsx': () => null,
    './LocalAsOf.jsx': load('_components/LocalAsOf.jsx'),
    './ProtectFlow.jsx': () => null,
    './ReminderLink.jsx': load('_components/ReminderLink.jsx'),
  });
}

test('sample verdict identifies the example and uses an own-wallet button with the fees caveat', () => {
  const Answer = answerComponent();
  const html = renderToStaticMarkup(React.createElement(Answer, { answer: example }));
  assert.match(html, /class="base sample-label">Example wallet, not yours/);
  assert.match(html, />Check my own wallet<\/a>/);
  assert.doesNotMatch(html, />Move ARS/);
  assert.match(html, /class="scope-line base">Before the fees to turn crypto into ARS\./);
  assert.match(html, /what selling everything now would bring; lower when a token&#x27;s market is thin/);
});

test('covered answer explains currency changes and puts check-in actions next to nothing-to-do copy', () => {
  const Answer = answerComponent();
  const answer = structuredClone(example);
  Object.assign(answer, { verdict: 'covered', spare: 6560, shortBy: 0, protect: null });
  answer.inputs.currency = 'PHP';
  const html = renderToStaticMarkup(React.createElement(Answer, { answer, mode: 'wallet' }));
  assert.match(html, /<h1 class="sec">Bill covered<\/h1>/);
  assert.match(html, /class="pri spare-line"/);
  assert.match(html, /Before the fees to turn crypto into PHP\./);
  const nextCheck = html.match(/<section class="action-block" aria-label="Next check">.*?<\/section>/)?.[0];
  assert.match(nextCheck, /class="base">Nothing to do now\. Check again next week\./);
  assert.match(nextCheck, /Copy check-in link/);
  assert.match(nextCheck, /Add a weekly reminder to my calendar/);
  assert.ok(html.indexOf('aria-label="Next check"') < html.indexOf('aria-label="Bill coverage scale"'));
  assert.equal(html.split('USDC is a digital US dollar: its changes here are the dollar against the Philippine peso.').length - 1, 2);
  assert.match(html, /Money beyond the bill, for comparison only, not a suggestion\. PAXG is a token backed by gold\. History, not a forecast\./);
  assert.match(html, /Worst 30 days of the past year/);
  assert.match(html, /History, not a forecast\. Not financial advice\./);
  assert.match(html, /Data provided by CoinGecko/);
  assert.match(html, /On-chain data provided by GeckoTerminal/);
});

test('method leads with Limits and explains the numbers without the walkthrough jargon', () => {
  const Method = load('method/page.jsx', { 'next/link': 'a', '../_components/Footer.jsx': load('_components/Footer.jsx') });
  const html = renderToStaticMarkup(React.createElement(Method));
  assert.ok(html.indexOf('>Limits</h2>') < html.indexOf('>How each number is made</h2>'));
  assert.doesNotMatch(html, /ExactOut|RPC|joint replay|clamped|P2P|unsigned transactions/);
  assert.match(html, /Wallet balances, token prices/);
  assert.match(html, /Nothing moves unless you approve the swap in your wallet\./);
});
