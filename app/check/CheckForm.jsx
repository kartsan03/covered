'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ChevronDown, Wallet } from 'lucide-react';
import { CURRENCIES } from '../../lib/currencies.mjs';
import { readLastCheckedWallet } from '../../lib/client/last-check.mjs';
import { buildWalletBrowseLinks, connectWallet, isMobileBrowser, isUserRejection, readConnectedWallet, subscribeConnectedWallet, subscribeWallets } from '../../lib/client/wallet.mjs';
import { ambiguousBillMessage, buildCheckPath, buildCheckSubmission, currencyForLocale, editBillInput, formatBillInput, resolveCheckNavigation, stripBillFormatting } from '../../lib/ui/check-input.mjs';
import { shortHash } from '../../lib/ui/base58.mjs';
import { addUtcDays, formatDueDateHint } from '../../lib/ui/format.mjs';
import { Alert, AlertDescription } from '../_components/ui/alert.jsx';
import { Button } from '../_components/ui/button.jsx';
import { FieldError } from '../_components/ui/field.jsx';
import { Input } from '../_components/ui/input.jsx';
import { Label } from '../_components/ui/label.jsx';
import { Spinner } from '../_components/ui/spinner.jsx';

const WINDOWS = [7, 14, 21, 30];

function windowDate(minDate, maxDate, days) {
  if (!minDate) return '';
  const iso = addUtcDays(minDate, days);
  return maxDate && iso > maxDate ? '' : iso;
}

