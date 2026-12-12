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
import * as protectClient from '../lib/client/protect.mjs';
import * as lastCheck from '../lib/client/last-check.mjs';
import * as copyLink from '../lib/client/copy-link.mjs';
import * as ical from '../lib/ui/ical.mjs';
import * as cardQuery from '../lib/ui/card-query.mjs';
import * as cohortUi from '../lib/ui/cohort.mjs';
import * as headlineUi from '../lib/ui/headline.mjs';
import * as serverCheck from '../lib/server/check.mjs';
import example from '../data/fixtures/answer-example.json' with { type: 'json' };
import { isButton, textOf, uiModule } from './ui-components.mjs';
import * as sampleGrid from '../lib/sample-grid.mjs';
import { getSwapProof } from '../lib/server/swap-proof.mjs';

const require = createRequire(import.meta.url);
const compiled = new Map();
const shared = {
  '../../lib/ui/format.mjs': format,
  '../../lib/ui/check-input.mjs': checkInput,
  '../../lib/ui/base58.mjs': base58,
  '../../lib/currencies.mjs': currencies,
  '../../lib/client/wallet.mjs': walletClient,
  '../../lib/client/last-check.mjs': lastCheck,
  '../../lib/client/copy-link.mjs': copyLink,
  '../../lib/ui/ical.mjs': ical,
  '../../lib/ui/card-query.mjs': cardQuery,
  '../../lib/ui/cohort.mjs': cohortUi,
  '../../lib/ui/headline.mjs': headlineUi,
  '../../lib/server/check.mjs': serverCheck,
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
      if (name.endsWith('/Footer.jsx') && name in modules) return {
        __esModule: true, default: modules[name], PricesFrom: load('_components/Footer.jsx').PricesFrom,
      };
      if (name in modules) return modules[name];
      const ui = uiModule(name);
      if (ui) return ui;
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return Object.assign(module.exports.default, module.exports.PricesFrom ? { PricesFrom: module.exports.PricesFrom } : {});
}

// The studio's top bar, the home page's stress wave, the method's small canvases and the footer's ASCII shapes: every
// page that renders them gets the real ones (their canvas effects never run here).
shared['./CoveredMark.jsx'] = load('_components/CoveredMark.jsx');
shared['./StudioBar.jsx'] = shared['../_components/StudioBar.jsx'] = load('_components/StudioBar.jsx', { 'next/link': ({ scroll, ...props }) => React.createElement('a', props) });
shared['./StressWave.jsx'] = load('_components/StressWave.jsx');
shared['../_components/BayerMini.jsx'] = load('_components/BayerMini.jsx');
shared['./AsciiSculptures.jsx'] = load('_components/AsciiSculptures.jsx');
// The plain-text CoinGecko line sits inside data cards (home hero, answer, method): tests get the real one.
shared['./Footer.jsx'] = load('_components/Footer.jsx');
// The replay and the proof card render inside every short answer; tests get the real ones.
shared['../../lib/client/protect.mjs'] = protectClient;
shared['./ProtectReplay.jsx'] = load('_components/ProtectReplay.jsx');
shared['./SwapProofCard.jsx'] = load('_components/SwapProofCard.jsx');
// The home page's one field, telemetry digits and real-wallet dot field: the hero and story get the real ones.
shared['./ActionBar.jsx'] = load('_components/ActionBar.jsx');
shared['./Odometer.jsx'] = load('_components/Odometer.jsx');
shared['./CohortField.jsx'] = load('_components/CohortField.jsx');
// The home page's middle and closing sections: the page test gets the real ones.
shared['./_components/HomeStory.jsx'] = load('_components/HomeStory.jsx');
shared['./_components/HomeClose.jsx'] = load('_components/HomeClose.jsx');

// Match the existing protect-flow tests: retain hook state and invoke the actual UI handlers.
function mountable(file, props, imports = {}, globals = {}) {
  const slots = [];
  const effects = [];
  const transitions = [];
  let cursor = 0;
  const hooks = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useRef(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = { current: initial };
      return slots[i];
    },
    useMemo(factory) {
      cursor++;
      return factory();
    },
    useTransition() {
      const i = cursor++;
      if (!(i in slots)) slots[i] = false;
      const startTransition = fn => {
        slots[i] = true;
        transitions.push(() => { slots[i] = false; });
        fn();
      };
      return [slots[i], startTransition];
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
    finishTransitions: () => { for (const done of transitions.splice(0)) done(); },
    find: predicate => nodes(render(), predicate)[0],
    all: predicate => nodes(render(), predicate),
  };
}

const ACCOUNT = 'HWYA7D1111111111111111111111111111111113QE';
const formProps = { initial: {}, minDate: '2026-12-02', maxDate: '2027-12-02' };
const browser = { window: { location: { origin: 'https://covered.example' } }, navigator: { language: 'en-PH' } };
const formImports = {
  'next/navigation': { useRouter: () => ({ push() {}, refresh() {} }) },
  '../../lib/client/wallet.mjs': { ...walletClient, isMobileBrowser: () => false, subscribeWallets: () => () => {} },
};

test('the check form puts an optional line right beside its submit button', () => {
  const plain = mountable('check/CheckForm.jsx', formProps, formImports).html();
  assert.match(plain, /Check this bill<\/button><\/div><p class="base secondary">/);
  const beside = mountable('check/CheckForm.jsx', { ...formProps, besideSubmit: React.createElement('nav', { className: 'beside-test' }, 'No wallet?') }, formImports).html();
  assert.match(beside, /<div class="submit-line"><button[^>]*>Check this bill<\/button><nav class="beside-test">No wallet\?<\/nav><\/div>/);
});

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

test('currency chips cover the common bills in one tap and More opens all 44, searchable', () => {
  const client = mountable('check/CheckForm.jsx', formProps, formImports, { ...browser, navigator: { language: 'vi-VN' } });
  const server = mountable('check/CheckForm.jsx', formProps, formImports);
  assert.equal(server.html(), client.html());
  const html = client.html();
  assert.doesNotMatch(html, /<select|<option /);
  const chips = client.all(node => node.props?.className === 'cf-chip').map(node => node.props.children);
  assert.deepEqual(chips, ['EUR', 'ARS', 'TRY', 'PHP', 'NGN', 'BRL']);
  assert.equal(client.find(node => node.props?.className === 'cf-chip' && node.props['aria-pressed']).props.children, 'ARS');
  const more = () => client.find(node => node.props?.className === 'cf-chip cf-chip-more');
  assert.equal(textOf(more().props.children), 'More (44)');
  assert.equal(more().props['aria-expanded'], false);
  more().props.onClick();
  assert.equal(more().props['aria-expanded'], true);
  assert.equal(client.all(node => node.props?.className === 'cf-cur').length, 44);
  assert.match(client.html(), /<b>VND<\/b><span>Vietnamese dong<\/span>/);
  assert.match(client.html(), /<b>KRW<\/b><span>South Korean won<\/span>/);
  const search = () => client.find(node => node.props?.['aria-label'] === 'Search currencies');
  search().props.onChange({ target: { value: 'won' } });
  assert.deepEqual(client.all(node => node.props?.className === 'cf-cur').map(node => textOf(node.props.children)), ['KRWSouth Korean won']);
  search().props.onChange({ target: { value: 'zzz' } });
  assert.match(client.html(), /No currency matches “zzz”\./);
  search().props.onChange({ target: { value: '' } });
  client.find(node => node.props?.className === 'cf-cur' && textOf(node.props.children) === 'GBPPound sterling').props.onClick();
  assert.equal(client.find(node => node.props?.id === 'field-currency').props.value, 'GBP');
  assert.equal(more().props['aria-expanded'], false);
  // A currency picked from More, or set by the locale, joins the chips so the choice stays visible.
  assert.equal(client.find(node => node.props?.className === 'cf-chip' && node.props['aria-pressed']).props.children, 'GBP');
  client.find(node => node.props?.className === 'cf-chip' && node.props.children === 'EUR').props.onClick();
  assert.equal(client.find(node => node.props?.id === 'field-currency').props.value, 'EUR');
  const vn = mountable('check/CheckForm.jsx', formProps, formImports, { ...browser, navigator: { language: 'vi-VN' } });
  vn.render();
  vn.mount();
  assert.equal(vn.find(node => node.props?.id === 'field-currency').props.value, 'VND');
  assert.equal(vn.find(node => node.props?.className === 'cf-chip' && node.props['aria-pressed']).props.children, 'VND');
});

test('connecting a single detected wallet connects directly and multiple wallets show the picker', async () => {
  const phantom = { name: 'Phantom' };
  const solflare = { name: 'Solflare' };
  const ui = mountable('check/CheckForm.jsx', formProps, {
    ...formImports,
    '../../lib/client/wallet.mjs': {
      ...formImports['../../lib/client/wallet.mjs'],
      subscribeWallets: callback => { callback([phantom]); return () => {}; },
      connectWallet: async chosen => ({ wallet: chosen, address: ACCOUNT }),
    },
  }, browser);
  ui.render();
  ui.mount();
  assert.match(ui.html(), /Paid from/);
  assert.match(ui.html(), /Phantom, Solflare or another Solana wallet/);
  assert.match(ui.html(), /class="base secondary">We only read balances\. Nothing moves unless you approve a swap later\./);
  // Single detected wallet connects directly on the first tap (no picker button).
  await ui.find(node => isButton(node) && textOf(node.props.children) === 'Connect wallet').props.onClick();
  assert.equal(ui.find(node => isButton(node) && node.props.children === 'Phantom'), undefined);
  assert.match(ui.html(), /Connected: Phantom · <span class="code">HWYA…3QE/);
  assert.match(ui.html(), /<\/span>\. Covered can only see balances; it cannot move money\./);
  assert.ok(ui.find(node => isButton(node) && textOf(node.props.children) === 'Use another wallet'));
  assert.equal(ui.all(node => isButton(node) && node.props.type === 'submit').length, 1);
  ui.find(node => node.props?.id === 'field-wallet').props.onChange({ target: { value: 'another address' } });
  assert.doesNotMatch(ui.html(), /Connected:/);

  // Two detected wallets still open the picker so the user chooses one.
  const multi = mountable('check/CheckForm.jsx', formProps, {
    ...formImports,
    '../../lib/client/wallet.mjs': {
      ...formImports['../../lib/client/wallet.mjs'],
      subscribeWallets: callback => { callback([phantom, solflare]); return () => {}; },
      connectWallet: async chosen => ({ wallet: chosen, address: ACCOUNT }),
    },
  }, browser);
  multi.render();
  multi.mount();
  multi.find(node => isButton(node) && textOf(node.props.children) === 'Connect wallet').props.onClick();
  assert.ok(multi.find(node => isButton(node) && node.props.children === 'Solflare'));
  await multi.find(node => isButton(node) && node.props.children === 'Phantom').props.onClick();
  assert.match(multi.html(), /Connected: Phantom · <span class="code">HWYA…3QE/);
});

