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
import * as swapProofServer from '../lib/server/swap-proof.mjs';
import * as drawdown from '../lib/ui/drawdown.mjs';
import * as blink from '../lib/ui/blink.mjs';

const { getSwapProof, getSwapProofPreset } = swapProofServer;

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
  '../../lib/server/swap-proof.mjs': swapProofServer,
  '../../lib/ui/drawdown.mjs': drawdown,
  '../../lib/ui/blink.mjs': blink,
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

shared['./CoveredMark.jsx'] = load('_components/CoveredMark.jsx');
shared['./WalletConnectButton.jsx'] = load('_components/WalletConnectButton.jsx', { 'next/link': ({ scroll, prefetch, ...props }) => React.createElement('a', props) });
shared['./StudioBar.jsx'] = shared['../_components/StudioBar.jsx'] = load('_components/StudioBar.jsx', { 'next/link': ({ scroll, prefetch, ...props }) => React.createElement('a', props) });
shared['./CoveragePill.jsx'] = load('_components/CoveragePill.jsx');
shared['./Verdict.jsx'] = load('_components/Verdict.jsx');
shared['./DrawdownChart.jsx'] = load('_components/DrawdownChart.jsx');
shared['./ReplayDrawdown.jsx'] = load('_components/ReplayDrawdown.jsx');
// The plain-text CoinGecko line sits inside data cards (home hero, answer, method): tests get the real one.
shared['./Footer.jsx'] = load('_components/Footer.jsx');
// The replay and the proof card render inside every short answer; tests get the real ones.
shared['../../lib/client/protect.mjs'] = protectClient;
shared['./ProtectReplay.jsx'] = load('_components/ProtectReplay.jsx');
shared['./SwapProofCard.jsx'] = load('_components/SwapProofCard.jsx');
// The Blink preview reads the action metadata after mount; server markup has none yet.
shared['./BlinkPreview.jsx'] = load('_components/BlinkPreview.jsx');
// The home page's one field, telemetry digits and real-wallet dot field: the hero and story get the real ones.
shared['./ActionBar.jsx'] = load('_components/ActionBar.jsx');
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
    useId() { return `test-${cursor++}`; },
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
  'next/link': ({ scroll, ...props }) => React.createElement('a', props),
  'next/navigation': { useRouter: () => ({ push() {}, refresh() {} }) },
  '../../lib/client/wallet.mjs': { ...walletClient, isMobileBrowser: () => false, subscribeWallets: () => () => {} },
};

test('the check form puts an optional line right beside its submit button', () => {
  const plain = mountable('check/CheckForm.jsx', formProps, formImports).html();
  assert.match(plain, /Check wallet <svg/);
  assert.doesNotMatch(plain, /stretch|replay/i);
  const beside = mountable('check/CheckForm.jsx', { ...formProps, besideSubmit: React.createElement('nav', { className: 'beside-test' }, 'No wallet?') }, formImports).html();
  assert.match(beside, /Check wallet <svg.*<\/button><nav class="beside-test">No wallet\?<\/nav>/);
});

test('form hydrates with USD then applies locale currency without replacing an explicit currency', () => {
  const server = mountable('check/CheckForm.jsx', formProps, formImports);
  const client = mountable('check/CheckForm.jsx', formProps, formImports, browser);
  assert.equal(server.html(), client.html());
  assert.equal(client.find(node => node.props?.id === 'field-currency').props.value, 'USD');
  assert.equal(client.find(node => node.props?.id === 'field-bill').props.inputMode, 'decimal');
  client.mount();
  assert.equal(client.find(node => node.props?.id === 'field-currency').props.value, 'PHP');
  const explicit = mountable('check/CheckForm.jsx', { ...formProps, initial: { currency: 'EUR' } }, formImports, browser);
  explicit.render();
  explicit.mount();
  assert.equal(explicit.find(node => node.props?.id === 'field-currency').props.value, 'EUR');
});

test('the compact bill fields expose all 45 currencies and update the submitted currency', () => {
  const client = mountable('check/CheckForm.jsx', formProps, formImports, { ...browser, navigator: { language: 'vi-VN' } });
  const field = () => client.find(node => node.props?.id === 'field-currency');
  assert.equal(field().type, 'select');
  assert.equal(client.all(node => node.type === 'option').length, 45);
  assert.match(client.html(), /VND · Vietnamese dong/);
  assert.match(client.html(), /KRW · South Korean won/);
  client.mount();
  assert.equal(field().props.value, 'VND');
  field().props.onChange({ target: { value: 'GBP' } });
  assert.equal(field().props.value, 'GBP');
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
  assert.match(ui.html(), /Solana address/);
  // Single detected wallet connects directly on the first tap (no picker button).
  await ui.find(node => isButton(node) && textOf(node.props.children) === 'Connect wallet').props.onClick();
  assert.equal(ui.find(node => isButton(node) && node.props.children === 'Phantom'), undefined);
  assert.match(ui.html(), /Phantom connected · <span class="code">HWYA…3QE/);
  assert.ok(ui.find(node => isButton(node) && textOf(node.props.children) === 'Use another wallet'));
  assert.equal(ui.all(node => isButton(node) && node.props.type === 'submit').length, 1);
  ui.find(node => node.props?.id === 'field-wallet').props.onChange({ target: { value: 'another address' } });
  assert.doesNotMatch(ui.html(), /Phantom connected/);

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
  assert.match(multi.html(), /Phantom connected · <span class="code">HWYA…3QE/);
});

test('unchanged submits retry the check and show the checking state', () => {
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

  // The check button is also the retry button.
  assert.equal(ui.find(node => node.props?.id === 'field-bill').props.value, '3,000,000');
  assert.match(ui.html(), /Price data is unavailable\. Please try again\./);
  const submitBefore = ui.find(node => isButton(node) && node.props.type === 'submit');
  assert.equal(textOf(submitBefore.props.children).trim(), 'Check wallet');
  assert.equal(submitBefore.props.disabled, false);

  // Submitting unchanged inputs refreshes instead of pushing the same URL, disables with checking copy, hides old error.
  ui.find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(refreshed, 1);
  assert.deepEqual(pushed, []);
  const submitPending = ui.find(node => isButton(node) && node.props.type === 'submit');
  assert.equal(textOf(submitPending.props.children), 'Checking your wallet\u2026');
  assert.equal(submitPending.props.disabled, true);
  assert.match(ui.html(), /aria-busy="true"/);
  assert.doesNotMatch(ui.html(), /Price data is unavailable/);

  // When the retry finishes (even with the same error), the form is usable again and Try again works.
  ui.finishTransitions();
  assert.equal(ui.find(node => isButton(node) && node.props.type === 'submit').props.disabled, false);
  ui.find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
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

test('a decimal-comma bill is read as decimals in the form and the URL, and a malformed one gets the bill error', async () => {
  const pushed = [];
  const ui = mountable('check/CheckForm.jsx', { ...formProps, initial: { currency: 'EUR', dueDate: '2026-12-23', wallet: ACCOUNT } }, {
    ...formImports,
    'next/navigation': { useRouter: () => ({ push: p => pushed.push(p), refresh() {} }) },
  }, { ...browser, window: { location: { origin: 'https://covered.example', pathname: '/check', search: '' } } });
  const field = () => ui.find(node => node.props?.id === 'field-bill');
  const submit = () => ui.find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });

  // Pasted: read at once. 12,50 is twelve euros fifty, never 1,250.
  field().props.onChange({ target: { value: '12,50', selectionStart: 5 }, nativeEvent: { inputType: 'insertFromPaste' } });
  assert.equal(field().props.value, '12.50');
  submit();
  assert.equal(pushed.at(-1), `/check?c=EUR&b=12.50&d=2026-12-23&w=${ACCOUNT}`);

  // Typed key by key: the decimal comma survives the field's own thousands comma, then reads as decimals on blur.
  ui.finishTransitions();
  field().props.onChange({ target: { value: '' }, nativeEvent: { inputType: 'deleteContentBackward' } });
  for (const key of '1250,50') field().props.onChange({ target: { value: field().props.value + key }, nativeEvent: { inputType: 'insertText' } });
  assert.equal(field().props.value, '1,250,50');
  field().props.onBlur();
  assert.equal(field().props.value, '1,250.50');
  submit();
  assert.equal(pushed.at(-1), `/check?c=EUR&b=1250.50&d=2026-12-23&w=${ACCOUNT}`);

  // European and US grouping pasted whole.
  for (const [pasted, shown, b] of [['1.250,50', '1,250.50', '1250.50'], ['1,250.50', '1,250.50', '1250.50'], ['12,000', '12,000', '12000']]) {
    ui.finishTransitions();
    field().props.onChange({ target: { value: pasted }, nativeEvent: { inputType: 'insertFromPaste' } });
    assert.equal(field().props.value, shown, pasted);
    submit();
    assert.equal(pushed.at(-1), `/check?c=EUR&b=${b}&d=2026-12-23&w=${ACCOUNT}`, pasted);
  }

  // Ambiguous text stays as typed and the server answers with the existing bill error.
  ui.finishTransitions();
  field().props.onChange({ target: { value: '12,50,10' }, nativeEvent: { inputType: 'insertFromPaste' } });
  assert.equal(field().props.value, '12,50,10');
  submit();
  const query = new URL(pushed.at(-1), 'https://covered.example').searchParams;
  assert.equal(query.get('b'), '12,50,10');
  const Check = load('check/page.jsx', {
    '../_components/Footer.jsx': () => null,
    '../_components/CheckResultShell.jsx': () => null,
    './CheckForm.jsx': props => React.createElement('p', { 'data-bill-error': props.errors.bill || '' }),
  });
  const html = renderToStaticMarkup(await Check({ searchParams: Promise.resolve(Object.fromEntries(query)) }));
  assert.match(html, /data-bill-error="Enter a positive bill amount\."/);
});

