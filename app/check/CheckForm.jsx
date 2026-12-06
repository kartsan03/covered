'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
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

// Quick picks under the date field; days are counted from today (UTC), the same as the date bounds.
const DUE_PICKS = [{ days: 7, label: 'In 1 week' }, { days: 14, label: 'In 2 weeks' }, { days: 30, label: 'In 30 days' }];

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
  const [dueDate, setDueDate] = useState(initial.dueDate || '');
  const [wallet, setWallet] = useState(initial.wallet || '');
  const [connectedWallet, setConnectedWallet] = useState(null);

  const [wallets, setWallets] = useState([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [walletMsg, setWalletMsg] = useState('');
  const [mobile, setMobile] = useState(false);
  const [origin, setOrigin] = useState('');
  const [nowMs, setNowMs] = useState(null);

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

  function onCurrencySelect(event) {
    const next = event.target.value;
    setCurrency(next);
    onCurrencyChange?.(next);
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

  return (
    <form className="bill-card" method="GET" action="/check" onSubmit={onSubmit} noValidate>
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
        <p className="bill-row-label meta">Bill</p>
        <div className="bill-money-inputs">
          <div className="field">
            <Label className="field-label" htmlFor="field-currency">Currency</Label>
            <select
              id="field-currency"
              name="c"
              className="field-input"
              value={currency}
              onChange={onCurrencySelect}
            >
              {CURRENCIES.map(c => (
                <option key={c.code} value={c.code}>
                  {c.code} {'\u2014'} {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <Label className="field-label" htmlFor="field-bill">Amount ({currency})</Label>
            <Input
              ref={billInputRef}
              id="field-bill"
              name="b"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className="field-input"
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
        <Label className="bill-row-label meta" htmlFor="field-due">Due</Label>
        <Input
          id="field-due"
          name="d"
          type="date"
          min={minDate}
          max={maxDate}
          className="field-input"
          value={dueDate}
          onChange={e => setDueDate(e.target.value)}
          aria-describedby={dueDateHint ? 'due-date-hint' : undefined}
        />
        {minDate ? (
          <div className="due-picks" role="group" aria-label="Quick due dates">
            {DUE_PICKS.map(({ days, label }) => {
              const iso = addUtcDays(minDate, days);
              if (maxDate && iso > maxDate) return null;
              return (
                <Button
                  key={days}
                  type="button"
                  variant={dueDate === iso ? 'secondary' : 'outline'}
                  size="sm"
                  className="due-pick"
                  aria-pressed={dueDate === iso}
                  onClick={() => setDueDate(iso)}
                >
                  {label}
                </Button>
              );
            })}
          </div>
        ) : null}
        {dueDateHint ? <FieldDescription className="meta" id="due-date-hint">{dueDateHint}</FieldDescription> : null}
        {!isPending && errors.dueDate ? (
          <FieldError className="field-error">{errors.dueDate}</FieldError>
        ) : null}
      </div>

      <div className="bill-row">
        <div className="bill-row-head">
          <Label className="bill-row-label meta" htmlFor="field-wallet">Paid from</Label>
          {browseLinks ? (
            <div className="wallet-controls">
              <Button asChild variant="outline"><a className="btn-secondary" href={browseLinks.phantom}>Open in Phantom</a></Button>
              <Button asChild variant="outline"><a className="btn-secondary" href={browseLinks.solflare}>Open in Solflare</a></Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="btn-secondary"
              onClick={onConnectClick}
              disabled={connecting}
            >
              {connecting ? 'Connecting…' : connectedWallet ? 'Use another wallet' : 'Connect wallet'}
            </Button>
          )}
        </div>

        {connectedWallet ? (
          <p className="base" role="status">
            Connected: {connectedWallet.name} {'\u00b7'} <span className="code">{shortHash(connectedWallet.address, 4, 3)}</span>. Covered can only see balances; it cannot move money.
          </p>
        ) : null}

        {pickerOpen && wallets.length > 0 ? (
          <div className="wallet-controls">
            {wallets.map(w => (
              <Button
                key={w.name}
                type="button"
                variant="outline"
                className="btn-secondary"
                onClick={() => handleConnect(w)}
                disabled={connecting}
              >
                {w.name}
              </Button>
            ))}
          </div>
        ) : null}

        {walletMsg ? <p className="meta">{walletMsg}</p> : null}

        <Input
          id="field-wallet"
          name="w"
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste a Solana address"
          className="field-input code"
          value={wallet}
          onChange={e => {
            setWallet(e.target.value);
            if (e.target.value.trim() !== connectedWallet?.address) setConnectedWallet(null);
          }}
        />
        <FieldDescription className="meta">Phantom, Solflare or another Solana wallet</FieldDescription>
        {!isPending && errors.wallet ? (
          <FieldError className="field-error">{errors.wallet}</FieldError>
        ) : null}
      </div>

      <div className="bill-row bill-action">
        <div className="submit-line">
          <Button type="submit" size="lg" className="btn-primary bill-submit" disabled={isPending}>
            {isPending ? <><Spinner />Checking your wallet{'\u2026'}</> : 'Check this bill'}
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