test('unchanged submit and try again after an error refresh the route and show checking state', () => {
  const pushed = [];
  let refreshed = 0;
  const search = `?c=ARS&b=3000000&d=2026-12-23&w=${ACCOUNT}`;
  const errorProps = {
    initial: { currency: 'ARS', bill: '3000000', dueDate: '2026-12-23', wallet: ACCOUNT },
    minDate: '2026-12-02',
    maxDate: '2027-12-02',
    formError: 'Price data is unavailable. Please try again.',
    currentPath: `/check${search}`,
  };
  const ui = mountable('check/CheckForm.jsx', errorProps, {
    ...formImports,
    'next/navigation': { useRouter: () => ({ push: p => pushed.push(p), refresh: () => { refreshed++; } }) },
  }, {
    ...browser,
    window: { location: { origin: 'https://covered.example', pathname: '/check', search } },
  });

  // Initial error state shows formatted bill, error banner, Try again button and enabled submit.
  assert.equal(ui.find(node => node.props?.id === 'field-bill').props.value, '3,000,000');
  assert.match(ui.html(), /Price data is unavailable\. Please try again\./);
  assert.ok(ui.find(node => isButton(node) && node.props.children === 'Try again'));
  const submitBefore = ui.find(node => isButton(node) && node.props.type === 'submit');
  assert.equal(submitBefore.props.children, 'Check this bill');
  assert.equal(submitBefore.props.disabled, false);
  assert.doesNotMatch(ui.html(), /This can take up to 30 seconds the first time\./);

  // Submitting unchanged inputs refreshes instead of pushing the same URL, disables with checking copy, hides old error.
  ui.find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(refreshed, 1);
  assert.deepEqual(pushed, []);
  const submitPending = ui.find(node => isButton(node) && node.props.type === 'submit');
  assert.equal(textOf(submitPending.props.children), 'Checking your wallet\u2026');
  assert.equal(submitPending.props.disabled, true);
  assert.match(ui.html(), /class="meta" role="status">This can take up to 30 seconds the first time\./);
  assert.doesNotMatch(ui.html(), /Price data is unavailable/);
  assert.equal(ui.find(node => isButton(node) && node.props.children === 'Try again'), undefined);

  // When the retry finishes (even with the same error), the form is usable again and Try again works.
  ui.finishTransitions();
  assert.equal(ui.find(node => isButton(node) && node.props.type === 'submit').props.disabled, false);
  assert.doesNotMatch(ui.html(), /This can take up to 30 seconds the first time\./);
  ui.find(node => isButton(node) && node.props.children === 'Try again').props.onClick();
  assert.equal(refreshed, 2);
  assert.equal(textOf(ui.find(node => isButton(node) && node.props.type === 'submit').props.children), 'Checking your wallet\u2026');

  // Changing an input navigates via push with a plain numeric bill amount.
  ui.finishTransitions();
  ui.find(node => node.props?.id === 'field-bill').props.onChange({ target: { value: '2500000' } });
  assert.equal(ui.find(node => node.props?.id === 'field-bill').props.value, '2,500,000');
  ui.find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(refreshed, 2);
  assert.deepEqual(pushed, [`/check?c=ARS&b=2500000&d=2026-12-23&w=${ACCOUNT}`]);
});

test('check page passes currentPath on error so an unchanged retry can refresh and succeed', async () => {
  const validWallet = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  let calls = 0;
  let capturedFormProps = null;
  class FakeCheckError extends Error {
    constructor(code, message) {
      super(message);
      this.name = 'CheckError';
      this.code = code;
    }
  }
  const CheckPage = load('check/page.jsx', {
    'next/link': 'a',
    '../../lib/server/check.mjs': {
      CheckError: FakeCheckError,
      runCheck: async () => {
        calls++;
        if (calls === 1) throw new FakeCheckError('UPSTREAM_DOWN', 'Price data is unavailable. Please try again.');
        return example;
      },
    },
    '../_components/AnswerView.jsx': () => React.createElement('div', { 'data-view': 'answer' }),
    '../_components/CheckResultShell.jsx': ({ children }) => React.createElement('div', { 'data-shell': 'result' }, children),
    '../_components/Footer.jsx': () => null,
    './CheckForm.jsx': props => {
      capturedFormProps = props;
      return React.createElement('form', { 'data-view': 'form' });
    },
  });

  const searchParams = Promise.resolve({ c: 'ARS', b: '3000000', d: '2026-12-23', w: validWallet });
  const firstHtml = renderToStaticMarkup(await CheckPage({ searchParams }));
  assert.match(firstHtml, /data-view="form"/);
  assert.equal(capturedFormProps.formError, 'Price data is unavailable. Please try again.');
  assert.equal(capturedFormProps.currentPath, `/check?c=ARS&b=3000000&d=2026-12-23&w=${validWallet}`);

  const retryHtml = renderToStaticMarkup(await CheckPage({ searchParams }));
  assert.match(retryHtml, /data-view="answer"/);
  assert.equal(calls, 2);
});

test('form prefills last checked wallet after mount without changing hydration HTML', () => {
  const entries = new Map();
  const mockStorage = {
    get length() { return entries.size; },
    key: i => [...entries.keys()][i] ?? null,
    getItem: k => entries.get(k) ?? null,
    setItem: (k, v) => { entries.set(k, String(v)); },
  };
  const savedWallet = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  const checked = structuredClone(example);
  checked.asOf = '2026-12-06T12:00:00Z';
  lastCheck.recordAndReadPrevious(`/check?c=ARS&b=3000000&d=2026-12-23&w=${savedWallet}`, checked, mockStorage);

  const clientGlobals = {
    window: { location: { origin: 'https://covered.example' }, localStorage: mockStorage },
    navigator: { language: 'es-AR' },
  };
  const server = mountable('check/CheckForm.jsx', formProps, formImports);
  const client = mountable('check/CheckForm.jsx', formProps, formImports, clientGlobals);
  assert.equal(server.html(), client.html());
  assert.equal(client.find(node => node.props?.id === 'field-wallet').props.value, '');

  client.mount();
  assert.equal(client.find(node => node.props?.id === 'field-wallet').props.value, savedWallet);

  // Explicit initial wallet from query params is never replaced.
  const other = 'So11111111111111111111111111111111111111112';
  const explicit = mountable('check/CheckForm.jsx', { ...formProps, initial: { wallet: other } }, formImports, clientGlobals);
  explicit.render();
  explicit.mount();
  assert.equal(explicit.find(node => node.props?.id === 'field-wallet').props.value, other);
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
  let selected;
  let cleared = false;
  let added;
  const range = { selectNodeContents: node => { selected = node; } };
  const globals = {
    window: { ...browser.window, getSelection: () => ({ removeAllRanges: () => { cleared = true; }, addRange: value => { added = value; } }) },
    document: { createRange: () => range },
    navigator: {},
  };
  const path = '/check?c=PHP&b=15000&d=2026-12-30&w=11111111111111111111111111111111';
  const ui = mountable('_components/CopyLinkButton.jsx', { path }, {}, globals);
  const button = () => ui.find(node => isButton(node));
  await button().props.onClick();
  const field = ui.find(node => node.props?.role === 'textbox');
  assert.equal(field.props['aria-readonly'], 'true');
  assert.equal(field.props.children, `https://covered.example${path}`);
  const focused = { textContent: field.props.children };
  field.props.onFocus({ currentTarget: focused });
  assert.equal(selected, focused);
  assert.equal(cleared, true);
  assert.equal(added, range);
  assert.match(field.props.className, /\bcopy-link-url\b/);
  assert.match(ui.find(node => node.props?.className?.includes('link-tool')).props.className, /\blink-tool-manual\b/);
  assert.match(ui.html(), /Copy this link/);
  globals.navigator.clipboard = { writeText: async () => {} };
  await button().props.onClick();
  assert.equal(button().props.children, 'Link copied');
  assert.equal(ui.find(node => node.props?.role === 'textbox'), undefined);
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
  assert.match(ui.html(), /It includes a link back to this check\./);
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
    './ProtectFlow.jsx': load('_components/ProtectFlow.jsx', {
      '../../lib/client/protect.mjs': protectClient,
      './SwapResultContext.jsx': { useSwapResult: () => null },
    }),
    './ReminderLink.jsx': load('_components/ReminderLink.jsx'),
  });
}