test('the form submits a three-decimal bill as it reads: KWD 0,125 is b=0.125, and BHD 2,500 is asked about, never sent as 2.5', async () => {
  const pushed = [];
  const ui = mountable('check/CheckForm.jsx', { ...formProps, initial: { currency: 'KWD', dueDate: '2026-12-23', wallet: ACCOUNT } }, {
    ...formImports,
    'next/navigation': { useRouter: () => ({ push: p => pushed.push(p), refresh() {} }) },
  }, { ...browser, window: { location: { origin: 'https://covered.example', pathname: '/check', search: '' } } });
  const field = () => ui.find(node => node.props?.id === 'field-bill');
  const currency = () => ui.find(node => node.props?.id === 'field-currency');
  const submit = () => { ui.finishTransitions(); ui.find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); };
  const sent = () => new URL(pushed.at(-1), 'https://covered.example').searchParams;
  const paste = value => field().props.onChange({ target: { value }, nativeEvent: { inputType: 'insertFromPaste' } });
  const type = keys => {
    field().props.onChange({ target: { value: '' }, nativeEvent: { inputType: 'deleteContentBackward' } });
    for (const key of keys) field().props.onChange({ target: { value: field().props.value + key }, nativeEvent: { inputType: 'insertText' } });
  };

  // KWD 0,125, pasted or typed, stays 0.125 dinars on screen and in the URL.
  paste('0,125');
  assert.equal(field().props.value, '0.125');
  submit();
  assert.equal(sent().get('c'), 'KWD');
  assert.equal(sent().get('b'), '0.125');
  type('0,125');
  assert.equal(field().props.value, '0,125');
  field().props.onBlur();
  assert.equal(field().props.value, '0.125');
  submit();
  assert.equal(sent().get('b'), '0.125');

  // Typed dinar digits keep their value: the field adds no comma that would later read as decimals.
  type('2500');
  assert.equal(field().props.value, '2500');
  submit();
  assert.equal(sent().get('b'), '2500');

  // BHD 2,500 could be 2,500 dinars or two and a half: the field keeps it as typed, asks in place and sends nothing.
  const question = /<div role="alert" data-slot="field-error" class="[^"]*field-error[^"]*" id="error-bill">Did you mean 2500 or 2\.500\? Use a period for decimals or remove the comma\.<\/div>/;
  ui.finishTransitions();
  currency().props.onChange({ target: { value: 'BHD' } });
  const sentBefore = pushed.length;
  paste('2,500');
  assert.equal(field().props.value, '2,500');
  assert.match(ui.html(), question);
  assert.equal(field().props['aria-invalid'], true);
  assert.equal(field().props['aria-describedby'], 'error-bill');
  submit();
  assert.equal(pushed.length, sentBefore, 'an ambiguous dinar bill is never submitted');
  // Typed key by key, the question waits until the field is left or the form is sent.
  type('2,500');
  assert.doesNotMatch(ui.html(), /Did you mean/);
  submit();
  assert.equal(pushed.length, sentBefore);
  assert.match(ui.html(), question);
  type('2,50');
  field().props.onBlur();
  assert.doesNotMatch(ui.html(), /Did you mean/);
  // A period answers it either way: 2.500 is two and a half dinars, 2,500.000 and 2.500,000 are 2,500 dinars.
  paste('2.500');
  assert.doesNotMatch(ui.html(), /Did you mean/);
  submit();
  assert.deepEqual([sent().get('c'), sent().get('b')], ['BHD', '2.500']);
  for (const pasted of ['2,500.000', '2.500,000']) {
    paste(pasted);
    assert.equal(field().props.value, '2500.000', pasted);
    submit();
    assert.deepEqual([sent().get('c'), sent().get('b')], ['BHD', '2500.000'], pasted);
  }
  // Leaving dinars settles it too: GBP 2,500 is 2,500 pounds.
  paste('2,500');
  currency().props.onChange({ target: { value: 'GBP' } });
  assert.doesNotMatch(ui.html(), /Did you mean/);
  currency().props.onChange({ target: { value: 'BHD' } });
  assert.equal(field().props.value, '2500');

  // Two-decimal currencies keep their grouping: USD-style 12,000 is twelve thousand, EUR 12,50 is twelve fifty.
  currency().props.onChange({ target: { value: 'GBP' } });
  paste('12,000');
  assert.equal(field().props.value, '12,000');
  submit();
  assert.equal(sent().get('b'), '12000');
  currency().props.onChange({ target: { value: 'EUR' } });
  paste('12,50');
  submit();
  assert.equal(sent().get('b'), '12.50');

  // Switching currency keeps the amount's value: GBP 2,500 becomes KWD 2500, not KWD 2.5.
  currency().props.onChange({ target: { value: 'GBP' } });
  type('2500');
  assert.equal(field().props.value, '2,500');
  currency().props.onChange({ target: { value: 'KWD' } });
  assert.equal(field().props.value, '2500');
  submit();
  assert.deepEqual([sent().get('c'), sent().get('b')], ['KWD', '2500']);

  // The page validates the submitted dinar amount without a bill error, and asks about a hand-typed b=2,500.
  const Check = load('check/page.jsx', {
    '../_components/Footer.jsx': () => null,
    '../_components/CheckResultShell.jsx': () => null,
    './CheckForm.jsx': props => React.createElement('p', { 'data-bill-error': props.errors.bill || '', 'data-bill': props.initial.bill }),
  });
  const query = { c: 'KWD', b: '0.125', d: '2099-01-01', w: 'not-a-wallet' };
  const html = renderToStaticMarkup(await Check({ searchParams: Promise.resolve(query) }));
  assert.match(html, /data-bill-error=""/);
  assert.match(html, /data-bill="0.125"/);
  const asked = renderToStaticMarkup(await Check({ searchParams: Promise.resolve({ ...query, c: 'BHD', b: '2,500' }) }));
  assert.match(asked, /data-bill-error="Did you mean 2500 or 2.500\? Use a period for decimals or remove the comma."/);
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
      ...serverCheck,
      CheckError: FakeCheckError,
      runCheck: async () => {
        calls++;
        if (calls === 1) throw new FakeCheckError('UPSTREAM_DOWN', 'Price data is unavailable. Please try again.');
        return example;
      },
    },
    '../_components/CheckResultShell.jsx': ({ preset }) => React.createElement('div', { 'data-view': preset ? 'seeded' : 'answer' }),
    '../_components/Footer.jsx': () => null,
    './CheckForm.jsx': props => {
      capturedFormProps = props;
      return React.createElement('form', { 'data-view': 'form' });
    },
  });

  const searchParams = Promise.resolve({ c: 'ARS', b: '3000000', d: '2026-12-23', w: validWallet });
  const invalid = renderToStaticMarkup(await CheckPage({ searchParams: Promise.resolve({ c: 'EUR', b: '12', d: '2026-12-23', w: 'invalid' }) }));
  assert.match(invalid, /No result yet/);
  assert.doesNotMatch(invalid, /data-view="seeded"/);
  assert.equal(capturedFormProps.activePreset, null);
  assert.equal(capturedFormProps.initial.wallet, 'invalid');
  assert.equal(calls, 0);
  const firstHtml = renderToStaticMarkup(await CheckPage({ searchParams }));
  assert.match(firstHtml, /data-view="form"/);
  assert.doesNotMatch(firstHtml, /data-view="seeded"/);
  assert.match(firstHtml, /No result yet/);
  assert.equal(capturedFormProps.activePreset, null);
  assert.equal(capturedFormProps.formError, 'Price data is unavailable. Please try again.');
  assert.equal(capturedFormProps.currentPath, `/check?c=ARS&b=3000000&d=2026-12-23&w=${validWallet}`);

  const retryHtml = renderToStaticMarkup(await CheckPage({ searchParams }));
  assert.match(retryHtml, /data-view="answer"/);
  assert.match(retryHtml, /data-view="form"/);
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

function checkResultComponent() {
  return load('_components/CheckResultShell.jsx', {
    './SwapResultContext.jsx': { SwapResultContext: React.createContext(null) },
    './CopyLinkButton.jsx': load('_components/CopyLinkButton.jsx'),
    './LastCheckBanner.jsx': () => null,
    './ProtectFlow.jsx': () => null,
    './ReminderLink.jsx': load('_components/ReminderLink.jsx'),
  });
}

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
  assert.match(html, /<h1 class="headline-sentence"><span class="headline-amount"><span class="pri">/);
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
  assert.match(html, /<h1 class="headline-sentence"><span class="headline-amount"><span class="pri">VND 26,000,000<\/span><span class="coverage-pill" data-verdict="short">Short<\/span><\/span><span class="scope-line base">short of/);
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.match(css, /\.hero-metric \.money-nowrap\s*\{\s*white-space: normal;/);
  assert.match(css, /\.shell\s*\{[^}]*overflow-wrap: anywhere;/);
  Object.assign(answer, { verdict: 'covered', spare: 26_000_000, shortBy: 0, protect: null });
  html = renderToStaticMarkup(React.createElement(Answer, { answer }));
  assert.match(html, /VND 26,000,000<\/span><span class="coverage-pill" data-verdict="covered">Covered<\/span><\/span><span class="scope-line base">to spare/);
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
  assert.match(html, /class="coverage-pill" data-verdict="covered">Covered/);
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
  const pick = label => ui.find(node => isButton(node) && textOf(node.props.children) === label);
  const due = () => ui.find(node => node.props?.id === 'field-due').props.value;
  // One segmented control: four buttons, no pill chrome.
  const seg = ui.find(node => node.props?.className === 'cf-seg');
  assert.equal(seg.props['aria-labelledby'], 'cf-window-label');
  assert.deepEqual(ui.all(node => isButton(node) && /^In \d+ days$/.test(node.props['aria-label'] || '')).map(node => node.props['aria-label']), ['In 7 days', 'In 14 days', 'In 21 days', 'In 30 days']);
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
  assert.ok(short.find(node => isButton(node) && textOf(node.props.children) === '14d'));
  assert.equal(short.find(node => isButton(node) && textOf(node.props.children) === '21d'), undefined);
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

test('home page opens the hero on the first example with every example wave and the real-wallet cohort, the story with the mainnet proof; /?s=php opens on PHP', async () => {
  const HomePage = load('page.jsx', {
    '../lib/server/check.mjs': serverCheck,
    '../lib/server/swap-proof.mjs': { getSwapProof, getSwapProofPreset },
    'next/navigation': { redirect: path => { throw new Error(`redirect ${path}`); } },
    './_components/StudioBar.jsx': ({ current }) => React.createElement('header', { 'data-bar': current }),
    './_components/HomeHero.jsx': ({ samples, initialId, waves, cohort, proof }) =>
      React.createElement('section', { 'data-hero': initialId, 'data-samples': samples.length,
        'data-waves': Object.entries(waves).map(([id, w]) => `${id}:${w.window ?? ''}:${w.values.length}:${w.after ? 'after' : 'none'}`).join(' '),
        'data-kept': cohort?._meta?.walletsKept, 'data-proof': proof ? 'yes' : 'no' }),
    './_components/HomeStory.jsx': ({ cohort, proof }) => React.createElement('div', { 'data-story': `${cohort?._meta?.walletsKept}:${proof?.slot}` }),
    './_components/HomeClose.jsx': () => React.createElement('div', { 'data-close': 'faq' }),
    './_components/Footer.jsx': () => React.createElement('footer', null),
  });
  const samples = serverCheck.getSamples();
  const kept = serverCheck.getCohort()._meta.walletsKept;
  const proof = getSwapProof();
  const slot = proof.slot;
  const waves = [`eur::${proof.wave.values.length}:after`, ...samples.map(s => { const w = serverCheck.getStretchWave(s.inputs.sampleId); return `${s.inputs.sampleId}:${w.window}:${w.values.length}:after`; })].join(' ');
  const homeHtml = renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({}) }));
  // The studio bar, then the hero (EUR first + each example's year, the cohort), the story with the swap proof, the close and the footer.
  assert.equal(homeHtml, `<header data-bar="home"></header><main class="studio-main"><section data-hero="eur" data-samples="4" data-waves="${waves}" data-kept="${kept}" data-proof="no"></section><div data-story="${kept}:${slot}"></div><div data-close="faq"></div></main><footer></footer>`);
  // The worked example in full lives at /example; the home page no longer embeds it.
  assert.doesNotMatch(homeHtml, /home-below|data-embedded/);
  const sampleHtml = renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({ s: 'php' }) }));
  assert.match(sampleHtml, /data-hero="php"/);
  assert.match(renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({ s: 'nope' }) })), /data-hero="eur"/);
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
  return `Swap ${from} ${p.fromSymbol} → ${format.formatTokenAmount(Number(p.outAmount), p.target)} ${p.target}`;
};
// One verdict, no pill: the figure, then "short", or "Covered ·" before it and "spare" after it.
const verdictHtml = (short, amount) => short
  ? `<span class="v-amt">${amount}</span><span class="v-tail"> short</span>`
  : `<span class="v-word">Covered<span class="v-sep"> · </span></span><span class="v-amt">${amount}</span><span class="v-tail"> spare</span>`;
