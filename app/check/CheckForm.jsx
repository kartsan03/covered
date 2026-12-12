'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, ChevronDown, Search, SlidersHorizontal, Wallet } from 'lucide-react';
import { CURRENCIES } from '../../lib/currencies.mjs';
import { readLastCheckedWallet } from '../../lib/client/last-check.mjs';
import {
  buildWalletBrowseLinks,
  connectWallet,
  isMobileBrowser,
  isUserRejection,
  subscribeWallets,
} from '../../lib/client/wallet.mjs';
import {
  buildCheckPath,
  buildCheckSubmission,
  currencyForLocale,
  formatBillInput,
  resolveCheckNavigation,
  stripBillFormatting,
} from '../../lib/ui/check-input.mjs';
import { shortHash } from '../../lib/ui/base58.mjs';
import { addUtcDays, formatDueDateHint } from '../../lib/ui/format.mjs';
import { Alert, AlertDescription } from '../_components/ui/alert.jsx';
import { Button } from '../_components/ui/button.jsx';
import { FieldDescription, FieldError } from '../_components/ui/field.jsx';
import { Input } from '../_components/ui/input.jsx';
import { Label } from '../_components/ui/label.jsx';
import { Spinner } from '../_components/ui/spinner.jsx';

// The bill currencies most people pick, one tap each; the other 38 sit behind "More". USD is not here because the
// live check measures bills in a local currency and USDC already is the dollar.
const QUICK_CURRENCIES = ['EUR', 'ARS', 'TRY', 'PHP', 'NGN', 'BRL'];
// Due-date windows, counted in days from today (UTC) like the date bounds. A new check starts on 21 days, the window
// the home page's cohort is measured on; an exact date up to a year out sits under Options.
const WINDOWS = [7, 14, 21, 30];
const DEFAULT_WINDOW = 21;

function windowDate(minDate, maxDate, days) {
  if (!minDate) return '';
  const iso = addUtcDays(minDate, days);
  return maxDate && iso > maxDate ? '' : iso;
}