test('sample verdict keeps its sentence together and moves caveats into details', () => {
  const Answer = answerComponent();
  const html = renderToStaticMarkup(React.createElement(Answer, { answer: example }));
  assert.match(html, /class="sample-label"><span[^>]*class="[^"]*\bbase"[^>]*>Example wallet, not yours/);
  assert.match(html, /<h1 class="headline-sentence"><span class="pri key-number">/);
  assert.equal(html.split('Example wallet, not yours').length - 1, 1);
  assert.match(html, />Check my own wallet<\/a>/);
  assert.doesNotMatch(html, />Move ARS/);
  assert.match(html, /class="meta">Counted: 0\.05% to turn crypto into ARS, half the buy-sell gap on Binance \(0\.05%\)\. Not counted: your exchange&#x27;s own fee and bank transfer fees\./);
  assert.match(html, /what selling everything now would bring; lower when few people are buying that token/);
  assert.doesNotMatch(html, /Money beyond the bill/);
  // The swap explanation sits under the Protect button (flag on, the default), with why it is bigger than the gap.
  const action = html.slice(html.indexOf('aria-label="Protect action"'), html.indexOf('aria-label="Check details"'));
  // What moves sits right under the button, as plainly as the gap; the paragraph says why it is bigger.
  assert.match(action, /Protect ARS 62,000<\/a><p class="swap-move"><span class="meta">Moves about<\/span> <span class="sec">ARS 71,600<\/span><\/p>/);
  assert.match(action, /class="base">Swaps about [^<]+ More than the ARS 62,000 gap, because the SOL you sell would have fallen in those days too\.<\/p>/);
  // The fee line waits under the hood, which starts closed.
  assert.doesNotMatch(action, /Network fee/);
  const hood = html.slice(html.indexOf('aria-label="Check details"'));
  assert.match(html, /<details class="card answer-details hood" aria-label="Check details"><summary class="hood-summary base">Under the hood <span class="hood-sub">· stretch &amp; chain details<\/span><\/summary>/);
  assert.match(hood, /class="meta">Network fee: a few cents, plus about 0\.002 SOL the first time this wallet holds USDC\.<\/p>/);
  assert.equal(html.split('Swaps about').length - 1, 1);
});

test('the answer-screen additions turn off with NEXT_PUBLIC_COVERED_EXTRAS=off and show when Solana did not answer', () => {
  const Answer = answerComponent();
  const saved = process.env.NEXT_PUBLIC_COVERED_EXTRAS;
  try {
    process.env.NEXT_PUBLIC_COVERED_EXTRAS = 'off';
    const off = renderToStaticMarkup(React.createElement(Answer, { answer: example }));
    assert.match(off, /class="meta">Swaps about/);
    assert.doesNotMatch(off, /More than the ARS 62,000 gap|Moves about|Network fee: a few cents/);
    const unchecked = { ...structuredClone(example), notes: [...example.notes, 'Solana did not answer in time, so frozen tokens could not be checked; none were left out.'] };
    assert.doesNotMatch(renderToStaticMarkup(React.createElement(Answer, { answer: unchecked })), /unchecked-line/);
    delete process.env.NEXT_PUBLIC_COVERED_EXTRAS;
    const on = renderToStaticMarkup(React.createElement(Answer, { answer: unchecked }));
    const card = on.slice(on.indexOf('<h1'), on.indexOf('aria-label="Price sources"'));
    assert.match(card, /<p class="base unchecked-line">Solana did not answer, so frozen tokens were not checked: this answer assumes every token can be sold\.<\/p>/);
    const both = { ...unchecked, notes: [...unchecked.notes, 'Solana did not answer in time, so paused tokens and transfer fees could not be checked; none were left out.'] };
    assert.match(renderToStaticMarkup(React.createElement(Answer, { answer: both })), /so frozen or paused tokens and transfer fees were not checked/);
    assert.doesNotMatch(renderToStaticMarkup(React.createElement(Answer, { answer: example })), /unchecked-line/);
  } finally {
    if (saved === undefined) delete process.env.NEXT_PUBLIC_COVERED_EXTRAS; else process.env.NEXT_PUBLIC_COVERED_EXTRAS = saved;
  }
});

test('answer shows historical stretch counts as meta below the worst-stretch line', () => {
  const Answer = answerComponent();
  const answer = structuredClone(example);
  Object.assign(answer.funnel, { shortStretches: 1, windowsChecked: 344 });
  let html = renderToStaticMarkup(React.createElement(Answer, { answer }));
  assert.match(html, /class="scope-line meta">One drop in the past year would have left you short: the 21-day stretch starting 1 Feb 2026\.<\/p>/);
  assert.ok(html.indexOf('bill if the past year') < html.indexOf('One drop in the past year'));
  assert.match(html, /n=1&amp;m=344/);
  Object.assign(answer, { verdict: 'covered', spare: 0, shortBy: 0, protect: null });
  answer.funnel.shortStretches = 0;
  html = renderToStaticMarkup(React.createElement(Answer, { answer }));
  assert.match(html, /class="scope-line meta">Covered in all 344 stretches of 21 days in the past year\.<\/p>/);
  for (const funnel of [{ ...answer.funnel, shortStretches: undefined }, { ...answer.funnel, windowsChecked: 0 }]) {
    html = renderToStaticMarkup(React.createElement(Answer, { answer: { ...answer, funnel } }));
    assert.doesNotMatch(html, /Covered in all|Short in \d+ of/);
  }
});

test('large VND answer uses the wrapping primary type and hides an unavailable savings note', () => {
  const Answer = answerComponent();
  const answer = structuredClone(example);
  answer.inputs.currency = 'VND'; answer.inputs.bill = 26_000_000;
  answer.shortBy = 26_000_000; answer.savings = null;
  let html = renderToStaticMarkup(React.createElement(Answer, { answer }));
  assert.match(html, /<h1 class="headline-sentence"><span class="pri key-number">VND 26,000,000<\/span><span class="scope-line base">short of/);
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.match(css, /\.hero-metric \.money-nowrap\s*\{\s*white-space: normal;/);
  assert.match(css, /\.shell\s*\{[^}]*overflow-wrap: anywhere;/);
  Object.assign(answer, { verdict: 'covered', spare: 26_000_000, shortBy: 0, protect: null });
  html = renderToStaticMarkup(React.createElement(Answer, { answer }));
  assert.match(html, /VND 26,000,000<\/span><span class="scope-line base">to spare/);
  assert.doesNotMatch(html, /Historical savings comparison|Compare with gold and cash/);
});

test('short answer shows holding amounts, could sell now, duplicate short mints and hides savings comparison', () => {
  const Answer = answerComponent();
  const answer = structuredClone(example);
  answer.inputs.bill = 3000000;
  answer.holdings = [
    { mint: 'So11111111111111111111111111111111111111112', symbol: 'SOL', name: 'Solana', amount: 16.8446, valueLocal: 2281426, couldSellLocal: 2281426, impactPct: 0, counted: true, reason: null, worstRatio: 0.55 },
    { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', name: 'Bonk', amount: 1250000, valueLocal: 22000, couldSellLocal: 21500, impactPct: 0, counted: true, reason: null, worstRatio: 0.57 },
    { mint: '7xK2aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa9pQw', symbol: 'ABR', name: 'ABR', amount: 12400, valueLocal: 826018, couldSellLocal: 410000, impactPct: 50, counted: false, reason: 'new: under 30 days of prices, counted as zero', worstRatio: null },
    { mint: 'AbCdbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbwXyZ', symbol: 'ABR', name: 'ABR', amount: 5200, valueLocal: 289763, couldSellLocal: 0, impactPct: null, counted: false, reason: 'new: under 30 days of prices, counted as zero', worstRatio: null },
  ];
  answer.protect.after = { verdict: 'short', worstStretch: 1984431.65, shortBy: 1015568.35, spare: 0 };
  answer.protect.limitReason = 'All your SOL, keeping 0.02 for fees, gets you to ARS 1,984,431. The rest of the gap sits in other tokens; you can sell some of them yourself.';

  const html = renderToStaticMarkup(React.createElement(Answer, { answer, mode: 'sample' }));
  assert.match(html, />16\.84 SOL</);
  assert.match(html, />1,250,000 BONK</);
  assert.match(html, /could sell now ARS 2,281,426/);
  assert.match(html, /could sell now ARS 21,500/);
  assert.match(html, /could sell now ARS 410,000/);
  assert.match(html, /could sell now ARS 0/);
  assert.match(html, /class="meta code token-sub">7xK2…9pQw<\/span>/);
  assert.match(html, /class="meta code token-sub">AbCd…wXyZ<\/span>/);
  assert.doesNotMatch(html, /So11…1112/);
  assert.match(html, /new: under 30 days of prices, counted as zero/);
  assert.match(html, /gets you to ARS 1,984,432\./);
  assert.doesNotMatch(html, /1,984,431/);
  assert.match(html, /To sell other tokens, use the swap screen in your wallet app\./);
  assert.doesNotMatch(html, /Money beyond the bill/);
});

test('covered answer explains currency changes and offers secondary check-in tools after details', () => {
  const Answer = answerComponent();
  const answer = structuredClone(example);
  Object.assign(answer, { verdict: 'covered', spare: 6560, shortBy: 0, protect: null });
  answer.inputs.currency = 'PHP';
  const html = renderToStaticMarkup(React.createElement(Answer, { answer, mode: 'wallet' }));
  assert.match(html, /<p class="sec">Bill covered<\/p>/);
  assert.match(html, /class="pri spare-line"/);
  assert.match(html, /Counted: 0\.05% to turn crypto into PHP, half the buy-sell gap on Binance \(0\.05%\)\./);
  const nextCheck = html.match(/<section class="action-block card" aria-label="Next check">.*?<\/section>/)?.[0];
  assert.match(nextCheck, /class="base">Nothing to do now\. Check again next week\./);
  assert.match(html, /Not counted here: a drop worse than last year&#x27;s, or USDC being frozen by its issuer\./);
  assert.match(html, /class="[^"]*\bbtn-secondary"[^>]*>Copy check-in link/);
  assert.match(html, /class="[^"]*\bbtn-secondary"[^>]*>Add a weekly reminder to my calendar/);
  assert.ok(html.indexOf('aria-label="Next check"') < html.indexOf('aria-label="Bill coverage scale"'));
  assert.equal(html.split('USDC is a digital US dollar: its changes here are the dollar against the Philippine peso.').length - 1, 1);
  assert.match(html, /<details class="section" aria-label="Historical savings comparison"><summary class="base section-title">Compare with gold and cash<\/summary>/);
  assert.doesNotMatch(html, /<details[^>]*\bopen\b/);
  assert.match(html, /Money beyond the bill, for comparison only, not a suggestion\. PAXG is a token backed by gold\. History, not a forecast\./);
  assert.match(html, /Worst 30 days of the past year/);
  assert.match(html, /History, not a forecast\. Not financial advice\./);
  assert.match(html, /Data provided by CoinGecko/);
  assert.match(html, /On-chain data provided by GeckoTerminal/);
});

test('method leads with Limits and explains the numbers without the walkthrough jargon', () => {
  const Method = load('method/page.jsx', { 'next/link': 'a', '../_components/BackToCheckLink.jsx': () => null, '../_components/Footer.jsx': load('_components/Footer.jsx') });
  const html = renderToStaticMarkup(React.createElement(Method));
  assert.ok(html.indexOf('>Limits</h2>') < html.indexOf('>How each number is made</h2>'));
  assert.doesNotMatch(html, /ExactOut|RPC|joint replay|clamped|P2P|unsigned transactions/);
  assert.match(html, /Wallet balances, token prices/);
  assert.match(html, /Nothing moves unless you approve the swap in your wallet\./);
  assert.match(html, /Jupiter, a Solana swap service, finds the swap price\./);
  assert.match(html, /Jupiter what selling each token&#x27;s full movable amount into USDC would bring/);
  assert.match(html, /half a year \(183 days\) of on-chain daily prices/);
  assert.match(html, /CoinGecko&#x27;s overall rate/);
  assert.doesNotMatch(html, /reference currency rate/);
  assert.match(html, /every stretch of the length used in your check in the past 365 days with your bill\. All your holdings follow the same dates\./);
  assert.match(html, /Overlapping short stretches are grouped into one drop, including starts a few days apart\. A drop shows in real prices when at least one of its stretches uses no stand-in; the answer says how many do\. History, not a forecast\./);
  assert.match(html, /its own worst change of the year stands in for that stretch/);
  assert.match(html, /half the middle buy-sell gap of the exchanges behind the rate, plus your own exchange fee if you set it on the answer/);
});

test('sample timestamp stays absolute through mount and own checks keep local time', () => {
  const props = { asOf: '2026-12-02T16:21:00Z', sample: true };
  const server = mountable('_components/LocalAsOf.jsx', props);
  const client = mountable('_components/LocalAsOf.jsx', props, {}, browser);
  assert.equal(server.html(), client.html());
  assert.match(client.html(), /Sample prices from 2 Dec 2026 · 16:21 UTC/);
  client.mount();
  assert.equal(server.html(), client.html());
  const html = renderToStaticMarkup(React.createElement(answerComponent(), { answer: example }));
  assert.match(html, /Sample prices from/);
});

test('due window pills set the date 7, 14, 21 or 30 days out, start on 21 and hide past the last date', () => {
  const ui = mountable('check/CheckForm.jsx', formProps, formImports);
  const pick = label => ui.find(node => isButton(node) && node.props.children === label);
  const due = () => ui.find(node => node.props?.id === 'field-due').props.value;
  assert.deepEqual(ui.all(node => node.props?.className === 'cf-pill').map(node => node.props['aria-label']), ['In 7 days', 'In 14 days', 'In 21 days', 'In 30 days']);
  assert.equal(due(), '2026-12-23');
  for (const label of ['7d', '14d', '30d']) assert.equal(pick(label).props['aria-pressed'], false, label);
  assert.equal(pick('21d').props['aria-pressed'], true);
  pick('14d').props.onClick();
  assert.equal(due(), '2026-12-16');
  assert.equal(pick('14d').props['aria-pressed'], true);
  assert.equal(pick('21d').props['aria-pressed'], false);
  pick('30d').props.onClick();
  assert.equal(due(), '2027-01-01');

  // The exact date sits under Options, closed while a pill is chosen and open for any other date.
  const options = () => ui.find(node => node.props?.className === 'cf-options');
  const panel = () => ui.find(node => node.props?.id === 'cf-options-panel');
  assert.equal(options().props['aria-expanded'], false);
  assert.equal(panel().props.hidden, true);
  options().props.onClick();
  assert.equal(panel().props.hidden, false);
  const custom = mountable('check/CheckForm.jsx', { ...formProps, initial: { dueDate: '2027-03-01' } }, formImports);
  assert.equal(custom.find(node => node.props?.id === 'cf-options-panel').props.hidden, false);
  const broken = mountable('check/CheckForm.jsx', { ...formProps, initial: { dueDate: '2026-12-23' }, errors: { dueDate: 'Enter a valid due date.' } }, formImports);
  assert.equal(broken.find(node => node.props?.id === 'cf-options-panel').props.hidden, false);

  const short = mountable('check/CheckForm.jsx', { ...formProps, maxDate: '2026-12-20' }, formImports);
  assert.ok(short.find(node => isButton(node) && node.props.children === '14d'));
  assert.equal(short.find(node => isButton(node) && node.props.children === '21d'), undefined);
  assert.equal(short.find(node => node.props?.id === 'field-due').props.value, '');
});

test('due date hint appears after mount and follows date edits without changing hydration HTML', () => {
  const props = { ...formProps, initial: { dueDate: '2026-12-23' } };
  const globals = { ...browser, Date: class extends Date { static now() { return Date.parse('2026-12-02T23:59:59Z'); } } };
  const server = mountable('check/CheckForm.jsx', props, formImports);
  const client = mountable('check/CheckForm.jsx', props, formImports, globals);
  assert.equal(server.html(), client.html());
  assert.doesNotMatch(client.html(), /21 days away/);
  client.mount();
  assert.match(client.html(), /23 Dec 2026 · 21 days away/);
  assert.equal(client.find(node => node.props?.id === 'field-due').props['aria-describedby'], 'due-date-hint');
  client.find(node => node.props?.id === 'field-due').props.onChange({ target: { value: '2026-12-03' } });
  assert.match(client.html(), /3 Dec 2026 · 1 day away/);
  client.find(node => node.props?.id === 'field-due').props.onChange({ target: { value: '' } });
  assert.doesNotMatch(client.html(), /days? away/);
});

test('method return link reads last-check storage only after mount and handles absent storage', () => {
  const path = '/check?c=PHP&b=15000&d=2026-12-30&w=11111111111111111111111111111111';
  for (const savedPath of [path, '']) {
    let reads = 0;
    const imports = { 'next/link': 'a', '../../lib/client/last-check.mjs': { ...lastCheck, readLastCheckPath: () => { reads++; return savedPath; } } };
    const server = mountable('_components/BackToCheckLink.jsx', {}, imports);
    const client = mountable('_components/BackToCheckLink.jsx', {}, imports, browser);
    assert.equal(server.html(), client.html());
    assert.equal(reads, 0);
    client.mount();
    assert.equal(reads, 1);
    if (savedPath) assert.equal(client.html(), `<a href="${path.replaceAll('&', '&amp;')}">Back to my check</a>`);
    else assert.equal(client.html(), '');
  }
  const Method = load('method/page.jsx', { 'next/link': 'a', '../_components/BackToCheckLink.jsx': () => React.createElement('a', { href: path }, 'Back to my check'), '../_components/Footer.jsx': () => null });
  assert.match(renderToStaticMarkup(React.createElement(Method)), /Back to my check/);
});

test('covered EUR answer names EURC risk and does not repeat savings explanations', () => {
  const answer = structuredClone(example);
  Object.assign(answer, { verdict: 'covered', spare: 500, shortBy: 0, protect: null });
  answer.inputs.currency = 'EUR';
  answer.holdings = [];
  const html = renderToStaticMarkup(React.createElement(answerComponent(), { answer, mode: 'wallet' }));
  assert.match(html, /or EURC being frozen by its issuer\./);
  assert.equal(html.split('USDC is a digital US dollar:').length - 1, 1);
});

test('all non-small zero-count reasons retain emphasis without yellow in desktop and phone holdings', () => {
  const answer = structuredClone(example);
  answer.inputs.bill = 3000000;
  answer.holdings = [
    { mint: 'one', symbol: 'USFF', counted: false, couldSellLocal: 0.6, reason: 'no market to sell into: counted as zero' },
    { mint: 'two', symbol: 'TINY', counted: false, couldSellLocal: 0.6, reason: 'small: not checked' },
  ];
  const html = renderToStaticMarkup(React.createElement(answerComponent(), { answer }));
  assert.match(html, /class="cell-wrap bad">no market to sell into: counted as zero/);
  assert.match(html, /class="bad holding-note">no market to sell into: counted as zero/);
  assert.match(html, /class="cell-wrap">small: not checked/);
  assert.match(html, /class="holding-note">small: not checked/);
});

test('legend shapes and manual-link wrapping follow the existing design tokens', () => {
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  const rule = name => css.match(new RegExp(`\\.${name} \\{([^}]+)\\}`))?.[1] || '';
  assert.match(rule('strip-tick'), /width: 8px;[\s\S]*height: 2px;/);
  assert.match(rule('strip-tick-muted'), /width: 1px;[\s\S]*height: 12px;/);
  assert.match(rule('link-tool-manual'), /width: 100%/);
  assert.match(rule('link-tool-manual'), /flex-basis: 100%/);
  assert.match(rule('copy-link-url'), /white-space: normal/);
  assert.match(rule('copy-link-url'), /overflow-wrap: anywhere/);
});

test('filled history cells keep the short colour at half height and explain the latest measured start in meta text', () => {
  const Answer=answerComponent();
  const answer=structuredClone(example);
  Object.assign(answer.funnel,{shortStretches:1,windowsChecked:344,shortMap:'1'+'0'.repeat(343),fillMap:'1'.repeat(182)+'0'.repeat(162),filledStretches:182,
    firstStart:'2025-12-05',lastStart:'2026-11-13'});
  answer.holdings[0].historyFrom='2026-06-05';
  const html=renderToStaticMarkup(React.createElement(Answer,{answer}));
  // Runs: one short filled stretch, 181 covered filled ones (half height), then 162 measured ones (full height).
  assert.match(html,/<rect x="0" y="1" width="1" height="1" class="short-stretch"><\/rect><rect x="1" y="1" width="181" height="1"><\/rect><rect x="182" y="0" width="162" height="2"><\/rect>/);
  assert.match(html,/class="meta stretch-strip-caption">Before 5 Jun 2026: SOL has no CoinGecko prices yet, so its own worst 21 days stand in\./);
  const css=readFileSync(new URL('../app/globals.css',import.meta.url),'utf8');
  assert.match(css,/\.stretch-strip rect\.short-stretch\s*\{[^}]*fill: var\(--ink\);/);
});

test('the worked example opens on the first sample answer with the measured study card under the Protect action', () => {
  const headline = serverCheck.getHeadline();
  const samples = serverCheck.getSamples();
  const lines = headlineUi.headlineLines(headline);
  const esc = text => text.replace(/'/g, '&#x27;').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const Answer = answerComponent();
  const html = renderToStaticMarkup(React.createElement(Answer, { answer: samples[0], mode: 'sample', samples, study: headline }));

  assert.match(html, new RegExp(`January 2026 replay, measured ${esc(format.formatFullDate(headline._meta.date))}`));
  assert.match(html, new RegExp(`<p class="sec study-key">${esc(lines.key)}</p><p class="base">${esc(lines.lead)}</p>`));
  assert.match(lines.lead, /wallets trading on Solana's busiest pools/);
  assert.match(html, /<section class="study-card card"[^>]*>.*href="\/method#real-wallets">How we measured<\/a>/);
  const protectAt = html.indexOf('aria-label="Protect action"');
  const studyAt = html.indexOf('class="study-card card"');
  assert.ok(protectAt > 0 && studyAt > protectAt, 'the study card sits under the Protect action');
  assert.ok(studyAt < html.indexOf('aria-label="Check details"'), 'and above the check details');

  // Sample pills: the open one is marked, the others link; "Check my own wallet" is a button-styled link.
  assert.match(html, new RegExp(`<span[^>]*class="[^"]*\\bsample-active\\b[^"]*"[^>]*aria-current="page"[^>]*>${samples[0].inputs.currency}</span>`));
  for (const sample of samples.slice(1)) {
    assert.match(html, new RegExp(`href="/example\\?s=${sample.inputs.sampleId}"[^>]*>${sample.inputs.currency}</a>`));
  }
  assert.match(html, /class="[^"]*own-wallet-link"[^>]*>Check my own wallet<\/a>/);
  assert.match(html, /History, not a forecast\. Not financial advice\./);
  assert.match(html, /Data provided by CoinGecko/);
  assert.match(html, /On-chain data provided by GeckoTerminal/);

  // Without a measured headline the example stands alone; own-wallet answers never show the study card.
  const alone = renderToStaticMarkup(React.createElement(Answer, { answer: samples[0], mode: 'sample', samples, study: null }));
  assert.doesNotMatch(alone, /study-card|How we measured/);
  const own = structuredClone(samples[0]);
  own.inputs.wallet = ACCOUNT;
  const ownHtml = renderToStaticMarkup(React.createElement(Answer, { answer: own, mode: 'wallet', checkedWallet: ACCOUNT, study: headline }));
  assert.doesNotMatch(ownHtml, /study-card/);
});

test('home page opens the stone stage on the first example with every example wave, the real-wallet cohort and the mainnet proof; /?s=php opens on PHP', async () => {
  const HomePage = load('page.jsx', {
    '../lib/server/check.mjs': serverCheck,
    '../lib/server/swap-proof.mjs': { getSwapProof },
    'next/navigation': { redirect: path => { throw new Error(`redirect ${path}`); } },
    './_components/StudioBar.jsx': ({ current }) => React.createElement('header', { 'data-bar': current }),
    './_components/HomeHero.jsx': ({ samples, initialId, waves, cohort, proof }) =>
      React.createElement('section', { 'data-hero': initialId, 'data-samples': samples.length,
        'data-waves': Object.entries(waves).map(([id, w]) => `${id}:${w.window}:${w.values.length}:${w.after ? 'after' : 'none'}`).join(' '),
        'data-kept': cohort?._meta?.walletsKept, 'data-slot': proof?.slot }),
    './_components/HomeStory.jsx': ({ cohort, proof }) => React.createElement('div', { 'data-story': `${cohort?._meta?.walletsKept}:${proof?.slot}` }),
    './_components/HomeClose.jsx': () => React.createElement('div', { 'data-close': 'faq' }),
    './_components/Footer.jsx': () => React.createElement('footer', null),
  });
  const samples = serverCheck.getSamples();
  const kept = serverCheck.getCohort()._meta.walletsKept;
  const slot = getSwapProof().slot;
  const waves = samples.map(s => { const w = serverCheck.getStretchWave(s.inputs.sampleId); return `${s.inputs.sampleId}:${w.window}:${w.values.length}:after`; }).join(' ');
  const homeHtml = renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({}) }));
  // The studio bar, then the stage (each example's stress wave, the cohort, the swap), the story, the close and the footer.
  assert.equal(homeHtml, `<header data-bar="home"></header><main class="studio-main"><section data-hero="${samples[0].inputs.sampleId}" data-samples="3" data-waves="${waves}" data-kept="${kept}" data-slot="${slot}"></section><div data-story="${kept}:${slot}"></div><div data-close="faq"></div></main><footer></footer>`);
  // The worked example in full lives at /example; the home page no longer embeds it.
  assert.doesNotMatch(homeHtml, /home-below|data-embedded/);
  const sampleHtml = renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({ s: 'php' }) }));
  assert.match(sampleHtml, /data-hero="php"/);
  assert.match(renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({ s: 'nope' }) })), new RegExp(`data-hero="${samples[0].inputs.sampleId}"`));
});

