'use client';
// The one field on the home page: paste a Solana address and go straight to /check with it filled in. A plain GET
// form, so it works before the page's script loads; an empty field opens the blank check form.
import { useState } from 'react';

export default function ActionBar({ id = 'hero-wallet' }) {
  const [value, setValue] = useState('');
  function submit(event) {
    const wallet = value.trim();
    if (!wallet) {
      event.preventDefault();
      window.location.assign('/check');
      return;
    }
    event.currentTarget.elements.wallet.value = wallet;
  }
  return (
    <form className="action-bar" action="/check" method="get" onSubmit={submit}>
      <label className="sr-only" htmlFor={id}>Solana wallet address</label>
      <input id={id} className="action-input" name="wallet" type="text" autoComplete="off" autoCapitalize="off" autoCorrect="off"
        spellCheck={false} placeholder="Paste a Solana wallet address…" value={value} onChange={event => setValue(event.target.value)} />
      <button type="submit" className="action-btn">Check my wallet <span aria-hidden="true">→</span></button>
    </form>
  );
}
