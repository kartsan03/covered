'use client';
// The Protect swap, run once with real money (docs/SWAP-PROOF.md). Two buttons let anyone check it in seconds:
// re-read the transaction from Solana through this app's own server route (the public RPC refuses browser requests),
// and run the app's own 30-second rule on the quote the proof held for 35.5 s. The card keeps the transaction, its
// balance change and time, and the slot Solana answers with; the quote itself is in the answer's "Under the hood".
import { useEffect, useRef, useState } from 'react';
import { isQuoteStale, QUOTE_MAX_AGE_MS } from '../../lib/client/protect.mjs';
import { shortHash } from '../../lib/ui/base58.mjs';
import { formatDate, formatFullDate, formatMoney, formatTokenAmount } from '../../lib/ui/format.mjs';
import ProtectReplay from './ProtectReplay.jsx';

export default function SwapProofCard({ proof }) {
  const [replayed, setReplayed] = useState(false);
  const [read, setRead] = useState({ state: 'idle' });
  const [stale, setStale] = useState({ state: 'idle' });
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!proof) return null;
  const { currency, bill, dueDate, window: days, before, after, signature, staleQuote } = proof;

  async function reread() {
    setRead({ state: 'reading' });
    try {
      const res = await fetch('/api/swap-proof', { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.message || 'Solana did not answer just now.');
      setRead({ state: 'done', body });
      if (body.matches?.before && body.matches?.after) setReplayed(true);
    } catch (error) {
      setRead({ state: 'error', message: error.message || 'Solana did not answer just now.' });
    }
  }

  function tryStale() {
    clearTimeout(timer.current);
    const quotedAt = Date.parse(staleQuote.quotedAt);
    const refused = isQuoteStale(quotedAt, quotedAt + staleQuote.heldMs);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setStale({ state: 'holding' });
    timer.current = setTimeout(() => setStale({ state: 'done', refused }), reduce ? 0 : 1300);
  }

  const body = read.body;
  const matched = Boolean(body?.matches?.before && body?.matches?.after);
  const held = (staleQuote.heldMs / 1000).toFixed(1);
  const limit = QUOTE_MAX_AGE_MS / 1000;
  const amount = (holdings, symbol) => holdings.find(h => h.symbol === symbol)?.amount || 0;
  const bought = after.holdings.filter(h => h.symbol !== 'SOL' && !(amount(before.holdings, h.symbol) > 0));
  const utc = iso => `${new Date(iso).toISOString().slice(11, 16)} UTC`;

  return (
    <section className="proof card" aria-label="The swap, run once for real">
      <p className="proof-k mono"><span className="live-pill">Live on-chain swap</span> Solana mainnet, real money</p>
      <p className="sec proof-title">This Protect swap has already run for real</p>
      <dl className="proof-facts">
        <div><dt className="meta">Bill</dt><dd className="base">{formatMoney(bill, currency)}, due {formatDate(dueDate)}</dd></div>
        <div><dt className="meta">Transaction</dt><dd className="base"><a className="code" href={`https://solscan.io/tx/${signature}`} target="_blank" rel="noopener noreferrer">{shortHash(signature, 8, 8)}</a></dd></div>
        <div><dt className="meta">Balances</dt><dd className="base proof-delta">
          {formatTokenAmount(amount(before.holdings, 'SOL'), 'SOL')} SOL → {formatTokenAmount(amount(after.holdings, 'SOL'), 'SOL')} SOL
          {bought.map(h => <span key={h.symbol}> + {formatTokenAmount(h.amount, h.symbol)} {h.symbol}</span>)}
        </dd></div>
        {proof.builtAt ? <div><dt className="meta">Checked</dt><dd className="base"><time dateTime={proof.builtAt}>{formatFullDate(proof.builtAt)}, {utc(proof.builtAt)}</time></dd></div> : null}
      </dl>

      <ProtectReplay bare currency={currency} bill={bill} days={days} before={before} after={after}
        on={replayed} onChange={setReplayed} offLabel="Before" onLabel="After" title="The same wallet before and after the swap" />

      <div className="proof-actions">
        <button type="button" className="proof-btn" onClick={reread} disabled={read.state === 'reading'}>
          {read.state === 'reading' ? 'Reading Solana…' : 'Re-read it from Solana'}
        </button>
        <button type="button" className="proof-btn proof-btn-quiet" onClick={tryStale} disabled={stale.state === 'holding'}>
          Try a {held}-second-old quote
        </button>
      </div>

      <div className="proof-out" aria-live="polite">
        {read.state === 'done' && body ? (
          <div className="proof-read" data-matched={matched ? 'yes' : 'no'}>
            <p className="base">{matched
              ? <><span className="proof-tick" aria-hidden="true">✓</span> Solana returns the same balances: short in {before.shortStretches} stretches before, {after.shortStretches === 0 ? 'none' : after.shortStretches} after.</>
              : 'Solana returns different balances from the ones these answers were built from.'}</p>
            {Number.isFinite(body.slot) ? (
              <p className="meta proof-slot mono">Slot {body.slot.toLocaleString('en-US')}{body.readAt ? <> · read <time dateTime={body.readAt}>{utc(body.readAt)}</time></> : null}</p>
            ) : null}
          </div>
        ) : read.state === 'error' ? <p className="meta">{read.message}</p> : null}
        {stale.state !== 'idle' ? (
          <div className="proof-stale" data-state={stale.state} style={{ '--held': '100%' }}>
            {/* The bar runs from 0 to the age the quote was held; the mark is the 30-second limit. */}
            <div className="proof-age" role="img" aria-label={`Quote age ${held} seconds; the limit is ${limit} seconds.`}>
              <span className="proof-age-fill" />
              <span className="proof-age-limit" style={{ left: `${(QUOTE_MAX_AGE_MS / staleQuote.heldMs * 100).toFixed(2)}%` }} />
              <span className="proof-age-mark meta" style={{ left: `${(QUOTE_MAX_AGE_MS / staleQuote.heldMs * 100).toFixed(2)}%` }}>{limit} s limit</span>
            </div>
            <div className="proof-age-scale meta"><span>0 s</span><span>held {held} s</span></div>
            {stale.state === 'done' ? (
              <p className="base">{stale.refused
                ? `Refused before signing: the quote was ${held} s old and the limit is ${limit} s. Nothing was signed or sent.`
                : `Not refused: under the ${limit}-second limit.`}</p>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