export default function CheckForm({
  initial = {}, minDate, maxDate, errors = {}, formError = '', currentPath = '', besideSubmit = null, onCurrencyChange,
  presets = [], activePreset = null,
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [currency, setCurrency] = useState(initial.currency || 'USD');
  const [bill, setBill] = useState(formatBillInput(initial.bill || '', initial.currency || 'USD'));
  const [dueDate, setDueDate] = useState(initial.dueDate || windowDate(minDate, maxDate, 21));
  const [fee, setFee] = useState(initial.fee || '');
  const [wallet, setWallet] = useState(initial.wallet || '');
  const [connectedWallet, setConnectedWallet] = useState(null);
  const [wallets, setWallets] = useState([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [walletMsg, setWalletMsg] = useState('');
  const [mobile, setMobile] = useState(false);
  const [origin, setOrigin] = useState('');
  const [nowMs, setNowMs] = useState(null);
  const [optionsOpen, setOptionsOpen] = useState(null);
  // A bill counts as entered once pasted, left or submitted; only then may the field ask about an ambiguous amount.
  const [billEntered, setBillEntered] = useState(true);
  const billInputRef = useRef(null);
  const pendingCaretRef = useRef(null);
  // The address a connected wallet put in the field; '' once the reader types or another source fills it.
  const walletFillRef = useRef('');

  useEffect(() => {
    setNowMs(Date.now());
    setMobile(isMobileBrowser());
    if (typeof window !== 'undefined') setOrigin(window.location.origin);
    const existing = readConnectedWallet();
    if (existing?.address) {
      setConnectedWallet(current => current || existing);
      if (!initial.wallet) setWallet(current => current || existing.address);
      if (!initial.wallet || initial.wallet === existing.address) walletFillRef.current = existing.address;
    }
    const offWallets = subscribeWallets(setWallets);
    const offConn = subscribeConnectedWallet(next => {
      if (next?.address) {
        // A connect elsewhere on the page or an account switch in the wallet: the checker follows the account in use.
        walletFillRef.current = next.address;
        setConnectedWallet(next);
        setWallet(next.address);
        return;
      }
      // Disconnected: clear the wallet's own fill, keep an address the reader typed or pasted.
      const filled = walletFillRef.current;
      walletFillRef.current = '';
      setConnectedWallet(null);
      setWallet(current => (filled && current.trim() === filled ? '' : current));
    });
    return () => {
      offWallets();
      offConn();
    };
  }, []);

  useEffect(() => {
    const next = initial.currency || currencyForLocale(navigator.language);
    setCurrency(next);
    if (!initial.currency) onCurrencyChange?.(next);
  }, [initial.currency, activePreset]);

  useEffect(() => { setBill(formatBillInput(initial.bill || '', initial.currency || 'USD')); }, [initial.bill, activePreset]);
  useEffect(() => { setDueDate(initial.dueDate || windowDate(minDate, maxDate, 21)); }, [initial.dueDate, minDate, maxDate, activePreset]);
  useEffect(() => { setFee(initial.fee || ''); }, [initial.fee, activePreset]);
  useEffect(() => {
    if (errors.dueDate || errors.fee) setOptionsOpen(true);
  }, [errors.dueDate, errors.fee]);

  useEffect(() => {
    if (initial.wallet) {
      setWallet(initial.wallet);
      setConnectedWallet(current => current?.address === initial.wallet ? current : null);
      return;
    }
    let storage = null;
    try { storage = typeof window !== 'undefined' ? window.localStorage : null; } catch { /* Storage is optional. */ }
    setWallet(current => current || readLastCheckedWallet(storage) || '');
  }, [initial.wallet]);

  useEffect(() => {
    const pos = pendingCaretRef.current;
    if (pos == null) return;
    pendingCaretRef.current = null;
    billInputRef.current?.setSelectionRange(pos, pos);
  }, [bill]);

  async function handleConnect(chosen) {
    setConnecting(true);
    setWalletMsg('');
    try {
      const connected = await connectWallet(chosen);
      walletFillRef.current = connected.address;
      setWallet(connected.address);
      setConnectedWallet({ name: connected.wallet.name, address: connected.address });
      setPickerOpen(false);
    } catch (err) {
      setWalletMsg(isUserRejection(err) ? 'You cancelled in your wallet. Nothing was sent.' : 'Could not connect. Paste your Solana address.');
    } finally {
      setConnecting(false);
    }
  }

  function onConnectClick() {
    setWalletMsg('');
    if (wallets.length === 0) setWalletMsg('No Solana wallet found in this browser. Paste your address.');
    else if (wallets.length === 1) return handleConnect(wallets[0]);
    else setPickerOpen(open => !open);
  }

  function onBillChange(event) {
    const raw = event.target.value;
    // A paste or drop arrives complete, so its decimal comma is read at once (12,50 -> 12.50); a typed comma waits for blur.
    const inputType = event.nativeEvent?.inputType;
    const whole = inputType === 'insertFromPaste' || inputType === 'insertFromDrop' || raw.length - bill.length > 1;
    const formatted = whole ? formatBillInput(raw, currency) : editBillInput(raw, bill, currency);
    setBillEntered(whole);
    const caret = event.target.selectionStart;
    if (whole && formatted !== raw) {
      pendingCaretRef.current = formatted.length;
    } else if (typeof caret === 'number' && formatted !== raw) {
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

  // The amount keeps its value across currencies: read under the old currency's decimals, shown under the new one's
  // (USD 2,500 stays 2500 as KWD 2500, never KWD 2.5).
  function changeCurrency(next) {
    setBill(current => formatBillInput(stripBillFormatting(current, currency), next));
    setCurrency(next);
    onCurrencyChange?.(next);
  }

  function submitCheck() {
    if (isPending) return;
    // BHD 2,500 could be 2500 or 2.500 dinars: ask in place instead of sending either one.
    if (ambiguousBillMessage(bill, currency)) {
      setBillEntered(true);
      billInputRef.current?.focus();
      return;
    }
    const targetPath = buildCheckSubmission({ currency, bill, dueDate, wallet, exchangeFeePct: fee });
    const currentLocation = typeof window !== 'undefined' && typeof window.location?.pathname === 'string'
      ? `${window.location.pathname}${window.location.search || ''}` : currentPath;
    const nav = resolveCheckNavigation(targetPath, currentLocation);
    startTransition(() => nav.action === 'refresh' ? router.refresh() : router.push(nav.path));
  }

  const browseLinks = mobile && wallets.length === 0 && origin
    ? buildWalletBrowseLinks(`${origin}${buildCheckPath({ currency, bill: stripBillFormatting(bill, currency), dueDate, wallet: wallet.trim(), exchangeFeePct: fee })}`, origin)
    : null;
  const dueDateHint = nowMs == null ? '' : formatDueDateHint(dueDate, nowMs);
  const customDate = dueDate && !WINDOWS.some(days => windowDate(minDate, maxDate, days) === dueDate);
  const showOptions = optionsOpen ?? Boolean(customDate || errors.dueDate || errors.fee);
  const walletLabel = connecting ? 'Connecting…' : connectedWallet ? 'Use another wallet' : 'Connect wallet';
  const billQuestion = billEntered ? ambiguousBillMessage(bill, currency) : '';
  const shownErrors = billQuestion ? { ...errors, bill: billQuestion } : errors;
  const fieldError = field => !isPending && shownErrors[field] ? <FieldError id={`error-${field}`} className="field-error">{shownErrors[field]}</FieldError> : null;
  const errorA11y = field => !isPending && shownErrors[field] ? { 'aria-invalid': true, 'aria-describedby': `error-${field}` } : {};

  return (
    <form className="bill-card check-form" method="GET" action="/check" onSubmit={event => { event.preventDefault(); submitCheck(); }} noValidate aria-busy={isPending}>
      <div className="cf-section cf-wallet-section">
        <Label className="cf-label" htmlFor="field-wallet">Wallet address</Label>
        <Input id="field-wallet" name="w" type="text" autoComplete="off" autoCapitalize="off" spellCheck={false}
          placeholder="Paste a Solana address" className="field-input code cf-address" value={wallet} {...errorA11y('wallet')}
          onChange={event => {
            walletFillRef.current = '';
            setWallet(event.target.value);
            if (event.target.value.trim() !== connectedWallet?.address) setConnectedWallet(null);
          }} />
        {fieldError('wallet')}
        {browseLinks ? (
          <div className="cf-wallet-links">
            <a className="cf-wallet-btn" href={browseLinks.phantom}><Wallet aria-hidden="true" />Open in Phantom</a>
            <a className="cf-wallet-btn" href={browseLinks.solflare}><Wallet aria-hidden="true" />Open in Solflare</a>
          </div>
        ) : (
          <button type="button" className="cf-wallet-btn" onClick={onConnectClick} disabled={connecting}
            aria-expanded={wallets.length > 1 ? pickerOpen : undefined}>
            <Wallet aria-hidden="true" />{walletLabel}
          </button>
        )}
        {connectedWallet ? <p className="cf-connected" role="status">{connectedWallet.name} connected · <span className="code">{shortHash(connectedWallet.address, 4, 3)}</span></p> : null}
        {pickerOpen && wallets.length > 0 ? (
          <div className="cf-chips" role="group" aria-label="Detected wallets">
            {wallets.map(w => <button key={w.name} type="button" className="cf-pill" onClick={() => handleConnect(w)} disabled={connecting}>{w.name}</button>)}
          </div>
        ) : null}
        {walletMsg ? <p className="cf-hint" role="status">{walletMsg}</p> : null}
        {presets.length ? (
          <nav className="cf-presets" aria-label="Examples">
            <span className="cf-hint">Or try an example</span>
            <div className="cf-chips">
              {presets.map(({ id, label }) => <Link key={id} href={`/check?s=${id}`} scroll={false} aria-current={activePreset === id ? 'true' : undefined}>{label}</Link>)}
            </div>
          </nav>
        ) : null}
      </div>

      {/* The bill as one row: the currency (its code shown over the closed select) beside the amount. */}
      <div className="cf-section" role="group" aria-labelledby="cf-bill-label">
        <p className="cf-label" id="cf-bill-label">Bill</p>
        <div className="cf-bill-row">
          <div className="cf-select cf-currency">
            <select id="field-currency" name="c" className="field-input" aria-label="Bill currency" value={currency} {...errorA11y('currency')}
              onChange={event => changeCurrency(event.target.value)}>
              {!CURRENCIES.some(c => c.code === currency) ? <option value={currency}>Select currency</option> : null}
              {CURRENCIES.map(c => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
            </select>
            <span className="cf-select-code" aria-hidden="true">{currency}</span>
            <ChevronDown aria-hidden="true" />
          </div>
          <Input ref={billInputRef} id="field-bill" name="b" type="text" inputMode="decimal" autoComplete="off" aria-label="Bill amount"
            className="field-input cf-amount-input" value={bill} placeholder="0.00" onChange={onBillChange}
            onBlur={() => { setBillEntered(true); setBill(current => formatBillInput(current, currency)); }} {...errorA11y('bill')} />
        </div>
        {fieldError('currency')}
        {fieldError('bill')}
      </div>

      <div className="cf-section">
        <div className="cf-row-head">
          <p className="cf-label" id="cf-window-label">Due in</p>
          <button type="button" className="cf-options" aria-expanded={showOptions} aria-controls="cf-options-panel" onClick={() => setOptionsOpen(!showOptions)}>
            Options<ChevronDown aria-hidden="true" />
          </button>
        </div>
        <div className="cf-seg" role="group" aria-labelledby="cf-window-label">
          {WINDOWS.map(days => {
            const iso = windowDate(minDate, maxDate, days);
            return iso ? <button key={days} type="button" aria-label={`In ${days} days`} aria-pressed={dueDate === iso} onClick={() => setDueDate(iso)}>{days}d</button> : null;
          })}
        </div>
        {dueDateHint ? <p className="cf-hint" id="due-date-hint">{dueDateHint}</p> : null}
        <div className="cf-options-panel" id="cf-options-panel" hidden={!showOptions}>
          <div>
            <Label className="cf-label" htmlFor="field-due">Exact due date</Label>
            <Input id="field-due" name="d" type="date" min={minDate} max={maxDate} className="field-input cf-date"
              value={dueDate} onChange={event => setDueDate(event.target.value)} aria-describedby={dueDateHint ? 'due-date-hint' : undefined} {...errorA11y('dueDate')} />
            {fieldError('dueDate')}
          </div>
          <div>
            <Label className="cf-label" htmlFor="field-fee">Exchange fee %</Label>
            <Input id="field-fee" name="x" type="text" inputMode="decimal" placeholder="0" className="field-input"
              value={fee} onChange={event => setFee(event.target.value)} {...errorA11y('fee')} />
            {fieldError('fee')}
          </div>
        </div>
      </div>

      <div className="cf-section cf-submit">
        {!isPending && formError ? <Alert variant="destructive" className="status-msg"><AlertDescription>{formError}</AlertDescription></Alert> : null}
        <Button type="submit" size="lg" className="btn-primary bill-submit" disabled={isPending}>
          {isPending ? <><Spinner />Checking your wallet…</> : <>Check wallet <ArrowRight aria-hidden="true" /></>}
        </Button>
        {besideSubmit}
      </div>
    </form>
  );
}