test('the home wave is every stretch of each example as built: its short count, worst and map match the published answer, before and after the swap', () => {
  for (const answer of serverCheck.getSamples()) {
    const wave = serverCheck.getStretchWave(answer.inputs.sampleId);
    const { funnel, protect } = answer;
    assert.equal(wave.window, answer.inputs.window);
    assert.equal(wave.bill, answer.inputs.bill);
    assert.equal(wave.currency, answer.inputs.currency);
    assert.equal(wave.values.length, funnel.windowsChecked);
    const map = values => values.map(v => (v < wave.bill ? '1' : '0')).join('');
    assert.equal(map(wave.values), funnel.shortMap);
    assert.equal(wave.values.filter(v => v < wave.bill).length, funnel.shortStretches);
    assert.ok(Math.abs(Math.min(...wave.values) - funnel.worstStretch) <= 0.01);
    assert.equal(map(wave.after), protect.after.shortMap);
    assert.equal(wave.after.filter(v => v < wave.bill).length, protect.after.shortStretches);
    assert.ok(Math.abs(Math.min(...wave.after) - protect.after.worstStretch) <= 0.01);
  }
  assert.equal(serverCheck.getStretchWave('none'), null);
});

const heroImports = { 'next/link': ({ scroll, prefetch, ...props }) => React.createElement('a', props) };
const heroGlobals = { window: { matchMedia: () => ({ matches: true }) }, performance: { now: () => 0 }, requestAnimationFrame: () => 0, cancelAnimationFrame() {} };
function hero(id = 'ars') {
  const samples = serverCheck.getSamples();
  const answer = samples.find(s => s.inputs.sampleId === id);
  const waves = Object.fromEntries(samples.map(s => [s.inputs.sampleId, serverCheck.getStretchWave(s.inputs.sampleId)]));
  const view = mountable('_components/HomeHero.jsx', { samples, initialId: id, waves, cohort: serverCheck.getCohort(), proof: getSwapProof() }, heroImports, heroGlobals);
  const settle = () => { view.render(); view.mount(); };
  const toggle = () => view.find(n => /sr-toggle/.test(n.props?.className || ''));
  return { samples, answer, wave: waves[id], view, settle, toggle, text: () => textOf(view.render()) };
}
const swapText = answer => {
  const p = answer.protect;
  const from = p.fromSymbol === 'SOL' ? format.formatTokenAmount(p.inputEstimate, 'SOL') : format.formatCompactToken(p.inputEstimate, p.fromSymbol);
  return `One swap: ${from} ${p.fromSymbol} → ${format.formatTokenAmount(Number(p.outAmount), p.target)} ${p.target}`;
};

