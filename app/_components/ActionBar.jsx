'use client';
// The one field on the home page: paste a Solana address and go straight to /check with it filled in. A plain GET
// form, so a pasted address works before the page's script loads.
import { useEffect, useRef, useState } from 'react';
import { readConnectedWallet, subscribeConnectedWallet } from '../../lib/client/wallet.mjs';

export default function ActionBar({ id = 'hero-wallet', promptOnEmpty = false }) {
  const [value, setValue] = useState('');
  const [showHint, setShowHint] = useState(false);
  // The address the connected wallet put in the field; '' once the reader types their own.
  const filledRef = useRef('');

  useEffect(() => {
    const connected = readConnectedWallet();
    if (connected?.address) {
      setValue(current => current || connected.address);
      filledRef.current = connected.address;
      setShowHint(false);
    }
    return subscribeConnectedWallet(next => {
      if (next?.address) {
        // A connect or an account switch in the wallet fills the field with the account now in use.
        filledRef.current = next.address;
        setValue(next.address);
        setShowHint(false);
        return;
      }
      // Disconnected: take back only what the wallet filled in, never an address the reader typed.
      const filled = filledRef.current;
      filledRef.current = '';
      setValue(current => (filled && current.trim() === filled ? '' : current));
    });
  }, []);
  function submit(event) {
    const wallet = value.trim();
    if (!wallet) {
      event.preventDefault();
      if (promptOnEmpty) {
        setShowHint(true);
        event.currentTarget.elements.wallet.focus();
      } else {
        window.location.assign('/check');
      }
      return;
    }
    event.currentTarget.elements.wallet.value = wallet;
  }
  return (
    <>
      <form className="action-bar" action="/check" method="get" onSubmit={submit}>
        <label className="sr-only" htmlFor={id}>Solana wallet address</label>
        <input id={id} className="action-input" name="wallet" type="text" autoComplete="off" autoCapitalize="off" autoCorrect="off"
          spellCheck={false} placeholder="Paste a Solana wallet address…" value={value} aria-describedby={showHint ? `${id}-hint` : undefined}
          onChange={event => {
            filledRef.current = '';
            setValue(event.target.value);
            if (event.target.value.trim()) setShowHint(false);
          }} />
        <button type="submit" className="action-btn">Check my wallet <span aria-hidden="true">→</span></button>
      </form>
      {showHint ? <p className="action-hint" id={`${id}-hint`} role="status">Paste a Solana address, or try the example below</p> : null}
    </>
  );
}