export default function CheckForm({
  initial = {},
  minDate,
  maxDate,
  errors = {},
  formError = '',
  currentPath = '',
  besideSubmit = null,
  onCurrencyChange,
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [currency, setCurrency] = useState(initial.currency || 'ARS');
  const [bill, setBill] = useState(formatBillInput(initial.bill || ''));
  const [dueDate, setDueDate] = useState(initial.dueDate || windowDate(minDate, maxDate, DEFAULT_WINDOW));
  const [wallet, setWallet] = useState(initial.wallet || '');
  const [connectedWallet, setConnectedWallet] = useState(null);

  const [wallets, setWallets] = useState([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [walletMsg, setWalletMsg] = useState('');
  const [mobile, setMobile] = useState(false);
  const [origin, setOrigin] = useState('');
  const [nowMs, setNowMs] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [query, setQuery] = useState('');
  // Options start open when the date in play is not one of the window pills, or when the date needs fixing.
  const [optionsOpen, setOptionsOpen] = useState(() => Boolean(errors.dueDate)
    || Boolean(initial.dueDate && !WINDOWS.some(days => windowDate(minDate, maxDate, days) === initial.dueDate)));

  const billInputRef = useRef(null);
  const pendingCaretRef = useRef(null);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  useEffect(() => {
    if (!initial.currency) {
      const detected = currencyForLocale(navigator.language);
      setCurrency(detected);
      onCurrencyChange?.(detected);
    }
  }, [initial.currency]);

  useEffect(() => {
    if (!initial.wallet) {
      let storage = null;
      try {
        storage = typeof window !== 'undefined' ? window.localStorage : null;
      } catch {
        storage = null;
      }
      const lastWallet = readLastCheckedWallet(storage);
      if (lastWallet) setWallet(current => current || lastWallet);
    }
  }, [initial.wallet]);

  useEffect(() => {
    setMobile(isMobileBrowser());
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
    return subscribeWallets(setWallets);
  }, []);

  useEffect(() => {
    if (errors.dueDate) setOptionsOpen(true);
  }, [errors.dueDate]);

  useEffect(() => {
    const pos = pendingCaretRef.current;
    if (pos == null) return;
    pendingCaretRef.current = null;
    const el = billInputRef.current;
    if (el && typeof el.setSelectionRange === 'function') {
      el.setSelectionRange(pos, pos);
    }
  }, [bill]);

  async function handleConnect(chosen) {
    setConnecting(true);
    setWalletMsg('');
    try {
      const connected = await connectWallet(chosen);
      setWallet(connected.address);
      setConnectedWallet({ name: connected.wallet.name, address: connected.address });
      setPickerOpen(false);
    } catch (err) {
      if (isUserRejection(err)) {
        setWalletMsg('You cancelled in your wallet. Nothing was sent.');
      } else {
        setWalletMsg('Could not connect to that wallet. Paste your address below instead.');
      }
    } finally {
      setConnecting(false);
    }
  }

  function onConnectClick() {
    setWalletMsg('');
    if (wallets.length === 0) {
      setWalletMsg('No Solana wallet found in this browser. Paste an address below.');
      return;
    }
    if (wallets.length === 1) {
      return handleConnect(wallets[0]);
    }
    setPickerOpen(open => !open);
  }

  function pickCurrency(next) {
    setCurrency(next);
    onCurrencyChange?.(next);
  }

  function pickFromMore(next) {
    pickCurrency(next);
    setMoreOpen(false);
    setQuery('');
  }

  function onBillChange(event) {
    const raw = event.target.value;
    const formatted = formatBillInput(raw);
    const caret = event.target.selectionStart;
    if (typeof caret === 'number' && formatted !== raw) {
      const nonCommaBefore = raw.slice(0, caret).replace(/,/g, '').length;
      let nextPos = 0;
      let seen = 0;
      while (nextPos < formatted.length && seen < nonCommaBefore) {
        if (formatted[nextPos] !== ',') seen++;
        nextPos++;
      }
      pendingCaretRef.current = nextPos;
    }
    setBill(formatted);
  }

  function submitCheck() {
    if (isPending) return;
    const targetPath = buildCheckSubmission({ currency, bill, dueDate, wallet });
    const currentLocation = typeof window !== 'undefined' && typeof window.location?.pathname === 'string'
      ? `${window.location.pathname}${window.location.search || ''}`
      : currentPath;
    const nav = resolveCheckNavigation(targetPath, currentLocation);
    startTransition(() => {
      if (nav.action === 'refresh') {
        router.refresh();
      } else {
        router.push(nav.path);
      }
    });
  }

  function onSubmit(event) {
    event.preventDefault();
    submitCheck();
  }

  const browseLinks = mobile && wallets.length === 0 && origin
    ? buildWalletBrowseLinks(
      `${origin}${buildCheckPath({ currency, bill: stripBillFormatting(bill), dueDate: dueDate.trim(), wallet: wallet.trim() })}`,
      origin,
    )
    : null;
  const dueDateHint = nowMs == null ? '' : formatDueDateHint(dueDate, nowMs);
  const chips = QUICK_CURRENCIES.includes(currency) ? QUICK_CURRENCIES : [...QUICK_CURRENCIES, currency];
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? CURRENCIES.filter(c => c.code.toLowerCase().includes(needle) || c.name.toLowerCase().includes(needle))
    : CURRENCIES;
  const walletLabel = connecting ? 'Connecting…' : connectedWallet ? 'Use another wallet' : 'Connect wallet';

  return (
    <form className="bill-card check-form" method="GET" action="/check" onSubmit={onSubmit} noValidate>
      {!isPending && formError ? (
        <div className="bill-row">
          <div className="inline-actions">
            <Alert variant="destructive" className="status-msg base"><AlertDescription>{formError}</AlertDescription></Alert>
            <Button type="button" variant="outline" className="btn-secondary" onClick={submitCheck}>
              Try again
            </Button>
          </div>
        </div>
      ) : null}

      <div className="bill-row">
        <p className="cf-label" id="cf-currency-label">Bill currency</p>
        <input type="hidden" id="field-currency" name="c" value={currency} />
        <div className="cf-chips" role="group" aria-labelledby="cf-currency-label">
          {chips.map(code => (
            <button key={code} type="button" className="cf-chip" aria-pressed={currency === code} onClick={() => pickCurrency(code)}>
              {code}
            </button>
          ))}
          <button
            type="button"
            className="cf-chip cf-chip-more"
            aria-expanded={moreOpen}
            aria-controls="cf-more"
            onClick={() => setMoreOpen(open => !open)}
          >
            More ({CURRENCIES.length})<ChevronDown aria-hidden="true" />
          </button>
        </div>
        {moreOpen ? (
          <div className="cf-more" id="cf-more">
            <div className="cf-search">
              <Search aria-hidden="true" />
              <Input
                type="search"
                aria-label="Search currencies"
                placeholder={`Search ${CURRENCIES.length} currencies`}
                autoComplete="off"
                className="field-input cf-search-input"
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
            </div>
            {matches.length ? (
              <ul className="cf-cur-grid">
                {matches.map(c => (
                  <li key={c.code}>
                    <button type="button" className="cf-cur" aria-pressed={currency === c.code} onClick={() => pickFromMore(c.code)}>
                      <b>{c.code}</b><span>{c.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="cf-hint">No currency matches {'“'}{query.trim()}{'”'}.</p>
            )}
          </div>
        ) : null}

        <div className="cf-amount-field">
          <Label className="cf-label" htmlFor="field-bill">Amount</Label>
          <div className="cf-amount">
            <span className="cf-amount-code" aria-hidden="true">{currency}</span>
            <Input
              ref={billInputRef}
              id="field-bill"
              name="b"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className="field-input cf-amount-input"
              value={bill}
              onChange={onBillChange}
            />
          </div>
        </div>
        {!isPending && errors.currency ? (
          <FieldError className="field-error">{errors.currency}</FieldError>
        ) : null}
        {!isPending && errors.bill ? (
          <FieldError className="field-error">{errors.bill}</FieldError>
        ) : null}
      </div>

      <div className="bill-row">
        <div className="cf-row-head">
          <p className="cf-label" id="cf-window-label">Due in</p>
          <button
            type="button"
            className="cf-options"
            aria-expanded={optionsOpen}
            aria-controls="cf-options-panel"
            onClick={() => setOptionsOpen(open => !open)}
          >
            <SlidersHorizontal aria-hidden="true" />Options
          </button>
        </div>
        {minDate ? (
          <div className="cf-pills" role="group" aria-labelledby="cf-window-label">
            {WINDOWS.map(days => {
              const iso = windowDate(minDate, maxDate, days);
              if (!iso) return null;
              return (
                <button
                  key={days}
                  type="button"
                  className="cf-pill"
                  aria-label={`In ${days} days`}
                  aria-pressed={dueDate === iso}
                  onClick={() => setDueDate(iso)}
                >
                  {`${days}d`}
                </button>
              );
            })}
          </div>
        ) : null}
        {dueDateHint ? <FieldDescription className="cf-hint" id="due-date-hint">{dueDateHint}</FieldDescription> : null}
        <div className="cf-options-panel" id="cf-options-panel" hidden={!optionsOpen}>
          <Label className="cf-label cf-label-sm" htmlFor="field-due">Exact due date</Label>
          <Input
            id="field-due"
            name="d"
            type="date"
            min={minDate}
            max={maxDate}
            className="field-input cf-date"
            value={dueDate}
            onChange={e => setDueDate(e.target.value)}
            aria-describedby={dueDateHint ? 'due-date-hint' : undefined}
          />
          <p className="cf-hint">Any day up to a year from today.</p>
        </div>
        {!isPending && errors.dueDate ? (
          <FieldError className="field-error">{errors.dueDate}</FieldError>
        ) : null}
      </div>

      <div className="bill-row">
        <Label className="cf-label" htmlFor="field-wallet">Paid from</Label>
        {browseLinks ? (
          <div className="cf-wallet-links">
            <a className="cf-wallet-btn" href={browseLinks.phantom}><span className="cf-wallet-ico" aria-hidden="true"><Wallet /></span><span className="cf-wallet-name">Open in Phantom</span></a>
            <a className="cf-wallet-btn" href={browseLinks.solflare}><span className="cf-wallet-ico" aria-hidden="true"><Wallet /></span><span className="cf-wallet-name">Open in Solflare</span></a>
          </div>
        ) : (
          <button type="button" className="cf-wallet-btn" onClick={onConnectClick} disabled={connecting}>
            <span className="cf-wallet-ico" aria-hidden="true"><Wallet /></span>
            <span className="cf-wallet-name">{walletLabel}</span>
            <ArrowRight className="cf-wallet-go" aria-hidden="true" />
          </button>
        )}
        <FieldDescription className="cf-hint">Phantom, Solflare or another Solana wallet</FieldDescription>

        {connectedWallet ? (
          <p className="cf-connected" role="status">
            Connected: {connectedWallet.name} {'·'} <span className="code">{shortHash(connectedWallet.address, 4, 3)}</span>. Covered can only see balances; it cannot move money.
          </p>
        ) : null}

        {pickerOpen && wallets.length > 0 ? (
          <div className="cf-chips" role="group" aria-label="Detected wallets">
            {wallets.map(w => (
              <button key={w.name} type="button" className="cf-chip" onClick={() => handleConnect(w)} disabled={connecting}>
                {w.name}
              </button>
            ))}
          </div>
        ) : null}

        {walletMsg ? <p className="cf-hint" role="status">{walletMsg}</p> : null}

        <p className="cf-or" aria-hidden="true"><span>or paste an address</span></p>
        <Input
          id="field-wallet"
          name="w"
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste a Solana address"
          className="field-input code cf-address"
          value={wallet}
          onChange={e => {
            setWallet(e.target.value);
            if (e.target.value.trim() !== connectedWallet?.address) setConnectedWallet(null);
          }}
        />
        {!isPending && errors.wallet ? (
          <FieldError className="field-error">{errors.wallet}</FieldError>
        ) : null}
      </div>

      <div className="bill-row bill-action">
        <div className="submit-line">
          <Button type="submit" size="lg" className="btn-primary bill-submit" disabled={isPending}>
            {isPending ? <><Spinner />Checking your wallet{'…'}</> : 'Check this bill'}
          </Button>
          {besideSubmit}
        </div>
        <p className="base secondary">
          We only read balances. Nothing moves unless you approve a swap later.
        </p>
        {isPending ? <p className="meta" role="status">This can take up to 30 seconds the first time.</p> : null}
      </div>
    </form>
  );
}