// Copy that names the engine's mechanics instead of the reader's bill.
const BACKEND_COPY = /Read-only replay|Seeded replay|Run \d+-stretch replay|stretches replayed|Replaying \d+|Stretch start dates|Wallet value · each stretch|\d+d horizon|Jupiter ExactOut Protect|unsigned tx|Solana mainnet ·|seeded wallet replay|<span class="code">\/api\/actions\/protect/i;

test('the hero draws the whole replay as a smooth SVG and switches to emerald on a covered preview', () => {
  const { answer, view, toggle } = hero('try');
  const before = view.html();
  // The quiet chart: no caption above it, only the first and last dates under it.
  assert.match(before, /<figure class="drawdown is-quiet">/);
  assert.doesNotMatch(before, /drawdown-top|Stretch start dates/);
  assert.match(before, new RegExp(`<figcaption class="drawdown-axis"><span>${format.formatFullDate(answer.funnel.firstStart)}</span><span>${format.formatFullDate(answer.funnel.lastStart)}</span></figcaption>`));
  assert.match(before, /<svg viewBox="0 0 640 200"/);
  assert.match(before, /<linearGradient.*stroke-dasharray="4 4"/);
  assert.match(before, /stroke="#0A68B8" stroke-width="2"/);
  assert.match(before, /class="drawdown-bill"[^>]*>Bill TRY 12,000/);
  assert.doesNotMatch(before, /<canvas/);
  assert.ok(before.includes(verdictHtml(true, format.formatMoney(answer.shortBy, 'TRY'))));
  toggle().props.onClick();
  const after = view.html();
  assert.match(after, /stroke="#0F9D76" stroke-width="2"/);
  assert.match(after, /data-verdict="covered"/);
  assert.ok(after.includes(format.formatLowestWindow(answer.protect.after.worstStretch, 'TRY', 0, answer.funnel.windowsChecked)));
  assert.match(after, /covered in all \d+ windows/);
  assert.equal(before.match(/class="drawdown-bill"[^>]*>/)[0], after.match(/class="drawdown-bill"[^>]*>/)[0]);
});

test('the hero wallet form focuses the field and explains an empty submission in place', () => {
  const ui = mountable('_components/ActionBar.jsx', { promptOnEmpty: true });
  let focused = 0;
  let prevented = 0;
  const wallet = { focus() { focused++; }, value: '' };
  const field = () => ui.find(node => node.props?.name === 'wallet');
  const submit = () => ui.find(node => node.type === 'form').props.onSubmit({
    preventDefault() { prevented++; },
    currentTarget: { elements: { wallet } },
  });
  submit();
  assert.equal(focused, 1);
  assert.equal(prevented, 1);
  assert.equal(field().props['aria-describedby'], 'hero-wallet-hint');
  assert.match(ui.html(), /Paste a Solana address, or try the example below/);
  field().props.onChange({ target: { value: ` ${ACCOUNT} ` } });
  assert.doesNotMatch(ui.html(), /hero-wallet-hint/);
  submit();
  assert.equal(prevented, 1);
  assert.equal(wallet.value, ACCOUNT);
});

test('the checker starts on a plain example with one heading, one verdict and one action, and keeps its two panels for presets', async () => {
  const Check = load('check/page.jsx', {
    '../_components/Footer.jsx': () => null,
    '../_components/CheckResultShell.jsx': checkResultComponent(),
    './CheckForm.jsx': load('check/CheckForm.jsx', formImports),
  });
  const page = async searchParams => renderToStaticMarkup(await Check({ searchParams: Promise.resolve(searchParams) }));
  const initial = await page({});
  assert.doesNotMatch(initial, BACKEND_COPY);
  assert.match(initial, /<h1 class="check-title">Check a wallet<\/h1>/);
  assert.match(initial, /Check wallet <svg/);
  assert.match(initial, /class="drawdown-bill"[^>]*>Bill ARS 450,000/);
  assert.match(initial, /<a href="\/check\?s=ars" aria-current="true">ARS<\/a>/);
  assert.match(initial, /<p class="cr-context">Historical replay · ARS 450,000 bill · 21 days · Saved 6 Dec · bill due 27 Dec<\/p>/);
  assert.match(initial, /<p class="cr-sub">Lowest past year: ARS 429,932 · short in 1 of 344 windows<\/p>/);
  assert.match(initial, /<b>Cover the gap<\/b><span>Swap 643,119 HUAHUA → 30\.59 USDC<\/span>/);
  assert.match(initial, /class="sr-toggle"[^>]*disabled[^>]*>Loading replay…<\/button>/);
  // Secondary detail folds away, in this order, under the action.
  assert.deepEqual([...initial.matchAll(/<summary>([^<]+)<\/summary>/g)].map(m => m[1]), ['Holdings (3 tokens)', 'Swap &amp; Blink details', 'Replay &amp; price details']);
  const tryReplay = await page({ s: 'try' });
  assert.doesNotMatch(tryReplay, BACKEND_COPY);
  assert.doesNotMatch(tryReplay, /TRY wallet/);
  assert.match(tryReplay, /<p class="cr-context">Historical replay · TRY [\d,]+ bill · \d+ days · Saved \d+ \w+ · bill due \d+ \w+<\/p>/);
  const proofReplay = await page({ s: 'eur' });
  assert.match(proofReplay, /id="replay"/);
  assert.match(proofReplay, /class="sr-toggle"[^>]*disabled[^>]*>Loading replay…<\/button>/);
  assert.doesNotMatch(proofReplay, BACKEND_COPY);
  assert.match(proofReplay, /<a href="\/check\?s=eur" aria-current="true">EUR<\/a>/);
  assert.match(proofReplay, /The wallet fell short in 4 separate drops last year \(66 of 344 overlapping 21-day periods\)\. The lowest balance was EUR 7\.72/);
  assert.match(proofReplay, /CoinGecko replay · No wallet needed/);
  assert.match(proofReplay, /We swapped SOL for 9\.95 EURC, a token tied to the euro/);
  // The home hero says what it costs to try, and links the worked example.
  const { view } = hero();
  assert.doesNotMatch(view.html(), BACKEND_COPY);
  assert.doesNotMatch(view.html(), /card-k|seeded|Read-only/i);
  assert.match(view.html(), /Connect wallet.*<span>Or paste any address — nothing to sign\.<\/span><a href="\/example">See a worked example<\/a>/);
});

