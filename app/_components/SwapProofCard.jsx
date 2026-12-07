'use client';
// The Protect swap, run once with real money (docs/SWAP-PROOF.md). Two buttons let anyone check it in seconds:
// re-read the transaction from Solana through this app's own server route (the public RPC refuses browser requests),
// and run the app's own 30-second rule on the quote the proof held for 35.5 s.
import { useEffect, useRef, useState } from 'react';
import { isQuoteStale, QUOTE_MAX_AGE_MS } from '../../lib/client/protect.mjs';
import { shortHash } from '../../lib/ui/base58.mjs';
import { formatDate, formatMoney, formatTokenAmount } from '../../lib/ui/format.mjs';
import ProtectReplay from './ProtectReplay.jsx';

const utcTime = iso => (iso ? new Date(iso).toISOString().slice(11, 19) : '');
const amount = (holdings, symbol) => holdings.find(h => h.symbol === symbol)?.amount || 0;

export default function SwapProofCard({ proof }) {
  const [replayed, setReplayed] = useState(false);
  const [read, setRead] = useState({ state: 'idle' });
  const [stale, setStale] = useState({ state: 'idle' });
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!proof) return null;
  const { currency, bill, dueDate, window: days, before, after, signature, staleQuote } = proof;
  const solBefore = amount(before.holdings, 'SOL');
  const solAfter = amount(after.holdings, 'SOL');
  const eurcAfter = amount(after.holdings, 'EURC');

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
  const eurc = body?.tokens?.find(t => t.symbol === 'EURC');
  const held = (staleQuote.heldMs / 1000).toFixed(1);
  const limit = QUOTE_MAX_AGE_MS / 1000;

  return (
    <section className="proof card" aria-label="The swap, run once for real">
      <p className="meta proof-k">Run once with real money · Solana mainnet · {formatDate(proof.builtAt)}</p>
      <p className="sec proof-title">This Protect swap has already run for real</p>
      <dl className="proof-facts">
        <div><dt className="meta">Bill</dt><dd className="base">{formatMoney(bill, currency)}, due {formatDate(dueDate)}</dd></div>
        <div><dt className="meta">Wallet</dt><dd className="base">{formatTokenAmount(solBefore, 'SOL')} SOL → {formatTokenAmount(solAfter, 'SOL')} SOL + {formatTokenAmount(eurcAfter, 'EURC')} EURC</dd></div>
        <div><dt className="meta">Transaction</dt><dd className="base"><a className="code" href={`https://solscan.io/tx/${signature}`} target="_blank" rel="noopener noreferrer">{shortHash(signature, 8, 8)}</a></dd></div>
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
          <div className="proof-read">
            <p className="base"><span className="proof-tick" aria-hidden="true">✓</span> Read from Solana at {utcTime(body.readAt)} UTC: finalized in slot {body.slot?.toLocaleString('en-US')}, {body.succeeded ? 'succeeded' : 'failed'}{body.viaJupiter ? ', routed by Jupiter' : ''}.</p>
            <p className="meta">SOL {formatTokenAmount(body.solBefore, 'SOL')} → {formatTokenAmount(body.solAfter, 'SOL')}{eurc ? `; EURC ${formatTokenAmount(eurc.before, 'EURC')} → ${formatTokenAmount(eurc.after, 'EURC')}` : ''}.{' '}
              {body.matches?.before && body.matches?.after
                ? `The same balances both answers were built from: short in ${before.shortStretches} stretches before, ${after.shortStretches === 0 ? 'none' : after.shortStretches} after.`
                : 'These differ from the balances the answers were built from.'}</p>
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
                ? `Refused before signing: the quote was ${held} s old, and Covered never sends one older than ${limit} s. Nothing was signed or sent; the button fetches a fresh quote and asks again if the price moved.`
                : `Not refused: under the ${limit}-second limit.`}</p>
            ) : null}
            <p className="meta">This runs the app&apos;s own {limit}-second rule on the quote recorded at {utcTime(staleQuote.quotedAt)} UTC ({formatTokenAmount(staleQuote.inputSol, 'SOL')} SOL for {formatTokenAmount(staleQuote.outAmount, staleQuote.target)} {staleQuote.target}), held {held} s as in the proof.</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