test('home stage: the example wave counts its short stretches on the built window and lifts to the after series on Preview after 1 swap', () => {
  const { answer, wave, view, settle, toggle } = hero('try');
  assert.match(view.html(), /<div class="wave-fig is-compact">/);
  assert.match(view.html(), new RegExp(`SHORT IN ${answer.funnel.shortStretches} OF ${wave.values.length} · 14-DAY STRETCHES`));
  assert.match(view.html(), /<span class="wave-beam mono"[^>]*>BILL TRY 12,000<\/span>/);
  // The compact wave drops the reading line and the hint badge; the stretch scan beside it counts the same map.
  assert.doesNotMatch(view.html(), /wave-read|SCRUB · CLICK TO RIPPLE/);
  assert.match(view.html(), new RegExp(`Replaying ${wave.values.length} stretches`));
  toggle().props.onClick();
  settle();
  assert.match(view.html(), /<div class="wave-fig is-after is-compact">/);
  assert.match(view.html(), /SHORT IN NONE OF 351 · 14-DAY STRETCHES/);
  assert.match(view.html(), /Short after the swap<\/dt><dd>none<\/dd>/);
});

test('every screen says at the point of use whether it shows a seeded example or a live on-chain check', async () => {
  const Answer = answerComponent();
  const samples = serverCheck.getSamples();
  const seeded = renderToStaticMarkup(React.createElement(Answer, { answer: samples[0], mode: 'sample', samples }));
  assert.match(seeded, /<section class="result-strip" aria-label="This check"><span class="seed-pill mono">Seeded example<\/span>/);
  assert.doesNotMatch(seeded, /Read live from Solana/);
  const own = structuredClone(example);
  own.inputs.wallet = ACCOUNT;
  const live = renderToStaticMarkup(React.createElement(Answer, { answer: own, mode: 'wallet', checkedWallet: ACCOUNT }));
  assert.match(live, /<section class="result-strip" aria-label="This check"><span class="live-pill mono">Read live from Solana · nothing signed<\/span>/);
  assert.doesNotMatch(live, /Seeded example/);
  const Check = load('check/page.jsx', {
    'next/link': ({ prefetch, ...props }) => React.createElement('a', props), '../_components/Footer.jsx': () => null,
    '../_components/AnswerView.jsx': () => null, '../_components/CheckResultShell.jsx': () => null, './CheckForm.jsx': () => null,
  });
  const form = renderToStaticMarkup(await Check({ searchParams: Promise.resolve({}) }));
  assert.match(form, /<section class="check-strip"[^>]*><p class="ticker check-pill"><span>Read-only Solana wallet check:<\/span><span class="ticker-v">nothing to sign<\/span><\/p>/);
  assert.doesNotMatch(form, /Live on-chain check/);
  assert.match(form, /<span class="seed-pill">Seeded example<\/span><a href="\/example\?s=ars">ARS<\/a>/);
  // The home stage names its card as the seeded example and offers the seeded examples under the field.
  const { view } = hero();
  assert.match(view.html(), /<span class="card-k">Live seeded wallet replay<\/span>/);
  assert.match(view.html(), /Or try a seeded example:/);
  assert.match(view.html(), /Read-only · nothing to sign/);
});

test('home hero opens on exactly the first example answer: the cohort ticker, the question, the one field, the holdings, the short figure and the swap', () => {
  const { answer, view, text } = hero();
  const html = view.html();
  const c = answer.inputs.currency;
  const cohort = serverCheck.getCohort();
  // The measured finding as the one-line ticker, read from data/cohort.json.
  assert.match(html, new RegExp(`<span>Real Solana wallets short at ${cohort._meta.holdingsToBill}× buffer:</span><span class="ticker-v"><b>${cohort.USD.pctShort.toFixed(1)}%</b><i aria-hidden="true"></i>${cohort._meta.walletsKept.toLocaleString('en-US')} wallets tested</span>`));
  assert.match(html, /<h1 class="hero-title" id="hero-title"[^>]*><span>Will your crypto pay the bill\?<\/span> <span>Know before it drops\.<\/span><\/h1>/);
  // The one field is a plain GET form straight into /check.
  assert.match(html, /<form class="action-bar" action="\/check" method="get"><label class="sr-only" for="hero-wallet">Solana wallet address<\/label><input id="hero-wallet" class="action-input"[^>]* placeholder="Paste a Solana wallet address…" name="wallet"/);
  for (const s of serverCheck.getSamples()) assert.match(html, new RegExp(`<a href="/example\\?s=${s.inputs.sampleId}">${s.inputs.currency}</a>`));
  // Amounts of a million or more in short form.
  assert.match(html, /<ul class="sr-holdings" aria-label="Holdings"><li><b>6M<\/b><span>HUAHUA<\/span><\/li><li><b>1\.5<\/b><span>SOL<\/span><\/li><li><b>60<\/b><span>USDC<\/span><\/li><\/ul>/);
  assert.ok(text().includes(`Bill ${format.formatMoney(answer.inputs.bill, c)} · due in ${answer.inputs.window} days · ${answer.funnel.windowsChecked} stretches replayed`));
  assert.ok(text().includes(`${format.formatMoney(answer.shortBy, c)} short`));
  assert.ok(text().includes(swapText(answer)));
  assert.ok(text().includes('History, not a forecast. Not financial advice.'));
  assert.doesNotMatch(text(), /\b(safe|guaranteed?|count on)\b/i);
  assert.match(html, /<p class="prices-from meta"><a href="https:\/\/www\.coingecko\.com\/en\/api"[^>]*>Data provided by CoinGecko<\/a>/);
  // The mainnet swap beside it links down to its proof; the telemetry strip reads the same files.
  const proof = getSwapProof();
  assert.match(html, /<a href="#swap-proof" class="float-card stage-proof"/);
  assert.match(html, new RegExp(`Finalized slot</dt><dd>${proof.slot.toLocaleString('en-US')}</dd>`));
  for (const figure of [cohort._meta.walletsKept.toLocaleString('en-US'), '44', String(answer.funnel.windowsChecked), `Slot ${proof.slot.toLocaleString('en-US')}`, '0% non-custodial']) {
    assert.match(html, new RegExp(`<span class="sr-only">${figure}</span>`), figure);
  }
});

test('home hero: one tap previews the proposed swap on the same year with the bill fixed, and a second tap undoes it', () => {
  for (const id of ['ars', 'php']) {
    const { answer, view, settle, toggle, text } = hero(id);
    const c = answer.inputs.currency, after = answer.protect.after;
    assert.equal(toggle().props['aria-pressed'], false);
    assert.match(textOf(toggle()), /^Preview after 1 swap/);
    assert.doesNotMatch(view.html(), /Apply this swap/);
    toggle().props.onClick();
    settle();
    assert.equal(toggle().props['aria-pressed'], true);
    assert.equal(textOf(toggle()), 'Back to as it is');
    // The bill row does not move; only the verdict does.
    assert.ok(text().includes(`Bill ${format.formatMoney(answer.inputs.bill, c)}`));
    assert.ok(text().includes(after.verdict === 'covered' ? `Covered ${format.formatMoney(after.spare, c)} to spare` : `${format.formatMoney(after.shortBy, c)} short`));
    toggle().props.onClick();
    settle();
    assert.ok(text().includes(`${format.formatMoney(answer.shortBy, c)} short`));
    assert.match(textOf(toggle()), /^Preview after 1 swap/);
  }
});

test('home hero: the currency switch opens each example with its own bill, verdict and swap, and resets the preview', () => {
  const { samples, view, settle, toggle, text } = hero('ars');
  toggle().props.onClick();
  settle();
  for (const s of samples) {
    view.find(n => isButton(n) && n.props?.['aria-pressed'] !== undefined && n.props.children === s.inputs.currency).props.onClick();
    settle();
    const c = s.inputs.currency;
    assert.equal(view.find(n => isButton(n) && n.props?.['aria-pressed'] === true && n.props.children === c).props.children, c);
    assert.equal(toggle().props['aria-pressed'], false, `${c} opens as it is`);
    assert.ok(text().includes(`Bill ${format.formatMoney(s.inputs.bill, c)} · due in ${s.inputs.window} days`));
    assert.ok(text().includes(`${format.formatMoney(s.shortBy, c)} short`));
    assert.ok(text().includes(swapText(s)));
  }
});

test('answer display stamps the bill card with Bill, Due, and Paid from rows above the verdict and strip', () => {
  const Answer = answerComponent();
  const walletAnswer = structuredClone(example);
  walletAnswer.inputs.wallet = ACCOUNT;
  Object.assign(walletAnswer.funnel, {
    shortStretches: 1,
    windowsChecked: 344,
    shortMap: '1' + '0'.repeat(343),
    firstStart: '2025-12-05',
    lastStart: '2026-11-13',
  });
  const html = renderToStaticMarkup(React.createElement(Answer, { answer: walletAnswer, mode: 'wallet', checkedWallet: ACCOUNT }));

  assert.match(html, /<section class="bill-card hero-metric" aria-label="Coverage verdict">/);
  assert.match(html, /<dt class="meta">Bill<\/dt><dd class="base bill-summary-val">ARS 450,000<\/dd>/);
  assert.match(html, /<dt class="meta">Due<\/dt><dd class="base bill-summary-val">23 Dec<\/dd>/);
  assert.match(html, new RegExp(`<dt class="meta">Paid from</dt><dd class="base bill-summary-val"><span class="code">${base58.shortHash(ACCOUNT, 6, 6)}</span></dd>`));
  assert.ok(html.indexOf('<dl class="bill-summary">') < html.indexOf('<div class="bill-stamp">'));
  assert.ok(html.indexOf('<div class="bill-stamp">') < html.indexOf('role="img"'));
  assert.ok(html.indexOf('class="stretch-strip"') > html.indexOf('aria-label="Value steps"'), 'Legacy answers keep the year strip in details');

  // Sample mode shows example holdings in Paid from and compact switcher bar above the card.
  const sampleHtml = renderToStaticMarkup(React.createElement(Answer, {
    answer: example,
    mode: 'sample',
    samples: serverCheck.getSamples(),
  }));
  assert.match(sampleHtml, /Paid from<\/dt><dd class="base bill-summary-val"><span>Example: 3\.5 SOL, 250 JUP, 60 USDC<\/span><\/dd>/);
  assert.match(sampleHtml, /Examples:/);
});

