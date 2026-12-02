'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CURRENCIES } from '../../lib/currencies.mjs';
import {
  buildWalletBrowseLinks,
  connectWallet,
  isMobileBrowser,
  isUserRejection,
  subscribeWallets,
} from '../../lib/client/wallet.mjs';
import { buildCheckPath } from '../../lib/ui/check-input.mjs';

export default function CheckForm({
  initial,
  minDate,
  maxDate,
  errors = {},
  formError = '',
}) {
  const router = useRouter();
  const [currency, setCurrency] = useState(initial.currency || 'ARS');
  const [bill, setBill] = useState(initial.bill || '');
  const [dueDate, setDueDate] = useState(initial.dueDate || '');
  const [wallet, setWallet] = useState(initial.wallet || '');

  const [wallets, setWallets] = useState([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [walletMsg, setWalletMsg] = useState('');
  const [mobile, setMobile] = useState(false);
  const [origin, setOrigin] = useState('');

  useEffect(() => {
    setMobile(isMobileBrowser());
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
    return subscribeWallets(setWallets);
  }, []);

  async function handleConnect(chosen) {
    setConnecting(true);
    setWalletMsg('');
    try {
      const connected = await connectWallet(chosen);
      setWallet(connected.address);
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
    setPickerOpen(open => !open);
  }

  function onSubmit(event) {
    event.preventDefault();
    const params = new URLSearchParams();
    params.set('c', currency);
    params.set('b', bill.trim());
    params.set('d', dueDate.trim());
    params.set('w', wallet.trim());
    router.push(`/check?${params.toString()}`);
  }

  const browseLinks = mobile && wallets.length === 0 && origin
    ? buildWalletBrowseLinks(
      `${origin}${buildCheckPath({ currency, bill: bill.trim(), dueDate: dueDate.trim(), wallet: wallet.trim() })}`,
      origin,
    )
    : null;

  return (
    <form className="form-stack" method="GET" action="/check" onSubmit={onSubmit} noValidate>
      {formError ? (
        <p className="bad status-msg base" role="alert">{formError}</p>
      ) : null}

      <div className="field">
        <label className="field-label" htmlFor="field-currency">Bill currency</label>
        <select
          id="field-currency"
          name="c"
          className="field-input"
          value={currency}
          onChange={e => setCurrency(e.target.value)}
        >
          {CURRENCIES.map(c => (
            <option key={c.code} value={c.code}>
              {c.code} {'\u2014'} {c.name}
            </option>
          ))}
        </select>
        {errors.currency ? (
          <p className="bad field-error" role="alert">{errors.currency}</p>
        ) : null}
      </div>

      <div className="field">
        <label className="field-label" htmlFor="field-bill">Bill amount ({currency})</label>
        <input
          id="field-bill"
          name="b"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="450000"
          className="field-input"
          value={bill}
          onChange={e => setBill(e.target.value)}
        />
        {errors.bill ? (
          <p className="bad field-error" role="alert">{errors.bill}</p>
        ) : null}
      </div>

      <div className="field">
        <label className="field-label" htmlFor="field-due">Due date</label>
        <input
          id="field-due"
          name="d"
          type="date"
          min={minDate}
          max={maxDate}
          className="field-input"
          value={dueDate}
          onChange={e => setDueDate(e.target.value)}
        />
        {errors.dueDate ? (
          <p className="bad field-error" role="alert">{errors.dueDate}</p>
        ) : null}
      </div>

      <div className="field">
        <label className="field-label" htmlFor="field-wallet">Solana wallet</label>

        {browseLinks ? (
          <div className="wallet-controls">
            <a className="btn-secondary" href={browseLinks.phantom}>Open in Phantom</a>
            <a className="btn-secondary" href={browseLinks.solflare}>Open in Solflare</a>
          </div>
        ) : (
          <div className="wallet-controls">
            <button
              type="button"
              className="btn-secondary"
              onClick={onConnectClick}
              disabled={connecting}
            >
              {connecting ? 'Connecting…' : 'Connect wallet'}
            </button>
            <span className="meta">Read-only until you choose to protect.</span>
          </div>
        )}

        {pickerOpen && wallets.length > 0 ? (
          <div className="wallet-controls">
            {wallets.map(w => (
              <button
                key={w.name}
                type="button"
                className="btn-secondary"
                onClick={() => handleConnect(w)}
                disabled={connecting}
              >
                {w.name}
              </button>
            ))}
          </div>
        ) : null}

        {walletMsg ? <p className="meta">{walletMsg}</p> : null}

        <input
          id="field-wallet"
          name="w"
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste a Solana address"
          className="field-input code"
          value={wallet}
          onChange={e => setWallet(e.target.value)}
        />
        {errors.wallet ? (
          <p className="bad field-error" role="alert">{errors.wallet}</p>
        ) : null}
      </div>

      <div className="inline-actions">
        <button type="submit" className="btn-primary">Check if covered</button>
      </div>
    </form>
  );
}