test('"Check this wallet" opens /check?wallet= on an awaiting state, never the ARS example as the wallet\'s verdict; chosen examples are labelled', async () => {
  const address = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  let checks = 0;
  const Check = load('check/page.jsx', {
    '../_components/Footer.jsx': () => null,
    '../_components/CheckResultShell.jsx': checkResultComponent(),
    './CheckForm.jsx': load('check/CheckForm.jsx', formImports),
    '../../lib/server/check.mjs': { ...serverCheck, runCheck: async () => { checks++; return example; } },
  });
  const page = async searchParams => renderToStaticMarkup(await Check({ searchParams: Promise.resolve(searchParams) }));

  // The header's "Check this wallet" link and the home field both arrive as ?wallet=.
  const header = load('_components/WalletConnectButton.jsx', { 'next/link': ({ scroll, prefetch, ...props }) => React.createElement('a', props) });
  assert.match(String(header), /\/check\?wallet=/);
  for (const visit of [{ wallet: address }, { wallet: ` ${address} ` }, { w: address, c: 'ARS', b: '450000', d: '2026-12-23', edit: '1' }]) {
    const html = await page(visit);
    assert.match(html, /<section class="check-workbench card" aria-label="Check result" data-state="awaiting-bill">/, JSON.stringify(visit));
    assert.match(html, /<p class="cr-context">EPjF…Dt1v<\/p><h2 class="verdict check-number">Wallet ready<\/h2><p class="cr-sub">Choose your bill currency and amount, then run Check wallet\.<\/p>/);
    assert.match(html, /<b>No result yet<\/b><span>Nothing is checked until you run it\.<\/span>/);
    // No example verdict, chart, swap or tools stand beside the connected address.
    assert.doesNotMatch(html, /ARS 20,068|data-verdict=|Worked example|Historical replay|Cover the gap|Preview after swap|drawdown|Share card/);
    // The address is in the form, and no example is marked as the one on screen.
    assert.match(html, new RegExp(`id="field-wallet"[^>]*value="${address}"`));
    assert.doesNotMatch(html, /aria-current="true"/);
  }
  assert.equal(checks, 0, 'a prefill visit runs no check');
  // Text that is not an address still waits for input, without calling it a wallet.
  const typo = await page({ wallet: 'not-an-address' });
  assert.match(typo, /<p class="cr-context">Not a Solana address yet<\/p><h2 class="verdict check-number">Check the address<\/h2>/);
  assert.doesNotMatch(typo, /ARS 20,068|Wallet ready/);

  // Explicit examples (?s=, or /check with nothing) are labelled as worked examples, ?wallet= or not.
  for (const [visit, code] of [[{}, 'ARS'], [{ s: 'ars' }, 'ARS'], [{ s: 'try' }, 'TRY'], [{ s: 'php' }, 'PHP'], [{ s: 'eur' }, 'EUR'], [{ s: 'ars', wallet: address }, 'ARS']]) {
    const html = await page(visit);
    assert.match(html, /<section class="check-workbench card" aria-label="Worked example">/, JSON.stringify(visit));
    assert.match(html, new RegExp(`<p class="cr-context">Historical replay · ${code} [\\d,.]+ bill · \\d+ days · Saved \\d+ \\w+ · bill due \\d+ \\w+</p>`), JSON.stringify(visit));
    assert.doesNotMatch(html, /Wallet ready/);
  }
  assert.match(await page({ s: 'ars' }), /ARS 20,068/);
  // A submitted run is the wallet's own answer: no example label.
  const own = await page({ c: 'ARS', b: '450000', d: format.addUtcDays(checkInput.dueDateBounds().min, 21), w: address });
  assert.equal(checks, 1);
  assert.match(own, /aria-label="Check result"/);
  assert.doesNotMatch(own, /Worked example|Historical replay|Wallet ready/);
});

test('a wallet switching from account A to B moves the header, hero and checker to B, and Disconnect clears only what the wallet filled in', async () => {
  const A = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  const B = 'So11111111111111111111111111111111111111112';
  const TYPED = '11111111111111111111111111111111';
  const hadWindow = Object.hasOwn(globalThis, 'window');
  const previousWindow = globalThis.window;
  // The wallet module talks to the page through window events; the components run against the real module.
  globalThis.window = new EventTarget();
  try {
    // A Wallet Standard wallet: connect exposes A; the extension can switch accounts with or without a "change" event.
    const listeners = new Set();
    let exposed = [{ address: A, chains: ['solana:mainnet'] }];
    const wallet = { name: 'Mock Wallet', version: '1.0.0', chains: ['solana:mainnet'], get accounts() { return exposed; }, features: {
      'standard:connect': { connect: async () => ({ accounts: exposed }) },
      'standard:disconnect': { disconnect: async () => {} },
      'standard:events': { on: (event, listener) => { assert.equal(event, 'change'); listeners.add(listener); return () => listeners.delete(listener); } },
      'solana:signAndSendTransaction': { signAndSendTransaction: async () => [] },
    } };
    const change = accounts => { exposed = accounts; for (const listener of [...listeners]) listener({ accounts }); };
    const detected = { ...walletClient, isMobileBrowser: () => false, subscribeWallets: callback => { callback([wallet]); return () => {}; } };
    const doc = { document: { addEventListener() {}, removeEventListener() {} } };
    const header = mountable('_components/WalletConnectButton.jsx', { variant: 'bar' }, {
      'next/link': ({ scroll, prefetch, ...props }) => React.createElement('a', props), '../../lib/client/wallet.mjs': detected,
    }, doc);
    const hero = mountable('_components/ActionBar.jsx', {});
    const checker = mountable('check/CheckForm.jsx', formProps, { ...formImports, '../../lib/client/wallet.mjs': detected }, browser);
    for (const ui of [header, hero, checker]) { ui.render(); ui.mount(); }
    const headerButton = () => header.find(node => node.type === 'button' && node.props.className?.startsWith('wallet-btn'));
    const heroValue = () => hero.find(node => node.type === 'input').props.value;
    const checkerValue = () => checker.find(node => node.props?.id === 'field-wallet').props.value;
    // The header starts its connect without waiting for it (one detected wallet connects on the first tap).
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    const shown = address => {
      assert.equal(textOf(headerButton().props.children), base58.shortHash(address));
      assert.equal(heroValue(), address);
      assert.equal(checkerValue(), address);
      assert.match(checker.html(), new RegExp(`Mock Wallet connected · <span class="code">${base58.shortHash(address, 4, 3)}`));
    };

    // Connect from the header: every field takes A.
    headerButton().props.onClick();
    await settle();
    shown(A);
    assert.equal(listeners.size, 1);

    // The extension switches to B and says so: header, hero, checker and the signing session all move to B.
    change([{ address: B, chains: ['solana:mainnet'] }]);
    shown(B);
    assert.equal(walletClient.readConnectedWallet().address, B);
    assert.equal(walletClient.findSessionForAddress(A), null);
    assert.equal(walletClient.findSessionForAddress(B).account.address, B);

    // It switches back to A without an event: the next session lookup notices B is gone and moves everything to A.
    exposed = [{ address: A, chains: ['solana:mainnet'] }];
    assert.equal(walletClient.findSessionForAddress(B), null);
    shown(A);
    assert.equal(walletClient.findSessionForAddress(A).account.address, A);

    // The reader types their own address into the checker; the hero keeps the wallet's.
    checker.find(node => node.props?.id === 'field-wallet').props.onChange({ target: { value: TYPED } });
    assert.equal(checkerValue(), TYPED);

    // Disconnect in the header: the wallet's fill leaves the hero, the typed address stays in the checker.
    headerButton().props.onClick();
    await header.find(node => node.type === 'button' && textOf(node.props.children) === 'Disconnect').props.onClick();
    assert.equal(textOf(headerButton().props.children), 'Connect wallet');
    assert.equal(heroValue(), '');
    assert.equal(checkerValue(), TYPED);
    assert.doesNotMatch(checker.html(), /connected ·/);
    assert.equal(walletClient.readConnectedWallet(), null);
    assert.equal(listeners.size, 0, 'a disconnected session stops listening to the wallet');

    // Reconnect, type into the hero instead, then the extension drops every account: the same rule from the other side.
    headerButton().props.onClick();
    await settle();
    shown(A);
    hero.find(node => node.type === 'input').props.onChange({ target: { value: TYPED } });
    change([]);
    assert.equal(textOf(headerButton().props.children), 'Connect wallet');
    assert.equal(heroValue(), TYPED);
    assert.equal(checkerValue(), '');
    assert.equal(walletClient.findSessionForAddress(A), null);
  } finally {
    await walletClient.disconnectWallet();
    if (hadWindow) globalThis.window = previousWindow;
    else delete globalThis.window;
  }
});

test('home hero opens on exactly the first example answer: the question, the one field, the bill, the short figure, the year and the swap; then three measured figures', () => {
  const { answer, view, text } = hero();
  const html = view.html();
  const c = answer.inputs.currency;
  const cohort = serverCheck.getCohort();
  assert.match(html, /<h1 class="hero-title" id="hero-title"[^>]*><span>Will your crypto pay the bill\?<\/span> <span>Know before it drops\.<\/span><\/h1>/);
  // The one field is a plain GET form straight into /check.
  assert.match(html, /<form class="action-bar" action="\/check" method="get"><label class="sr-only" for="hero-wallet">Solana wallet address<\/label><input id="hero-wallet" class="action-input"[^>]* placeholder="Paste a Solana wallet address…" name="wallet"/);
  // One surface: the currency switch and the bill, one verdict and its one line, the year, the swap.
  assert.deepEqual(view.all(n => isButton(n) && n.props?.['aria-pressed'] !== undefined && n.props.className !== 'sr-toggle').map(n => n.props.children), serverCheck.getSamples().map(s => s.inputs.currency));
  assert.ok(html.includes(`<p class="sc-bill">${format.formatMoney(answer.inputs.bill, c)} bill · due in ${answer.inputs.window} days · example wallet, historical replay</p>`));
  assert.ok(html.includes(`<p class="verdict sc-verdict" data-verdict="short" aria-live="polite">${verdictHtml(true, format.formatMoney(answer.shortBy, c))}</p>`));
  assert.ok(html.includes(`<p class="sc-sub">${format.formatLowestWindow(answer.funnel.worstStretch, c, answer.funnel.shortStretches, answer.funnel.windowsChecked)}</p>`));
  assert.ok(text().includes(swapText(answer)));
  assert.ok(text().includes('History, not a forecast. Not financial advice.'));
  assert.doesNotMatch(text(), /\b(safe|guaranteed?|count on)\b/i);
  // Nothing floats beside it: no holdings chips, no ticker, no proof card, no slot counter, no status dots or pills.
  assert.doesNotMatch(html, /sr-holdings|ticker|float-card|stage|odo|Slot \d|swap-proof|coverage-pill|live-pill|prices-from/);
  // Three measured figures on one hairline strip, read from data/cohort.json, and the market-data credit without a dot.
  assert.ok(html.includes(`<ul class="fact-strip"><li><b>${cohort._meta.walletsKept.toLocaleString('en-US')}</b><span>Solana wallets checked</span></li><li><b>${Math.round(cohort.USD.pctShort)}%</b><span>fell short starting with ${cohort._meta.holdingsToBill}× the bill</span></li><li><b>0%</b><span>custody — your wallet signs</span></li></ul>`));
  assert.match(html, /Market data by <a href="https:\/\/www\.coingecko\.com\/en\/api"[^>]*>CoinGecko<\/a> · <a href="https:\/\/www\.geckoterminal\.com"[^>]*>GeckoTerminal<\/a>/);
});