test('method Real wallets section reads JSON dynamically including optional _meta.dropped and handles null cohort', () => {
  const realCohort = serverCheck.getCohort();
  const realMeta = realCohort._meta;
  const MethodReal = load('method/page.jsx', {
    'next/link': 'a',
    '../_components/BackToCheckLink.jsx': () => null,
    '../_components/Footer.jsx': load('_components/Footer.jsx'),
  });
  const html = renderToStaticMarkup(React.createElement(MethodReal));
  assert.match(html, /id="real-wallets"/);
  assert.match(html, />Real wallets<\/h2>/);
  const n = v => v.toLocaleString('en-US');
  assert.ok(html.includes(cohortUi.cohortPoolSource(realMeta)));
  assert.match(html, /anomalous were left out/);
  assert.match(html, new RegExp(`traded ${realMeta.filters.maximumTradesPerAddress + 1} or more times`));
  assert.match(html, new RegExp(`kept ${n(realMeta.walletsKept)} wallets`));
  assert.match(html, /\$100 to \$25,000/);
  assert.match(html, /90% of their sale value/);
  assert.match(html, /30 or more days of CoinGecko prices/);
  assert.match(html, new RegExp(`held ${realMeta.holdingsToBill} times over`));
  assert.match(html, /pool-reserve estimate, without Jupiter quotes/);
  assert.match(html, /wallet addresses are not published/);
  assert.match(html, /not all Solana users\. History, not a forecast\./);
  // The hero is the scaled cohort's dollar row; the bars beside it are labelled as the January 2026 study.
  const usd = realCohort.USD;
  assert.match(html, new RegExp(`<h1 class="method-figure"><span class="pri">${n(usd.walletsShort)} <span class="of">of ${n(usd.walletsChecked)}</span></span></h1>`));
  assert.match(html, new RegExp(`${Math.round(usd.pctShort)}% of ${n(realMeta.walletsKept)} real wallets trading on ${n(realMeta.poolsUsed)} busy Solana pools would have come up short if the past year&#x27;s worst ${realMeta.windowDays} days came back\\.`));
  assert.match(html, /<p class="meta method-card-k">January 2026 study · \d+ wallets, Jupiter sale prices<\/p>/);
  // One row per measured currency, and the run's budget stop and rebuild command in the open.
  for (const code of ['ARS', 'TRY', 'PHP', 'NGN', 'USD', 'EUR']) assert.match(html, new RegExp(`<tr><td>${code}</td><td class="num">${n(realCohort[code].sensitivity.find(e => e.holdingsToBill === 2).walletsShort)}</td><td class="num">${n(realCohort[code].walletsShort)}</td>`));
  if (realMeta.stoppedForBudget) assert.match(html, new RegExp(`stopped at its budget of ${n(realMeta.callBudget)} data requests, with ${n(realMeta.walletsKept)} of the ${n(realMeta.filters.requestedWallets)} wallets it asked for`));
  const rebuild = cohortUi.cohortRebuildCommand(realMeta);
  assert.ok(html.includes(`<code>${rebuild}</code>`));
  assert.match(rebuild, new RegExp(`^node scripts/build-cohort\\.mjs --wallets ${realMeta.filters.requestedWallets} --candidates ${realMeta.filters.maximumCandidates} --pools ${realMeta.poolsUsed} --pages \\d+( --discovery wide)?( --min-trade-usd \\d+)?( --budget \\d+)? --seed ${realMeta.seed}$`));

  // Synthetic cohort with _meta.dropped (150-wallet rerun shape) renders all dropped counts.
  const withDropped = structuredClone(realCohort);
  withDropped._meta.walletsKept = 150;
  withDropped._meta.dropped = { underMinimum: 41, overMaximum: 12, shortHistory: 89 };
  const MethodDropped = load('method/page.jsx', {
    'next/link': 'a',
    '../../lib/server/check.mjs': { ...serverCheck, getCohort: () => withDropped },
    '../_components/BackToCheckLink.jsx': () => null,
    '../_components/Footer.jsx': () => null,
  });
  const droppedHtml = renderToStaticMarkup(React.createElement(MethodDropped));
  assert.match(droppedHtml, /kept 150 wallets/);
  assert.match(droppedHtml, /41 under \$100, 12 over \$25,000, and 89 without enough price history/);

  // Null cohort hides the Real wallets section cleanly.
  const MethodNone = load('method/page.jsx', {
    'next/link': 'a',
    '../../lib/server/check.mjs': { ...serverCheck, getCohort: () => null },
    '../_components/BackToCheckLink.jsx': () => null,
    '../_components/Footer.jsx': () => null,
  });
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(MethodNone)), /id="real-wallets"/);
});

test('layout CSS sets the stone system: white paper, warm stone panels on hairlines, rounded cards, one light theme, one signal colour', () => {
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.match(css, /\.shell\s*\{[^}]*overflow-wrap: anywhere;/);
  assert.match(css, /\.bill-card\s*\{[^}]*border: 1px solid var\(--hair\);/);
  assert.match(css, /\.bill-card\s*\{[^}]*border-radius: var\(--r-card\);/);
  // The page itself is flat white paper: no grain or gradient behind the text (the dot grid sits on the hero and panels).
  assert.doesNotMatch(css, /^html,\s*body\s*\{[^}]*(?:background-image|gradient)/m);
  const root = /:root\s*\{([^}]*)\}/.exec(css)[1];
  // White, warm stone, obsidian ink and slate, with cobalt and emerald as the two hues and brick for a shortfall.
  const stone = { '--paper': '#ffffff', '--stone': '#f5f4f0', '--ink-0': '#141414', '--ink-dim': '#6b6e75', '--sky': '#0a68b8', '--green': '#0f9d76', '--coral': '#c9472b', '--dark': '#141414', '--primary': '#141414' };
  for (const [token, value] of Object.entries(stone)) assert.match(root, new RegExp(`${token}: ${value};`), token);
  for (const token of ['--background', '--foreground', '--card', '--primary', '--muted-foreground', '--border', '--destructive', '--signal']) {
    assert.match(root, new RegExp(`${token}: #[0-9a-f]{6};`, 'i'), token);
  }
  assert.doesNotMatch(css, /^\.dark\s*\{|^\.dark [.\w]/m, 'one light theme');
  assert.match(css, /--bg: var\(--background\);/);
  assert.match(css, /--ink: var\(--foreground\);/);
  assert.match(css, /--font-sans: var\(--font-inter\)/);
  assert.match(css, /\.btn-primary\s*\{[^}]*background: var\(--primary\);/);
  assert.equal((css.match(/color: var\(--signal\)/g) || []).length, 1, 'Only the short amount uses the signal colour');
  assert.doesNotMatch(css, /--accent: #f2ff66|#0A0C10|great-wave|--font-display|--bone|--saffron:|--indigo:|--font-atkinson/i, 'The lemon accent, the old canvas, the print and the studio palette are gone');
  // No yellow anywhere: no lemon or chartreuse hex and no yellow keyword, so black never meets yellow.
  assert.doesNotMatch(css, /#(?:f2ff66|e4f222|dfff1f|d7ff3a|e6ff4a|eab624|ffd400|ffeb3b|ffff00)\b|\byellow\b|chartreuse/i);
  // The home page's grid: a 24px micro-dot field behind the hero and inside the stage.
  assert.match(css, /radial-gradient\(circle at 1px 1px, [^)]*\)[^;]*;\s*background-size: 24px 24px/);
});

test('answer chart describes its values, bill and dates and omits itself for stored answers without a path', () => {
  const Answer = answerComponent();
  const answer = structuredClone(example);
  const { currency, bill, window: days } = answer.inputs;
  const f = answer.funnel;
  f.worstPath = Array.from({ length: days + 1 }, (_, i) => f.couldSellNow + (f.worstStretch - f.couldSellNow) * i / days);
  f.firstShortDay = 9;
  let html = renderToStaticMarkup(React.createElement(Answer, { answer }));
  const expected = `Wallet sale value from ${format.formatMoney(f.couldSellNow, currency)} to ${format.formatMoney(f.worstStretch, currency)}, against a bill of ${format.formatMoney(bill, currency)}, from ${format.formatFullDate(f.worstWindow.start)} to ${format.formatFullDate(f.worstWindow.end)}.`;
  assert.ok(html.includes(`role="img" aria-label="${expected}"`));
  assert.match(html, /style="stroke:var\(--ink\)" stroke-width="2"/);
  assert.match(html, /style="stroke:var\(--ink-2\)" stroke-width="1" stroke-dasharray="4 4"/);
  assert.ok(html.includes(`Below the bill from day 9 of ${days}`));
  assert.match(html, /class="chart-dot"/, 'Short chart marks where the line crosses the bill');
  f.firstShortDay = days;
  html = renderToStaticMarkup(React.createElement(Answer, { answer }));
  assert.ok(html.includes(`Below the bill on day ${days}, the due date`));
  f.firstShortDay = 0;
  html = renderToStaticMarkup(React.createElement(Answer, { answer }));
  assert.ok(html.includes('Below the bill from the start'));
  assert.doesNotMatch(html, /from day 0 of/);
  // A wallet that starts below the bill: the bill line sits near the top, so its label moves to the right end, off the start label.
  const savedPath = f.worstPath;
  f.worstPath = Array.from({ length: days + 1 }, (_, i) => bill * (0.7 - 0.1 * i / days));
  html = renderToStaticMarkup(React.createElement(Answer, { answer }));
  assert.match(html, /class="chart-bill chart-bill-end meta"/);
  f.worstPath = savedPath;
  f.firstShortDay = days;
  f.worstPathFilled = true;
  html = renderToStaticMarkup(React.createElement(Answer, { answer }));
  assert.match(html, /Some daily prices are estimated from the token&#x27;s own worst stretch\./);
  Object.assign(f, { fillMap: '1'.repeat(344), firstStart: '2025-12-05' });
  answer.holdings[0].historyFrom = '2026-06-05';
  const fillLine = format.formatHistoryFill(answer);
  html = renderToStaticMarkup(React.createElement(Answer, { answer }));
  assert.ok(fillLine.includes('Before 5 Jun 2026'));
  assert.equal(html.split(fillLine).length - 1, 1, 'Filled-history wording appears once under the hero chart');
  delete f.worstPath;
  html = renderToStaticMarkup(React.createElement(Answer, { answer }));
  assert.doesNotMatch(html, /class="worst-chart"|Below the bill (from|on) day/);

  f.worstPath = Array(days + 1).fill(bill + 100);
  f.firstShortDay = null; f.worstPathFilled = false;
  answer.verdict = 'covered'; answer.spare = 100; answer.protect = null;
  html = renderToStaticMarkup(React.createElement(Answer, { answer }));
  assert.match(html, /class="worst-chart"/);
  assert.doesNotMatch(html, /Below the bill (from|on) day|chart-dot/);
});

test('short answers have one Protect action, sample params prefill the form, and covered answers have none', async () => {
  const Answer = answerComponent();
  for (const mode of ['sample', 'wallet']) {
    const answer = structuredClone(example);
    const html = renderToStaticMarkup(React.createElement(Answer, { answer, mode, checkedWallet: ACCOUNT }));
    assert.equal((html.match(/class="[^"]*\bbtn-primary\b[^"]*"/g) || []).length, 1);
    assert.ok(html.includes(`>Protect ${format.formatMoney(answer.shortBy, answer.inputs.currency)}</`));
    assert.ok(html.indexOf('aria-label="Protect action"') < html.indexOf('aria-label="Check details"'));
    const headline = html.match(/<h1 class="headline-sentence">.*?<\/h1>/)[0];
    assert.match(headline, /short of your .* bill if the past year&#x27;s worst/);
    assert.doesNotMatch(headline, /fees|freeze|History|forecast|financial advice|CoinGecko/);
    const firstCard = html.match(/<section class="bill-card hero-metric".*?<\/section>/)[0];
    // The card that shows CoinGecko numbers carries the plain-text attribution; no logo images.
    assert.match(firstCard, /<p class="prices-from meta"><a href="https:\/\/www\.coingecko\.com\/en\/api"[^>]*>Data provided by CoinGecko<\/a><span aria-hidden="true"> · <\/span><a href="https:\/\/www\.geckoterminal\.com"[^>]*>GeckoTerminal<\/a><\/p>/);
    assert.doesNotMatch(firstCard, /<img/);
    assert.doesNotMatch(firstCard, /Before the fees/);
    assert.equal(html.split('History, not a forecast. Not financial advice.').length - 1, 1);
    if (mode === 'sample') {
      const path = html.match(/<a[^>]*\bbtn-primary\b[^>]*>/)[0].match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&');
      const url = new URL(path, 'https://covered.example');
      assert.equal(url.pathname, '/check');
      assert.equal(url.searchParams.get('b'), String(answer.inputs.bill));
      assert.equal(url.searchParams.get('c'), answer.inputs.currency);
      assert.equal(url.searchParams.get('d'), answer.inputs.dueDate);
      assert.equal(url.searchParams.has('w'), false);
      assert.equal((html.match(/>Check my own wallet<\/a>/g) || []).length, 1);
      assert.match(html, /Example wallet: this checks your own wallet with the same bill first\./);
      let initial;
      const Page = load('check/page.jsx', {
        'next/link': 'a',
        '../_components/AnswerView.jsx': () => null,
        '../_components/CheckResultShell.jsx': () => null,
        '../_components/Footer.jsx': load('_components/Footer.jsx'),
        './CheckForm.jsx': props => { initial = props.initial; return null; },
      });
      renderToStaticMarkup(await Page({ searchParams: Promise.resolve(Object.fromEntries(url.searchParams)) }));
      assert.equal(initial.bill, String(answer.inputs.bill));
      assert.equal(initial.currency, answer.inputs.currency);
      assert.equal(initial.dueDate, answer.inputs.dueDate);
      assert.equal(initial.wallet, '');
    } else {
      assert.match(html, /class="base">Swaps about/);
      assert.match(html, /You sign it; nothing moves without you\./);
    }
  }
  const covered = { ...example, verdict: 'covered', shortBy: 0, spare: 100, protect: null };
  const html = renderToStaticMarkup(React.createElement(Answer, { answer: covered, mode: 'wallet' }));
  assert.equal((html.match(/class="[^"]*\bbtn-primary\b[^"]*"/g) || []).length, 0);
  assert.doesNotMatch(html, /key-number/);
  assert.match(html, /class="[^"]*\bbtn-secondary"[^>]*>Copy check-in link/);
});

test('every page credits CoinGecko: data cards carry the short line, the footer the official wording and the official grey lockups; one footer disclaimer', async () => {
  const Footer = load('_components/Footer.jsx');
  const Home = answerComponent();
  const Check = load('check/page.jsx', {
    'next/link': 'a', '../_components/Footer.jsx': Footer,
    '../_components/AnswerView.jsx': () => null, '../_components/CheckResultShell.jsx': () => null,
    './CheckForm.jsx': load('check/CheckForm.jsx', formImports),
  });
  const Method = load('method/page.jsx', {
    'next/link': 'a', '../_components/Footer.jsx': Footer, '../_components/BackToCheckLink.jsx': () => null,
  });
  const pages = [
    React.createElement(Home, { answer: serverCheck.getSamples()[0], mode: 'sample', samples: serverCheck.getSamples(), study: serverCheck.getHeadline() }),
    await Check({ searchParams: Promise.resolve({}) }),
    React.createElement(Method),
  ];
  for (const page of pages) {
    const html = renderToStaticMarkup(page);
    const first = html.match(/<section class="(?:(?:bill-card )?hero-metric[^"]*|check-strip)".*?<\/section>/)[0];
    // A first card with CoinGecko numbers credits them inside the card; the empty /check form has none to credit.
    if (first.includes('check-strip')) assert.doesNotMatch(first, /prices-from/);
    else assert.match(first, /<p class="prices-from meta"><a href="https:\/\/www\.coingecko\.com\/en\/api"[^>]*>Data provided by CoinGecko<\/a>/);
    const footer = html.match(/<footer class="ft">.*?<\/footer>/)[0];
    assert.match(footer, /<a href="https:\/\/www\.coingecko\.com\/en\/api"[^>]*>Data provided by CoinGecko<\/a>/);
    assert.match(footer, /<a href="https:\/\/www\.geckoterminal\.com"[^>]*>On-chain data provided by GeckoTerminal<\/a>/);
    assert.doesNotMatch(html, /Prices from/);
    // Logos only as the official grey lockups (public/brand, unchanged), each named in its alt text and linked to its source.
    const logos = html.match(/<img [^>]*>/g)?.filter(img => img.includes('/brand/')) || [];
    assert.ok(logos.length >= 2, 'the footer shows both lockups');
    for (const img of logos) assert.match(img, /src="\/brand\/(?:coingecko-lockup-grey\.svg" alt="CoinGecko"|geckoterminal-lockup-grey\.svg" alt="GeckoTerminal")/);
    assert.match(footer, /<a class="wordmark" href="https:\/\/www\.coingecko\.com\/en\/api"[^>]*><img src="\/brand\/coingecko-lockup-grey\.svg" alt="CoinGecko"/);
    assert.equal(html.split('History, not a forecast. Not financial advice.').length - 1, 1);
  }
});

const SOL_NATIVE = '11111111111111111111111111111111';
test('off-ramp line: old answers keep the old caveat, a set fee is named, and only own-wallet answers get the fee form', () => {
  const Answer = answerComponent();
  const old = structuredClone(example); delete old.rate.offrampPct;
  assert.match(renderToStaticMarkup(React.createElement(Answer, { answer: old })), /class="meta">Before the fees to turn crypto into ARS\./);
  const own = structuredClone(example);
  Object.assign(own.inputs, { kind: 'wallet', sampleId: null, wallet: SOL_NATIVE, exchangeFeePct: 1.5 });
  Object.assign(own.rate, { offrampPct: 1.55 });
  const html = renderToStaticMarkup(React.createElement(Answer, { answer: own, mode: 'wallet', checkedWallet: SOL_NATIVE }));
  assert.match(html, /Counted: 1\.55% to turn crypto into ARS, half the buy-sell gap on Binance \(0\.05%\) and your exchange fee \(1\.5%\)\. Not counted: bank transfer fees\./);
  const form = html.slice(html.indexOf('<form'), html.indexOf('</form>'));
  for (const attr of ['class="fee-form"', 'action="/check"', 'method="get"', 'name="x"', 'type="number"', 'min="0"', 'max="10"', 'value="1.5"',
    'name="w" value="11111111111111111111111111111111"', 'name="c" value="ARS"', 'name="b" value="450000"', 'name="d" value="2026-12-23"']) assert.ok(form.includes(attr), attr);
  assert.match(html, /<button(?=[^>]*type="submit")(?=[^>]*class="[^"]*\bbtn-secondary")[^>]*>Check again with this fee<\/button>/);
  assert.equal((html.match(/class="[^"]*\bbtn-primary\b[^"]*"/g) || []).length <= 1, true);
  assert.match(html, /x=1\.5/); // the check-in link keeps the fee
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(Answer, { answer: example })), /fee-form/);
  const none = structuredClone(example); Object.assign(none.rate, { offrampPct: 0, sellCostPct: 0 });
  assert.match(renderToStaticMarkup(React.createElement(Answer, { answer: none })), /Not counted: the cost to turn crypto into ARS \(no exchange showed a buy-sell gap\) and your exchange&#x27;s fee\./);
});

// End to end through the UI code (no browser, no network): Protect -> live quote -> a refreshed quote that changed or
// failed -> approval -> confirmation -> fresh balances -> the answer screen shown after the swap.
test('full swap flow: a changed quote stops for review, a failed one sends nothing, and a partial fresh check never says "Now covered"', async () => {
  const Answer = answerComponent();
  const wallet = { ...structuredClone(example), inputs: { ...example.inputs, kind: 'wallet', wallet: ACCOUNT } };
  const session = { wallet: { name: 'Phantom' }, account: { address: ACCOUNT } };
  const covered = notes => ({ ...structuredClone(wallet), verdict: 'covered', shortBy: 0, spare: 4_100, protect: null,
    notes: ['History, not a forecast. Not financial advice.', ...notes] });
  async function run({ refresh, freshAnswer }) {
    let quotes = 0;
    const sent = [];
    let protectedWith = null;
    const ui = mountable('_components/ProtectFlow.jsx', { answer: wallet }, {
      '../../lib/client/wallet.mjs': { ...walletClient, findSessionForAddress: () => session, subscribeWallets: () => () => {}, isMobileBrowser: () => false },
      '../../lib/client/protect.mjs': {
        ...protectClient,
        // The first quote is already old by the time the reader approves, so approval asks for a fresh one.
        fetchProtectQuote: async () => (++quotes === 1
          ? { quote: { transaction: 'first', solIn: 0.5, solMax: 0.51, outAmount: '41.250000' }, quotedAt: 0 }
          : refresh(quotes)),
        signAndSendSwap: async input => { sent.push(input.transactionBase64); return 'SIGNATURE'; },
        pollTxConfirmation: async () => ({ confirmed: true }),
        pollBalanceUpdate: async () => ({ updated: true, answer: freshAnswer }),
      },
      './SwapResultContext.jsx': { useSwapResult: () => ({ onProtected: result => { protectedWith = result; } }) },
    }, { AbortController });
    const text = () => ui.html().replace(/<[^>]+>/g, ' ');
    const approve = () => ui.find(node => isButton(node) && node.props.children === 'Approve in Phantom').props.onClick();
    assert.match(ui.html(), /Protect ARS 62,000<\/button><p class="swap-move"><span class="meta">Moves about<\/span> <span class="sec">ARS 71,600<\/span><\/p>/);
    await ui.find(node => isButton(node) && node.props.className === 'btn-primary').props.onClick();
    await approve();
    return { ui, text, approve, sent, quotes: () => quotes, protectedWith: () => protectedWith };
  }
  const screenAfter = result => renderToStaticMarkup(React.createElement(Answer, {
    answer: result.answer, mode: 'wallet', checkedWallet: ACCOUNT, beforeShort: result.beforeShort, signature: result.signature, justProtected: true,
  }));

  // A failed refresh: nothing is sent and no after-swap screen appears.
  const failed = await run({ refresh: async () => { throw new Error('Could not refresh the quote. Please try again.'); }, freshAnswer: covered([]) });
  assert.deepEqual(failed.sent, []);
  assert.equal(failed.protectedWith(), null);
  assert.match(failed.text(), /Could not refresh the quote/);

  // A changed refresh stops for review; the second approval sends the new transaction. The fresh check after the swap
  // could not read frozen tokens and had no Jupiter price for one token: the screen says covered on a partial check.
  const partial = covered([
    'Solana did not answer in time, so frozen tokens could not be checked; none were left out.',
    "Jupiter did not answer for 1 token; their sale value uses CoinGecko's pool-reserve estimate.",
  ]);
  const changed = await run({ refresh: async n => ({ quote: { transaction: `refreshed-${n}`, solIn: 0.5, solMax: 0.52, outAmount: '41.250000' }, quotedAt: Date.now() }), freshAnswer: partial });
  assert.deepEqual(changed.sent, []);
  assert.match(changed.text(), /The price moved: now at most 0\.52 SOL\. Review and approve again\./);
  await changed.approve();
  assert.deepEqual(changed.sent, ['refreshed-2']);
  assert.equal(changed.protectedWith().signature, 'SIGNATURE');
  const after = screenAfter(changed.protectedWith());
  assert.doesNotMatch(after, /Now covered/);
  assert.match(after, /<p class="sec">Covered on a partial check<\/p>/);
  assert.match(after, /Not checked just now: frozen tokens \(Solana did not answer\) and the sale price of 1 token \(Jupiter did not answer; CoinGecko&#x27;s pool estimate used\)\. Check again in a minute for a full answer\./);
  // The note's text sits in the alert's description column; bare text falls into the alert's 0-width icon column (one letter per line).
  assert.match(after, /data-slot="alert"[^>]*><div data-slot="alert-description"[^>]*>Not checked just now:/);
  assert.match(after, /Before: ARS 62,000 short/);
  // Its share card carries the qualifier too (pc=1).
  assert.match(renderToStaticMarkup(React.createElement(Answer, { answer: partial })), /\/card\?[^"]*pc=1/);

  // The same flow with a complete fresh check says "Now covered".
  const clean = await run({ refresh: async () => ({ quote: { transaction: 'same', solIn: 0.5, solMax: 0.51, outAmount: '41.250000' }, quotedAt: Date.now() }), freshAnswer: covered([]) });
  assert.deepEqual(clean.sent, ['same']);
  assert.match(screenAfter(clean.protectedWith()), /<p class="sec">Now covered<\/p>/);
});

test('a covered answer is qualified for each kind of partial check, and its share card carries it', () => {
  const base = { inputs: { currency: 'ARS', bill: 1000, dueDate: '2027-01-01', kind: 'wallet' }, verdict: 'covered', shortBy: 0, spare: 10, funnel: {}, notes: [] };
  assert.equal(format.formatCoveredHeading(base, true), 'Now covered');
  assert.equal(format.formatCoveredHeading(base, false), 'Bill covered');
  assert.equal(format.formatPartialCheck(base), '');
  const cases = [
    [{ notes: ['Solana did not answer in time, so paused tokens and transfer fees could not be checked; none were left out.'] }, /paused tokens and transfer fees/],
    [{ notes: ["Jupiter did not answer for 2 tokens; their sale value uses CoinGecko's pool-reserve estimate."] }, /the sale price of 2 tokens/],
    [{ rate: { source: 'reference' } }, /a fresh ARS rate \(CoinGecko's reference rate used\)/],
  ];
  for (const [extra, line] of cases) {
    const answer = { ...base, ...extra };
    assert.equal(format.formatCoveredHeading(answer, true), 'Covered on a partial check');
    assert.match(format.formatPartialCheck(answer), line);
    assert.match(cardQuery.buildCardPath(answer), /[?&]pc=1(&|$)/);
    const parsed = cardQuery.parseCardQuery(new URLSearchParams(cardQuery.buildCardPath(answer).split('?')[1]));
    assert.equal(parsed.card.partial, true);
  }
  assert.doesNotMatch(cardQuery.buildCardPath({ ...base, verdict: 'short', shortBy: 5, spare: 0, notes: cases[0][0].notes }), /pc=1/);
  assert.doesNotMatch(cardQuery.buildCardPath(base), /pc=1/);
});

const reduced = { window: { matchMedia: () => ({ matches: true }) } };
const button = (ui, label) => ui.find(node => isButton(node) && textOf(node) === label);
const sample = id => serverCheck.getSamples().find(a => a.inputs.sampleId === id);
function replayProps(answer) {
  return {
    currency: answer.inputs.currency, bill: answer.inputs.bill, days: answer.inputs.window, after: answer.protect.after,
    before: { worstStretch: answer.funnel.worstStretch, verdict: answer.verdict, shortBy: answer.shortBy, spare: answer.spare, shortMap: answer.funnel.shortMap },
  };
}

test('protect replay: one tap moves the same year to its after-swap stretches with the bill fixed; PHP still shows the gap left', () => {
  const php = sample('php');
  const ui = mountable('_components/ProtectReplay.jsx', replayProps(php), {}, reduced);
  ui.mount();
  let html = ui.html();
  assert.match(html, /data-on="before"/);
  assert.match(html, /Short in 117 of the past year&#x27;s 335 stretches of 30 days\./);
  assert.equal(html.split('class="is-short"').length - 1, 117);
  button(ui, 'With the swap').props.onClick();
  ui.render(); ui.mount();
  html = ui.html();
  assert.match(html, /data-on="after"/);
  assert.match(html, /Short in 9 of the past year&#x27;s 335 stretches of 30 days\./);
  assert.equal(html.split('class="is-short"').length - 1, 9);
  assert.match(html, /class="sec replay-amount is-short">PHP 63\.02</);
  assert.match(html, /Bill PHP 12,000/);
  assert.match(html, /PHP 63\.02 is left to cover from tokens you can sell yourself\./);

  const ars = mountable('_components/ProtectReplay.jsx', replayProps(sample('ars')), {}, reduced);
  ars.mount();
  button(ars, 'With the swap').props.onClick();
  ars.render(); ars.mount();
  const after = ars.html();
  assert.match(after, /Short in none of the past year&#x27;s 344 stretches of 21 days\./);
  assert.doesNotMatch(after, /is left to cover|is-short/);
});

test('protect replay draws no strip when a stretch map is missing or the two maps differ in length', () => {
  const props = replayProps(sample('try'));
  const html = renderToStaticMarkup(React.createElement(load('_components/ProtectReplay.jsx'), { ...props, after: { ...props.after, shortMap: '01' } }));
  assert.doesNotMatch(html, /replay-strip|stretches of/);
  assert.match(html, /class="replay-gauge"/);
});

test('swap proof card: the stale-quote button runs the app own 30-second rule and is refused before signing', () => {
  const ui = mountable('_components/SwapProofCard.jsx', { proof: getSwapProof() }, {}, { ...reduced, setTimeout: fn => fn(), clearTimeout() {} });
  assert.match(ui.html(), /This Protect swap has already run for real/);
  // The indigo block says it is live and reads in one line: before and its verdict, the swap, after and its verdict;
  // then the transaction, the slot it was finalized in and the bill. The raw RPC fields stay in the answer's details.
  assert.match(ui.html(), /<span class="live-pill">Live on-chain swap<\/span>/);
  assert.match(ui.html(), /<section class="proof card" id="swap-proof"/);
  assert.match(ui.html(), /<span class="proof-side-k">Before<\/span><span class="proof-side-v">0\.25 SOL<\/span><span class="proof-verdict is-short">EUR 4\.28 short<\/span>/);
  assert.match(ui.html(), /<span class="proof-side-k">After<\/span><span class="proof-side-v proof-delta">0\.0745 SOL<span> \+ 9\.95 EURC<\/span><\/span><span class="proof-verdict is-ok">Covered<\/span>/);
  assert.match(ui.html(), /<dd class="base proof-num">Slot 478,283,730<\/dd>/);
  assert.doesNotMatch(ui.html(), /readAt|stretchValues/);
  assert.match(ui.html(), /href="https:\/\/solscan\.io\/tx\/3PPYKW3Z[^"]*"[^>]*>3PPYKW3Zy…GC7Uk/);
  // The same swap is offered as a Blink on the app's own action route, signed in the user's wallet.
  assert.match(ui.html(), /Non-custodial, also as a Blink/);
  assert.match(ui.html(), /\/api\/actions\/protect/);
  button(ui, 'Try a stale quote (35.5 s)').props.onClick();
  const html = ui.html();
  assert.match(html, /data-state="done"/);
  assert.match(html, /Refused before signing: the quote was 35\.5 s old and the limit is 30 s\. Nothing was signed or sent\./);
  assert.match(html, /30 s limit/);
});

test('swap proof card: re-reading from Solana goes through our own route and flips the replay to after only when both balance sets match', async () => {
  const proof = getSwapProof();
  const urls = [];
  const reply = (ok, body) => async url => { urls.push(url); return { ok, json: async () => body }; };
  const matched = { slot: 478283730, succeeded: true, viaJupiter: true, solBefore: 0.25, solAfter: 0.074529664, readAt: '2026-12-07T00:37:34.000Z',
    tokens: [{ symbol: 'EURC', before: 0, after: 9.95 }], matches: { before: true, after: true } };
  const ui = mountable('_components/SwapProofCard.jsx', { proof }, {}, { ...reduced, fetch: reply(true, matched) });
  assert.match(ui.html(), /data-on="before"/);
  await button(ui, 'Re-read it from Solana').props.onClick();
  let html = ui.html();
  assert.deepEqual(urls, ['/api/swap-proof']);
  assert.match(html, /✓<\/span> Solana returns the same balances: short in \d+ stretches before, none after\./);
  assert.match(html, /<p class="meta proof-slot mono">Slot 478,283,730 · read <time dateTime="2026-12-07T00:37:34\.000Z">00:37 UTC<\/time><\/p>/);
  assert.match(html, /data-on="after"/);

  const mismatched = mountable('_components/SwapProofCard.jsx', { proof }, {}, { ...reduced, fetch: reply(true, { ...matched, matches: { before: true, after: false } }) });
  await button(mismatched, 'Re-read it from Solana').props.onClick();
  assert.match(mismatched.html(), /data-on="before"/);
  assert.match(mismatched.html(), /Solana returns different balances/);

  const down = mountable('_components/SwapProofCard.jsx', { proof }, {}, { ...reduced, fetch: reply(false, { message: 'Solana did not answer just now. The record above is unchanged; try again in a minute.' }) });
  await button(down, 'Re-read it from Solana').props.onClick();
  html = down.html();
  assert.match(html, /Solana did not answer just now\. The record above is unchanged/);
  assert.match(html, /data-on="before"/);
});

test('a short answer shows the swap replay and, when given, the mainnet proof inline; without the proof only the replay', () => {
  const Answer = answerComponent();
  const php = sample('php');
  const withProof = renderToStaticMarkup(React.createElement(Answer, { answer: php, mode: 'sample', swapProof: getSwapProof() }));
  assert.match(withProof, /<section class="replay card"/);
  assert.match(withProof, /<section class="proof card"/);
  assert.ok(withProof.indexOf('class="replay card"') < withProof.indexOf('class="proof card"'));
  const plain = renderToStaticMarkup(React.createElement(Answer, { answer: php, mode: 'sample' }));
  assert.match(plain, /<section class="replay card"/);
  assert.doesNotMatch(plain, /class="proof card"/);
  // The swap's raw facts sit in the collapsed details, only when the proof is given.
  const hood = withProof.slice(withProof.indexOf('aria-label="Check details"'));
  assert.match(hood, /aria-label="Chain details"/);
  assert.match(hood, /0\.25 SOL to 0\.0745 SOL and 9\.95 EURC, routed by Jupiter/);
  assert.match(hood, /held 35\.5 s\. Covered never sends a quote older than 30 s/);
  assert.doesNotMatch(plain, /Chain details/);
});

test('answer tools open and download the share card in one click, and its link never carries the wallet', () => {
  const Answer = answerComponent();
  const walletAnswer = structuredClone(example);
  walletAnswer.inputs.wallet = ACCOUNT;
  const html = renderToStaticMarkup(React.createElement(Answer, { answer: walletAnswer, mode: 'wallet', checkedWallet: ACCOUNT }));
  const tools = html.match(/<nav class="links-row" aria-label="Answer tools">.*?<\/nav>/)?.[0];
  assert.ok(tools, 'answer tools row');
  const cardPath = cardQuery.buildCardPath(walletAnswer).replaceAll('&', '&amp;');
  assert.ok(tools.includes(`<a href="${cardPath}" target="_blank" rel="noopener noreferrer">Share card</a>`));
  assert.ok(tools.includes(`<a href="${cardPath}" download="covered-ars-2026-12-23.png">Download card</a>`));
  assert.ok(!tools.includes(ACCOUNT), 'no wallet in the share-card links');
});

test('StressWave repaints after a resize clears the canvas, even with reduced motion', () => {
  const source = readFileSync(new URL('../app/_components/StressWave.jsx', import.meta.url), 'utf8');
  const size = source.slice(source.indexOf('const size = () => {'), source.indexOf('size();'));
  assert.match(size, /canvas\.width = W; canvas\.height = H;/);
  // Resizing the canvas wipes it; the resize handler must queue a paint, since reduced motion stops the frame loop.
  assert.match(size, /if \(!frame\) frame = requestAnimationFrame\(draw\);/);
});

test('the swap proof keeps its fact labels on one line', () => {
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.match(css, /\.proof-facts dt \{ flex: none; white-space: nowrap; \}/);
});