test('home hero: one tap previews the proposed swap on the same year with the bill fixed, and a second tap undoes it', () => {
  for (const id of ['ars', 'php']) {
    const { answer, view, settle, toggle, text } = hero(id);
    const c = answer.inputs.currency, after = answer.protect.after;
    assert.equal(toggle().props['aria-pressed'], false);
    assert.match(textOf(toggle()), /^Preview after swap/);
    assert.doesNotMatch(view.html(), /Apply this swap/);
    toggle().props.onClick();
    settle();
    assert.equal(toggle().props['aria-pressed'], true);
    assert.equal(textOf(toggle()), 'View before swap');
    // The bill line does not move; only the verdict does.
    assert.ok(text().includes(`${format.formatMoney(answer.inputs.bill, c)} bill · due in ${answer.inputs.window} days`));
    assert.ok(view.html().includes(verdictHtml(after.verdict === 'short', format.formatMoney(after.verdict === 'covered' ? after.spare : after.shortBy, c))));
    toggle().props.onClick();
    settle();
    assert.ok(view.html().includes(verdictHtml(true, format.formatMoney(answer.shortBy, c))));
    assert.match(textOf(toggle()), /^Preview after swap/);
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
    assert.ok(text().includes(`${format.formatMoney(s.inputs.bill, c)} bill · due in ${s.inputs.window} days`));
    assert.ok(view.html().includes(verdictHtml(true, format.formatMoney(s.shortBy, c))));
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

test('layout CSS keeps the stone system, obsidian metrics, and tinted status pills', () => {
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
  assert.match(css, /\.headline-sentence \.pri \{ color: var\(--ink-0\); font-variant-numeric: tabular-nums;/);
  assert.match(css, /\.coverage-pill\[data-verdict="short"\] \{ border-color: #F9D4CE; background: #FEF2F0; color: #B42318;/);
  assert.doesNotMatch(css, /--accent: #f2ff66|#0A0C10|great-wave|--font-display|--bone|--saffron:|--indigo:|--font-atkinson/i, 'The lemon accent, the old canvas, the print and the studio palette are gone');
  // No yellow anywhere: no lemon or chartreuse hex and no yellow keyword, so black never meets yellow.
  assert.doesNotMatch(css, /#(?:f2ff66|e4f222|dfff1f|d7ff3a|e6ff4a|eab624|ffd400|ffeb3b|ffff00)\b|\byellow\b|chartreuse/i);
  // The home page's grid: a 24px micro-dot field behind the hero and inside the stage.
  assert.match(css, /radial-gradient\(circle at 1px 1px, [^)]*\)[^;]*;\s*background-size: 24px 24px/);
  assert.match(css, /\.method-more \.table-wrap \{ width: auto; min-width: 0;[^}]*overflow-x: auto;/);
  assert.match(css, /\.method-more \.cohort-table th, \.method-more \.cohort-table td \{ overflow-wrap: anywhere; white-space: normal;/);
  assert.match(css, /@media \(min-width: 1024px\) \{\s*\.check-split \{ grid-template-columns: minmax\(0, 348px\) minmax\(0, 1fr\);/);
});

test('answer chart describes its values, bill and dates and omits itself for stored answers without a path', () => {
  const Answer = answerComponent();
  const answer = structuredClone(example);
  const { currency, bill, window: days } = answer.inputs;
  const f = answer.funnel;
  f.worstPath = Array.from({ length: days + 1 }, (_, i) => f.couldSellNow + (f.worstStretch - f.couldSellNow) * i / days);
  f.firstShortDay = 9;
  let html = renderToStaticMarkup(React.createElement(Answer, { answer }));
  assert.ok(html.includes(`Drawdown chart. Low ${format.formatMoney(f.worstStretch, currency)}. Bill ${format.formatMoney(bill, currency)}`));
  assert.match(html, /stroke="#0A68B8" stroke-width="2"/);
  assert.match(html, /stroke-dasharray="4 4"/);
  assert.ok(html.includes(`Below the bill from day 9 of ${days}`));
  assert.match(html, /clip-path="url\(#[^"]+-below\)"/);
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
  assert.match(html, /class="drawdown-bill"/);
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
  assert.doesNotMatch(html, /class="drawdown"|Below the bill (from|on) day/);

  f.worstPath = Array(days + 1).fill(bill + 100);
  f.firstShortDay = null; f.worstPathFilled = false;
  answer.verdict = 'covered'; answer.spare = 100; answer.protect = null;
  html = renderToStaticMarkup(React.createElement(Answer, { answer }));
  assert.match(html, /class="drawdown"/);
  assert.doesNotMatch(html, /Below the bill (from|on) day/);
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
    assert.match(headline, mode === 'sample' ? /short of the .* bill if the past year&#x27;s worst/ : /short of your .* bill if the past year&#x27;s worst/);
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
      assert.match(html, /Protect on an example checks your own wallet first\./);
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
    const first = html.match(/<section class="(?:bill-card )?hero-metric[^"]*".*?<\/section>|<header class="check-strip".*?<\/header>/)[0];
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

test('after a confirmation timeout, Re-check balances says Confirmed on Solana only once Solana confirms the signature', async () => {
  const wallet = { ...structuredClone(example), inputs: { ...example.inputs, kind: 'wallet', wallet: ACCOUNT } };
  const session = { wallet: { name: 'Phantom' }, account: { address: ACCOUNT } };
  const swapped = structuredClone(wallet);
  swapped.holdings.find(h => h.mint === wallet.protect.targetMint).amount += 41.25;
  Object.assign(swapped, { verdict: 'covered', shortBy: 0, spare: 2_000, protect: null });
  function run(statuses, freshAnswers = [swapped]) {
    const shell = mountable('_components/CheckResultShell.jsx', { answer: wallet, checkedWallet: ACCOUNT }, {
      './SwapResultContext.jsx': { SwapResultContext: React.createContext(null) },
      './CopyLinkButton.jsx': () => null, './LastCheckBanner.jsx': () => null, './ProtectFlow.jsx': () => null, './ReminderLink.jsx': () => null,
    });
    const onProtected = shell.find(node => node.props?.value?.onProtected).props.value.onProtected;
    const calls = { status: 0, fresh: 0, protected: 0 };
    const flow = mountable('_components/ProtectFlow.jsx', { answer: wallet, checkedWallet: ACCOUNT, compact: true }, {
      '../../lib/client/wallet.mjs': { ...walletClient, findSessionForAddress: () => session, subscribeWallets: () => () => {}, isMobileBrowser: () => false },
      '../../lib/client/protect.mjs': {
        ...protectClient,
        fetchProtectQuote: async () => ({ quote: { transaction: 'tx', solIn: 0.5, solMax: 0.51, outAmount: '41.250000' }, quotedAt: Date.now() }),
        signAndSendSwap: async () => 'SIGNATURE',
        pollTxConfirmation: async () => ({ confirmed: false, failed: false, timedOut: true }),
        fetchTxStatus: async () => { const next = statuses[calls.status++]; if (next instanceof Error) throw next; return next; },
        fetchFreshCheck: async () => freshAnswers[Math.min(calls.fresh++, freshAnswers.length - 1)],
      },
      './SwapResultContext.jsx': { useSwapResult: () => ({ onProtected: result => { calls.protected++; onProtected(result); } }) },
    }, { AbortController });
    const text = () => flow.html().replace(/<[^>]+>/g, ' ');
    const recheck = () => flow.find(node => isButton(node) && node.props.children === 'Re-check balances').props.onClick();
    return { shell, flow, text, recheck, calls };
  }
  async function toLagged(ui) {
    await ui.flow.find(node => isButton(node) && node.props.className === 'btn-primary').props.onClick();
    await ui.flow.find(node => isButton(node) && node.props.children === 'Approve in Phantom').props.onClick();
    assert.match(ui.text(), /Swap sent, still waiting for Solana confirmation/);
  }

  const ui = run([{ confirmed: false, failed: false, status: 'processed' }, new Error('RPC down'), { confirmed: true, failed: false, status: 'confirmed' }]);
  await toLagged(ui);
  // Still pending: no balance read, no Confirmed label, an honest waiting line.
  await ui.recheck();
  assert.equal(ui.calls.fresh, 0);
  assert.equal(ui.calls.protected, 0);
  assert.match(ui.text(), /Still waiting for Solana confirmation… Check Solscan or re-check in a minute\./);
  assert.doesNotMatch(ui.text(), /Swap confirmed/);
  assert.doesNotMatch(ui.shell.html(), /Confirmed on Solana/);
  // Solana unreachable: still nothing confirmed.
  await ui.recheck();
  assert.equal(ui.calls.protected, 0);
  assert.match(ui.text(), /Could not reach Solana to check the swap/);
  assert.doesNotMatch(ui.shell.html(), /Confirmed on Solana/);
  // Confirmed, and the fresh balances show the swap: now the result says so.
  await ui.recheck();
  assert.equal(ui.calls.protected, 1);
  assert.match(ui.shell.html(), /Confirmed on Solana/);
  assert.match(ui.shell.html(), /href="https:\/\/solscan\.io\/tx\/SIGNATURE"/);

  // Confirmed, but the balances have not caught up yet: stay waiting, never forward the old answer.
  const lagging = run([{ confirmed: true, failed: false, status: 'finalized' }, { confirmed: true, failed: false, status: 'finalized' }], [wallet, swapped]);
  await toLagged(lagging);
  await lagging.recheck();
  assert.equal(lagging.calls.fresh, 1);
  assert.equal(lagging.calls.protected, 0);
  assert.match(lagging.text(), /Swap confirmed\. Balances can take a minute to update\./);
  assert.doesNotMatch(lagging.shell.html(), /Confirmed on Solana/);
  await lagging.recheck();
  assert.equal(lagging.calls.protected, 1);
  assert.match(lagging.shell.html(), /Confirmed on Solana/);

  // Failed on-chain: a clear error, no balance read and no Confirmed label.
  const failed = run([{ confirmed: false, failed: true, message: 'This swap did not go through on Solana. Nothing was swapped.' }]);
  await toLagged(failed);
  await failed.recheck();
  assert.equal(failed.calls.fresh, 0);
  assert.equal(failed.calls.protected, 0);
  assert.match(failed.flow.html(), /data-slot="alert"[^]*This swap did not go through on Solana\. Nothing was swapped\./);
  assert.doesNotMatch(failed.shell.html(), /Confirmed on Solana/);
});

test('a single transaction status read reports pending, confirmed, failed and unreachable', async () => {
  const reply = (body, status = 200) => async url => { assert.match(url, /^\/api\/tx\?sig=SIG$/); return Response.json(body, { status }); };
  assert.deepEqual(await protectClient.fetchTxStatus('SIG', { fetchImpl: reply({ status: 'pending', confirmed: false, failed: false }) }),
    { confirmed: false, failed: false, status: 'pending' });
  assert.deepEqual(await protectClient.fetchTxStatus('SIG', { fetchImpl: reply({ status: 'finalized', confirmed: true, failed: false }) }),
    { confirmed: true, failed: false, status: 'finalized' });
  assert.deepEqual(await protectClient.fetchTxStatus('SIG', { fetchImpl: reply({ status: 'failed', confirmed: false, failed: true, message: 'Nope.' }) }),
    { confirmed: false, failed: true, message: 'Nope.' });
  await assert.rejects(protectClient.fetchTxStatus('SIG', { fetchImpl: reply({ message: 'Could not check Solana right now. Please try again.' }, 502) }), /Could not check Solana/);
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
  assert.equal((html.match(/v4/g) || []).length, 117);
  button(ui, 'With the swap').props.onClick();
  ui.render(); ui.mount();
  html = ui.html();
  assert.match(html, /data-on="after"/);
  assert.match(html, /Short in 9 of the past year&#x27;s 335 stretches of 30 days\./);
  assert.equal((html.match(/v4/g) || []).length, 9);
  assert.match(html, /class="replay-amount">PHP 63\.02</);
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
  const proof = getSwapProof();
  assert.match(ui.html(), /This Protect swap has already run for real/);
  // Two columns, no boxes: the real swap with one verdict and one line, then how signing works.
  assert.match(ui.html(), /<section class="proof card" id="swap-proof"/);
  assert.doesNotMatch(ui.html(), /live-pill|coverage-pill|proof-custody|100% custody|readAt|stretchValues/);
  assert.match(ui.html(), /<span class="proof-holds">0\.25 SOL<\/span>/);
  assert.ok(ui.html().includes(`<p class="verdict proof-verdict" data-verdict="short" aria-live="polite">${verdictHtml(true, 'EUR 4.28')}</p>`));
  assert.match(ui.html(), /<p class="proof-sub">EUR 12 bill · lowest 21-day window: EUR 7\.72 \(4 separate drops; 66 of 344 overlapping windows\)<\/p>/);
  assert.match(ui.html(), /href="https:\/\/solscan\.io\/tx\/3PPYKW3Z[^"]*"[^>]*>Solscan <span aria-hidden="true">↗<\/span>/);
  // The wallet's own year sits under both columns, the same 344 windows the verdict counts.
  assert.equal(proof.wave.values.length, 344);
  assert.match(ui.html(), /<figure class="drawdown is-quiet">/);
  // Signing: the brief's two sentences, the Dialect Blink once the page knows its origin, and never the raw route.
  assert.match(ui.html(), /Signed only in your wallet/);
  assert.match(ui.html(), /Jupiter quotes an exact-output swap into USDC or EURC\. Covered returns the unsigned transaction, and your wallet approves it — nothing is ever deposited\./);
  assert.doesNotMatch(ui.html(), /\/api\/actions\/protect/);
  // The After side: the holdings it ended with, and the bill covered.
  button(ui, 'After').props.onClick();
  assert.match(ui.html(), /<span class="proof-holds">0\.0745 SOL \+ 9\.95 EURC<\/span>/);
  assert.match(ui.html(), /data-verdict="covered"/);
  assert.match(ui.html(), /\(covered in all 344 windows\)/);
  button(ui, 'Before').props.onClick();
  // The stale-quote check waits, folded, under its own summary.
  assert.match(ui.html(), /<details class="proof-stale-check"><summary>Stale-quote protection check<\/summary>/);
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
  await button(ui, 'Verify on Solana').props.onClick();
  let html = ui.html();
  assert.deepEqual(urls, ['/api/swap-proof']);
  assert.match(html, /<p class="proof-read" data-matched="yes"><span class="proof-tick" aria-hidden="true">✓<\/span> Balances match Solana · slot 478,283,730 · read <time dateTime="2026-12-07T00:37:34\.000Z">00:37 UTC<\/time><\/p>/);
  assert.match(html, /data-on="after"/);

  const mismatched = mountable('_components/SwapProofCard.jsx', { proof }, {}, { ...reduced, fetch: reply(true, { ...matched, matches: { before: true, after: false } }) });
  await button(mismatched, 'Verify on Solana').props.onClick();
  assert.match(mismatched.html(), /data-on="before"/);
  assert.match(mismatched.html(), /Solana returns different balances/);

  const down = mountable('_components/SwapProofCard.jsx', { proof }, {}, { ...reduced, fetch: reply(false, { message: 'Solana did not answer just now. The record above is unchanged; try again in a minute.' }) });
  await button(down, 'Verify on Solana').props.onClick();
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

test('the SVG replay supports keyboard inspection with a reduced-motion transition override', () => {
  const ui = mountable('_components/DrawdownChart.jsx', {
    values: [450000, 429931, 470000], bill: 450000, currency: 'ARS', firstStart: '2025-12-07', lastStart: '2025-12-09', window: 21,
  });
  const plot = () => ui.find(node => node.props?.className === 'drawdown-plot');
  plot().props.onKeyDown({ key: 'End', preventDefault() {} });
  assert.match(ui.html(), /<output[^>]*>9–30 Dec: ARS 470,000<\/output>/);
  plot().props.onKeyDown({ key: 'ArrowLeft', preventDefault() {} });
  assert.match(ui.html(), /<output[^>]*>8–29 Dec: ARS 429,931<\/output>/);
  plot().props.onBlur();
  assert.doesNotMatch(ui.html(), /drawdown-read/);
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.match(css, /prefers-reduced-motion: reduce[^]*\.drawdown-path[^\n]*transition: none/);
});

test('a tap on the replay chart shows and keeps its reading, blur clears it, and stand-in prices are named', () => {
  const ui = mountable('_components/DrawdownChart.jsx', {
    values: [450000, 429931, 470000], bill: 450000, currency: 'ARS', firstStart: '2025-12-07', lastStart: '2025-12-09', window: 21,
    filled: [false, true, false],
  });
  const plot = () => ui.find(node => node.props?.className === 'drawdown-plot');
  const at = (clientX, pointerType = 'touch') => ({ clientX, pointerType, currentTarget: { getBoundingClientRect: () => ({ left: 0, width: 300 }) } });
  // A touch does not hover: moving or leaving does nothing, the tap itself picks the stretch.
  plot().props.onPointerMove(at(150));
  assert.doesNotMatch(ui.html(), /drawdown-read/);
  plot().props.onClick(at(150));
  assert.match(ui.html(), /<output[^>]*>8–29 Dec: ARS 429,931, stand-in prices<\/output>/);
  assert.match(ui.html(), /class="drawdown-read"[^>]*>[^]*<span>Stand-in prices<\/span>/);
  plot().props.onPointerLeave(at(150));
  assert.match(ui.html(), /<output[^>]*>8–29 Dec: ARS 429,931, stand-in prices<\/output>/);
  plot().props.onClick(at(299));
  assert.match(ui.html(), /<output[^>]*>9–30 Dec: ARS 470,000<\/output>/);
  assert.doesNotMatch(ui.html(), /Stand-in prices/);
  plot().props.onBlur();
  assert.doesNotMatch(ui.html(), /drawdown-read/);
  // A mouse still reads on hover and clears on leave.
  plot().props.onPointerMove(at(0, 'mouse'));
  assert.match(ui.html(), /<output[^>]*>7–28 Dec: ARS 450,000<\/output>/);
  plot().props.onPointerLeave(at(0, 'mouse'));
  assert.doesNotMatch(ui.html(), /drawdown-read/);
});

const shellStubs = {
  './SwapResultContext.jsx': { SwapResultContext: React.createContext(null) },
  './CopyLinkButton.jsx': () => null, './LastCheckBanner.jsx': () => null, './ProtectFlow.jsx': () => null,
  './ReminderLink.jsx': ({ path }) => React.createElement('a', { className: 'reminder', href: path }, 'Remind me'),
};

test('a confirmed partial swap can still preview its follow-up swap, the share link then names the original check, and a new swap closes the preview', () => {
  const wallet = { ...structuredClone(example), inputs: { ...example.inputs, kind: 'wallet', wallet: ACCOUNT } };
  const partial = structuredClone(wallet);
  Object.assign(partial, { shortBy: 20_000 });
  partial.protect.after = { ...partial.protect.after, verdict: 'covered', shortBy: 0, spare: 1_500, worstStretch: 451_500 };
  const shell = mountable('_components/CheckResultShell.jsx', { answer: wallet, checkedWallet: ACCOUNT }, shellStubs);
  shell.render();
  shell.mount();
  assert.equal(shell.find(node => node.props?.className === 'sr-toggle').props.disabled, false);
  const onProtected = shell.find(node => node.props?.value?.onProtected).props.value.onProtected;
  const toggle = () => shell.find(node => isButton(node) && node.props.className === 'sr-toggle');
  const verdict = () => shell.html().match(/<p class="verdict check-number"[^>]*>.*?<span class="v-amt">([^<]+)<\/span>/)[1];
  const share = () => shell.html().match(/<a class="check-text-link" href="\/card\?[^"]*"[^>]*>[^]*?<\/a>/)[0];
  onProtected({ answer: partial, beforeShort: 62_000, signature: 'SIG1' });
  assert.match(shell.html(), /Confirmed on Solana/);
  assert.equal(verdict(), 'ARS 20,000');
  assert.equal(toggle().props['aria-pressed'], false);
  assert.match(share(), />Share card /);
  toggle().props.onClick();
  assert.equal(toggle().props['aria-pressed'], true);
  assert.equal(verdict(), 'ARS 1,500');
  assert.match(shell.html(), /View before swap/);
  assert.match(share(), /aria-label="Share original check: the card shows this check before the previewed swap"/);
  assert.match(share(), /title="Share original check: the card shows this check before the previewed swap"/);
  assert.match(share(), />Share original check /);
  // The card itself is still the checked answer, never the preview.
  assert.ok(share().includes(cardQuery.buildCardPath(partial, { beforeShort: 62_000 }).replaceAll('&', '&amp;')));
  // A second confirmed swap brings a new answer: its preview starts closed.
  onProtected({ answer: structuredClone(partial), beforeShort: 20_000, signature: 'SIG2' });
  assert.equal(toggle().props['aria-pressed'], false);
  assert.equal(verdict(), 'ARS 20,000');
  assert.match(share(), />Share card /);
});

test('the shell reminder keeps the exchange fee, and its Blink link opens the wallet prompt only on a public https origin', () => {
  const wallet = { ...structuredClone(example), inputs: { ...example.inputs, kind: 'wallet', wallet: ACCOUNT, exchangeFeePct: 1.5 } };
  const at = location => {
    const ui = mountable('_components/CheckResultShell.jsx', { answer: wallet, checkedWallet: ACCOUNT }, shellStubs, { window: { location } });
    ui.render();
    ui.mount();
    return ui.html();
  };
  const live = at({ protocol: 'https:', hostname: 'covered.example', origin: 'https://covered.example' });
  const reminder = live.match(/<a class="reminder" href="([^"]+)"/)[1].replaceAll('&amp;', '&');
  assert.equal(new URL(reminder, 'https://covered.example').searchParams.get('x'), '1.5');
  assert.equal(new URL(reminder, 'https://covered.example').searchParams.get('w'), ACCOUNT);
  assert.ok(live.includes(`href="https://dial.to/?action=${encodeURIComponent('solana-action:https://covered.example/api/actions/protect')}"`));
  assert.doesNotMatch(live, /href="\/api\/actions\/protect"/);
  for (const location of [
    { protocol: 'http:', hostname: 'localhost', origin: 'http://localhost:3000' },
    { protocol: 'https:', hostname: '127.0.0.1', origin: 'https://127.0.0.1' },
  ]) {
    const local = at(location);
    assert.doesNotMatch(local, /dial\.to|\/api\/actions\/protect/);
    assert.match(local, /On the public site, the same swap also opens as a Blink\./);
  }
  // Without a fee the reminder carries no x.
  const plain = mountable('_components/CheckResultShell.jsx', { answer: { ...wallet, inputs: { ...wallet.inputs, exchangeFeePct: 0 } }, checkedWallet: ACCOUNT }, shellStubs);
  assert.doesNotMatch(plain.html().match(/<a class="reminder" href="([^"]+)"/)[1], /[?&]x=/);
});

test('the seeded ARS replay names its original bill date and shows where HUAHUA prices stand in', () => {
  const [ars] = serverCheck.getSamples();
  const ui = mountable('_components/CheckResultShell.jsx', {
    answer: ars, preset: { id: 'ars', label: 'ARS' }, wave: serverCheck.getStretchWave('ars'),
  }, shellStubs);
  const html = ui.html();
  assert.match(html, /<p class="cr-context">Historical replay · ARS 450,000 bill · 21 days · Saved 6 Dec · bill due 27 Dec<\/p>/);
  const details = html.match(/<summary>Replay &amp; price details<\/summary>[^]*?<\/details>/)[0];
  assert.ok(details.includes(format.formatHistoryFill(ars)));
  assert.match(details, /No CoinGecko price for HUAHUA on 10 days/);
  assert.ok(details.includes(format.formatObserved(ars)));
  // Seeded answers have no wallet: no reminder, and the server render never links the bare Blink route.
  assert.doesNotMatch(html, /class="reminder"/);
  assert.doesNotMatch(html, /href="\/api\/actions\/protect"/);
});

test('the worked example names its share link as the original check while either preview control is on', () => {
  const ui = mountable('_components/AnswerDisplay.jsx', { answer: structuredClone(example), mode: 'sample' }, {
    'next/link': 'a',
    './CopyLinkButton.jsx': () => null, './LastCheckBanner.jsx': () => null, './ReminderLink.jsx': () => null,
    './LocalAsOf.jsx': load('_components/LocalAsOf.jsx'),
    './ProtectFlow.jsx': () => null,
  });
  const tools = () => ui.html().match(/<nav class="links-row" aria-label="Answer tools">.*?<\/nav>/)[0];
  assert.match(tools(), />Share card<\/a>/);
  assert.match(tools(), />Download card<\/a>/);
  assert.doesNotMatch(tools(), /original check/);
  // The example fixture has no stretch maps, so the preview control is the swap replay's own switch.
  const replay = () => ui.find(node => typeof node.props?.onChange === 'function' && 'on' in node.props && node.props.after);
  assert.equal(replay().props.on, false);
  replay().props.onChange(true);
  assert.match(tools(), /aria-label="Share original check: the card shows this check before the previewed swap"[^>]*>Share original check<\/a>/);
  // The PNG is the pre-swap verdict: the visible download label says so, not only its accessible name.
  assert.match(tools(), /aria-label="Download original check: the card shows this check before the previewed swap"[^>]*>Download original check<\/a>/);
  assert.doesNotMatch(tools(), />Download card<\/a>/);
  replay().props.onChange(false);
  assert.match(tools(), />Download card<\/a>/);
});

test('a verdict keeps its figure on one line, and the swap proof splits its two columns with a hairline, not a box', () => {
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.match(css, /\.verdict \.v-amt \{ white-space: nowrap; \}/);
  assert.match(css, /\.proof-sign \{ padding: 0 0 0 28px; border-top: 0; border-left: 1px solid var\(--hair\); \}/);
  assert.doesNotMatch(css, /\.proof-custody|\.odo-strip|\.float-card|\.ticker-v/);
});

// The after-swap preview keeps its own stand-in record: the details and the chart name stand-in prices for the swap.
function previewWithStandIns() {
  const answer = { ...structuredClone(example), inputs: { ...example.inputs, kind: 'wallet', wallet: ACCOUNT } };
  const jup = answer.holdings.find(h => h.symbol === 'JUP');
  const fillMap = '0'.repeat(40) + '111' + '0'.repeat(answer.funnel.windowsChecked - 43);
  Object.assign(answer.protect.after, {
    fillMap, filledStretches: 3,
    estimated: [{ mint: jup.mint, symbol: 'JUP', missingDays: 2, ranges: [{ from: '2026-01-14', to: '2026-01-15' }] }],
    observed: { ...answer.funnel.observed, stretches: answer.funnel.windowsChecked - 3, worstIsObserved: true },
  });
  return answer;
}

test('the after-swap answer reads the swap\'s own stand-in record, and a stored example falls back to its wave', () => {
  const answer = previewWithStandIns();
  assert.equal(format.formatHistoryFill(answer), '');
  const after = format.afterSwapAnswer(answer);
  assert.equal(after.funnel.fillMap, answer.protect.after.fillMap);
  assert.equal(after.verdict, answer.protect.after.verdict);
  assert.equal(after.funnel.worstStretch, answer.protect.after.worstStretch);
  assert.match(format.formatHistoryFill(after), /^No CoinGecko price for JUP on .+, so in 3 of 344 stretches its own worst 21 days stand in\.$/);
  assert.equal(format.formatObserved(after), '341 of 344 stretches use real CoinGecko prices only, the worst one included.');
  assert.equal(format.afterSwapAnswer({ ...answer, protect: { ...answer.protect, possible: false } }), null);
  assert.equal(format.afterSwapAnswer({ ...answer, protect: null }), null);
  // Stored examples keep no after-swap record: the stretch wave's after map says where the kept tokens stand in.
  const [ars, tryAnswer] = serverCheck.getSamples();
  const arsWave = serverCheck.getStretchWave('ars');
  assert.ok(arsWave.afterFillMap.includes('1'));
  const arsAfter = format.afterSwapAnswer(ars, arsWave.afterFillMap);
  const standIns = arsWave.afterFillMap.split('1').length - 1;
  assert.match(format.formatHistoryFill(arsAfter), new RegExp(`^No CoinGecko price for HUAHUA on 10 days .+, so in ${standIns} of 344 stretches`));
  const tryWave = serverCheck.getStretchWave(tryAnswer.inputs.sampleId);
  assert.ok(!tryWave.afterFillMap.includes('1'));
  assert.equal(format.formatObserved(format.afterSwapAnswer(tryAnswer, tryWave.afterFillMap)), `All ${tryAnswer.funnel.windowsChecked} stretches use real CoinGecko prices only.`);
});

test('previewing the swap keeps the stand-in and real-price lines in Replay & price details, for the swapped wallet', () => {
  const answer = previewWithStandIns();
  const shell = mountable('_components/CheckResultShell.jsx', { answer, checkedWallet: ACCOUNT }, shellStubs);
  const details = () => shell.html().match(/<summary>Replay &amp; price details<\/summary>[^]*?<\/details>/)[0];
  const toggle = () => shell.find(node => isButton(node) && node.props.className === 'sr-toggle');
  assert.doesNotMatch(details(), /With the previewed swap|No CoinGecko price for JUP/);
  assert.match(details(), /All 344 stretches use real CoinGecko prices only\./);
  toggle().props.onClick();
  const after = format.afterSwapAnswer(answer);
  const shown = details();
  assert.match(shown, /<p class="check-details-lead">With the previewed swap:<\/p><p>No CoinGecko price for JUP on [^<]+, so in 3 of 344 stretches its own worst 21 days stand in\.<\/p>/);
  assert.ok(shown.includes(format.formatObserved(after)));
  assert.doesNotMatch(shown, /All 344 stretches use real CoinGecko prices only\./);
  toggle().props.onClick();
  assert.doesNotMatch(details(), /With the previewed swap|No CoinGecko price for JUP/);
});

test('the previewed ARS example keeps the HUAHUA stand-in in its details and on the chart\'s after-swap curve', () => {
  const [ars] = serverCheck.getSamples();
  const wave = serverCheck.getStretchWave('ars');
  const shell = mountable('_components/CheckResultShell.jsx', { answer: ars, preset: { id: 'ars', label: 'ARS' }, wave }, shellStubs);
  shell.find(node => isButton(node) && node.props.className === 'sr-toggle').props.onClick();
  const details = shell.html().match(/<summary>Replay &amp; price details<\/summary>[^]*?<\/details>/)[0];
  assert.match(details, /With the previewed swap:<\/p><p>No CoinGecko price for HUAHUA on 10 days/);
  // A fresh answer carries the after map itself; the chart's after curve flags the same stretches either way.
  for (const [answer, chartWave] of [[ars, wave], [{ ...ars, protect: { ...ars.protect, after: { ...ars.protect.after, fillMap: wave.afterFillMap } } }, { ...wave, afterFillMap: undefined }]]) {
    const Replay = load('_components/ReplayDrawdown.jsx', { './DrawdownChart.jsx': () => null });
    const chart = Replay({ answer, wave: chartWave, showAfter: true, quiet: true }).props;
    assert.deepEqual(chart.afterFilled, drawdown.fillFlags(wave.afterFillMap));
    const ui = mountable('_components/DrawdownChart.jsx', chart);
    const i = wave.afterFillMap.indexOf('1');
    const n = chart.values.length;
    ui.find(node => node.props?.className === 'drawdown-plot').props.onClick({ clientX: i * 300 / (n - 1), pointerType: 'touch', currentTarget: { getBoundingClientRect: () => ({ left: 0, width: 300 }) } });
    assert.match(ui.html(), /<output[^>]*>[^<]+: ARS [\d,]+, stand-in prices<\/output>/);
    assert.match(ui.html(), /<span>Stand-in prices<\/span>/);
  }
});

test('the TRY and PHP examples\' check-in and reminder links carry their preset, and /check opens that example', async () => {
  const links = (answer, mode = 'sample') => {
    const seen = {};
    const ui = mountable('_components/AnswerDisplay.jsx', { answer, mode, checkedWallet: mode === 'wallet' ? ACCOUNT : undefined }, {
      'next/link': ({ prefetch, ...props }) => React.createElement('a', props),
      './CopyLinkButton.jsx': ({ path }) => { seen.copy = path; return null; },
      './ReminderLink.jsx': ({ path }) => { seen.reminder = path; return null; },
      './LastCheckBanner.jsx': () => null, './LocalAsOf.jsx': load('_components/LocalAsOf.jsx'), './ProtectFlow.jsx': () => null,
    });
    const html = ui.html();
    seen.own = html.match(/<a [^>]*own-wallet-link[^>]*>/)?.[0].match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&');
    seen.protect = html.match(/<a [^>]*btn-primary[^>]*>Protect /)?.[0].match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&');
    return seen;
  };
  const samples = serverCheck.getSamples();
  for (const id of ['try', 'php']) {
    const answer = samples.find(s => s.inputs.sampleId === id);
    const { currency, bill, dueDate } = answer.inputs;
    const seen = links(answer);
    const checkIn = `/check?s=${id}&c=${currency}&b=${bill}&d=${dueDate}`;
    assert.equal(seen.copy, checkIn);
    assert.equal(seen.own, checkIn);
    assert.equal(seen.protect, answer.shortBy > 0 ? checkIn : undefined);
    const reminder = new URL(seen.reminder, 'https://covered.example');
    assert.equal(reminder.pathname, '/api/reminder.ics');
    assert.equal([...reminder.searchParams.keys()][0], 's');
    assert.equal(reminder.searchParams.get('s'), id);
    assert.equal(reminder.searchParams.get('c'), currency);
    // Opening the check-in link shows this example's replay beside the copied form, not the default ARS one.
    let shell, form;
    const CheckPage = load('check/page.jsx', {
      'next/link': 'a',
      '../_components/CheckResultShell.jsx': props => { shell = props; return null; },
      '../_components/Footer.jsx': () => null,
      './CheckForm.jsx': props => { form = props; return null; },
    });
    const query = Object.fromEntries(new URL(checkIn, 'https://covered.example').searchParams);
    renderToStaticMarkup(await CheckPage({ searchParams: Promise.resolve(query) }));
    assert.equal(shell.preset.id, id);
    assert.equal(shell.answer.inputs.sampleId, id);
    assert.equal(form.initial.currency, currency);
    assert.equal(form.activePreset, id);
  }
  // The own wallet's links never gain an s.
  const own = links({ ...structuredClone(example), inputs: { ...example.inputs, kind: 'wallet', wallet: ACCOUNT } }, 'wallet');
  assert.doesNotMatch(own.reminder, /[?&]s=/);
  assert.doesNotMatch(own.copy, /[?&]s=/);
});

test('the bill label takes the first corner the curve leaves clear, and stays above right when none is', () => {
  const { PLOT_WIDTH: W, PLOT_HEIGHT: H, billLabelPlace } = drawdown;
  const line = (n, y) => Array.from({ length: n }, (_, i) => [i * W / (n - 1), y(i, n)]);
  // Far above the bill everywhere: the usual place.
  assert.deepEqual(billLabelPlace(line(50, () => 20), 150), ['above', 'right']);
  // Ending just over the bill at the right: below right.
  assert.deepEqual(billLabelPlace(line(50, (i, n) => i > n * 0.7 ? 140 : 20), 150), ['below', 'right']);
  // Hugging the bill on both sides at the right, clear at the left.
  assert.deepEqual(billLabelPlace(line(50, (i, n) => i > n * 0.5 ? (i % 2 ? 140 : 160) : 20), 150), ['above', 'left']);
  // A bill near the bottom edge never puts the label below the plot.
  assert.deepEqual(billLabelPlace(line(50, (i, n) => i > n * 0.5 ? 185 : 20), 190), ['above', 'left']);
  // Nowhere clear: above right, as before, even when the curve dips under the bill less at the left.
  assert.deepEqual(billLabelPlace(line(50, (i) => (i % 2 ? 140 : 160)), 150), ['above', 'right']);
  assert.deepEqual(billLabelPlace(line(50, (i, n) => i < n * 0.4 ? (i % 4 ? 140 : 160) : i % 2 ? 140 : 160), 150), ['above', 'right']);
  // The ARS example's curves end right at its bill; its label moves off both, and the chart says where.
  const [ars] = serverCheck.getSamples();
  const wave = serverCheck.getStretchWave('ars');
  const scale = drawdown.drawdownScale(wave.values, wave.after, ars.inputs.bill);
  const points = [...drawdown.drawdownPoints(wave.values, scale), ...drawdown.drawdownPoints(wave.after, scale)];
  const billY = drawdown.drawdownBillY(ars.inputs.bill, scale);
  const place = billLabelPlace(points, billY);
  assert.notDeepEqual(place, ['above', 'right']);
  const html = renderToStaticMarkup(React.createElement(load('_components/DrawdownChart.jsx'), {
    values: wave.values, after: wave.after, bill: ars.inputs.bill, currency: 'ARS', window: 21, quiet: true,
  }));
  assert.match(html, new RegExp(`class="drawdown-bill" data-v="${place[0]}" data-h="${place[1]}"`));
  assert.ok(H > 0);
});

test('on /check the TRY example names its separate drops and says it is an example wallet; every example offers a reminder counted from today; the euro swap links the second bill', async () => {
  const Check = load('check/page.jsx', {
    '../_components/Footer.jsx': () => null,
    '../_components/CheckResultShell.jsx': checkResultComponent(),
    './CheckForm.jsx': load('check/CheckForm.jsx', formImports),
  });
  const page = async searchParams => renderToStaticMarkup(await Check({ searchParams: Promise.resolve(searchParams) }));
  const reminderRoute = await import('../app/api/reminder.ics/route.js');
  const today = new Date().toISOString().slice(0, 10);
  const tryHtml = await page({ s: 'try' });
  assert.match(tryHtml, /<p class="cr-sub">Lowest past year: TRY 9,155 · 3 separate drops \(39 of 351 overlapping windows\)<\/p>/);
  assert.match(tryHtml, /<p class="cr-sub">Example wallet · CoinGecko replay · Swap previewed from a saved quote, not made<\/p>/);
  // Swap & Blink details stand open on an example, the only open disclosure.
  assert.deepEqual([...tryHtml.matchAll(/<details class="check-details"( open="")?>\s*<summary>([^<]+)<\/summary>/g)].map(m => [m[2], Boolean(m[1])]),
    [['Holdings (3 tokens)', false], ['Swap &amp; Blink details', true], ['Replay &amp; price details', false]]);
  for (const [id, currency, bill, days] of [['try', 'TRY', '12000', 14], ['eur', 'EUR', '12', 21], ['ars', 'ARS', '450000', 21]]) {
    const html = id === 'try' ? tryHtml : await page({ s: id });
    const path = html.match(/href="(\/api\/reminder\.ics\?[^"]+)"/)[1].replaceAll('&amp;', '&');
    const q = new URL(path, 'https://covered.example').searchParams;
    assert.deepEqual([q.get('s'), q.get('c'), q.get('b'), q.get('w')], [id, currency, bill, null]);
    assert.ok(q.get('d') > today && Date.parse(q.get('d')) - Date.parse(today) <= (days + 2) * 86_400_000, q.get('d'));
    const res = reminderRoute.GET(new Request(`https://covered.example${path}`));
    assert.equal(res.status, 200);
    assert.match((await res.text()).replace(/\r\n /g, ''), new RegExp(`URL:https://covered\\.example/check\\?s=${id}&`));
  }
  const eur = await page({ s: 'eur' });
  assert.match(eur, /<a class="check-text-link" href="\/check\?s=try#replay">Second bill: TRY 12,000 in 14 days <svg[^>]*lucide-arrow-right/);
  assert.match(eur, /CoinGecko replay · No wallet needed/);
  assert.doesNotMatch(eur, /Example wallet · CoinGecko replay/);
  assert.doesNotMatch(tryHtml, /Second bill/);
});

test('the Blink preview draws the live action metadata for this bill: its card, title, fields and button, with nothing to sign', async () => {
  const { createProtectActionHandlers } = await import('../lib/server/protect-swap.mjs');
  const meta = await (await createProtectActionHandlers().GET(new Request('https://covered.example/api/actions/protect'))).json();
  const calls = [];
  const ui = mountable('_components/BlinkPreview.jsx', { currency: 'TRY', amount: '12000' }, {},
    { fetch: async url => { calls.push(url); return new Response(JSON.stringify(meta)); } });
  assert.equal(ui.html(), '');
  ui.mount();
  await new Promise(resolve => setTimeout(resolve, 0));
  const html = ui.html();
  assert.deepEqual(calls, ['/api/actions/protect']);
  assert.match(html, /<img class="blink-icon" src="https:\/\/covered\.example\/card"/);
  assert.match(html, /<p class="blink-title">Protect a bill in your currency<\/p>/);
  assert.match(html, /<small>Currency<\/small>TRY — Turkish lira<\/span><span class="blink-field"><small>Amount in your currency<\/small>12000<\/span>/);
  assert.match(html, /<span class="blink-button" aria-hidden="true">Protect bill<\/span>/);
  assert.match(html, /Blink preview, read from <code>\/api\/actions\/protect<\/code>\. Your wallet signs in a Blink client\./);
  assert.doesNotMatch(html, /<button|<form|<input|<a /);
  // A failed read leaves no preview behind.
  const failed = mountable('_components/BlinkPreview.jsx', { currency: 'EUR', amount: '12' }, {}, { fetch: async () => new Response('', { status: 503 }) });
  failed.html(); failed.mount();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(failed.html(), '');
});
