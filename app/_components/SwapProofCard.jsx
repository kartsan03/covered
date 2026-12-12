'use client';
// The Protect swap, run once with real money (docs/SWAP-PROOF.md), as one card anyone can scan and check: the wallet
// before and after (balances and verdict), the transaction on Solscan and the slot it was finalized in, then two
// buttons: re-read the transaction from Solana through this app's own server route (the public RPC refuses browser
// requests), and run the app's own 30-second rule on the quote the proof held for 35.5 s. Last, the same swap as a
// Solana Action (Blink): non-custodial, signed in the reader's own wallet. `variant="bento"` is the home page's stone
// card: a two-tone title with a corner link to Solscan in place of the small label row.
import { useEffect, useRef, useState } from 'react';
import { isQuoteStale, QUOTE_MAX_AGE_MS } from '../../lib/client/protect.mjs';
import { shortHash } from '../../lib/ui/base58.mjs';
import { formatDate, formatMoney, formatTokenAmount } from '../../lib/ui/format.mjs';
import ProtectReplay from './ProtectReplay.jsx';

function CornerArrow() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M5 11l6-6M6 5h5v5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const ACTION_PATH = '/api/actions/protect';
const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)$/;

export default function SwapProofCard({ proof, variant = 'card' }) {
  const [replayed, setReplayed] = useState(false);
  const [read, setRead] = useState({ state: 'idle' });
  const [stale, setStale] = useState({ state: 'idle' });
  // The Blink link needs a public origin that dial.to can reach; on a local server only the route is named.
  const [blink, setBlink] = useState(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    const loc = typeof window !== 'undefined' ? window.location : null;
    if (loc?.protocol === 'https:' && !LOCAL.test(loc.hostname)) {
      setBlink(`https://dial.to/?action=${encodeURIComponent(`solana-action:${loc.origin}${ACTION_PATH}`)}`);
    }
  }, []);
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

  const bento = variant === 'bento';
  const body = read.body;
  const matched = Boolean(body?.matches?.before && body?.matches?.after);
  const held = (staleQuote.heldMs / 1000).toFixed(1);
  const limit = QUOTE_MAX_AGE_MS / 1000;
  const amount = (holdings, symbol) => holdings.find(h => h.symbol === symbol)?.amount || 0;
  const bought = after.holdings.filter(h => h.symbol !== 'SOL' && !(amount(before.holdings, h.symbol) > 0));
  const utc = iso => `${new Date(iso).toISOString().slice(11, 16)} UTC`;
  const verdict = side => side.verdict === 'short'
    ? <span className="proof-verdict is-short">{formatMoney(side.shortBy, currency)} short</span>
    : <span className="proof-verdict is-ok">Covered</span>;

  return (
    <section className={bento ? 'proof card bento-card' : 'proof card'} id="swap-proof" aria-label="The swap, run once for real">
      {bento ? (
        <header className="bento-head">
          <h3 className="proof-title bento-title">Protect, run once on mainnet. <span>Short before the swap, covered after it.</span></h3>
          <a className="bento-go" href={`https://solscan.io/tx/${signature}`} target="_blank" rel="noopener noreferrer" aria-label="Open the transaction on Solscan"><CornerArrow /></a>
        </header>
      ) : (
        <>
          <p className="proof-k mono"><span className="live-pill">Live on-chain swap</span> Solana mainnet · real money</p>
          <p className="sec proof-title">This Protect swap has already run for real</p>
        </>
      )}

      {/* Before and after, at a glance: what the wallet held and what the same worst weeks would have left. */}
      <ol className="proof-flow" aria-label="The wallet before and after the swap">
        <li className="proof-side is-before">
          <span className="proof-side-k">Before</span>
          <span className="proof-side-v">{formatTokenAmount(amount(before.holdings, 'SOL'), 'SOL')} SOL</span>
          {verdict(before)}
        </li>
        <li className="proof-hop">
          <span className="proof-hop-line" aria-hidden="true" />
          <span className="proof-hop-label">Jupiter exact-output swap{bought.length ? ` into ${bought.map(h => h.symbol).join(' and ')}` : ''}, signed in the wallet</span>
        </li>
        <li className="proof-side is-after">
          <span className="proof-side-k">After</span>
          <span className="proof-side-v proof-delta">
            {formatTokenAmount(amount(after.holdings, 'SOL'), 'SOL')} SOL
            {bought.map(h => <span key={h.symbol}> + {formatTokenAmount(h.amount, h.symbol)} {h.symbol}</span>)}
          </span>
          {verdict(after)}
        </li>
      </ol>

      <dl className="proof-facts">
        <div><dt className="meta">Transaction</dt><dd className="base"><a className="code" href={`https://solscan.io/tx/${signature}`} target="_blank" rel="noopener noreferrer">{shortHash(signature, 9, 5)} <span aria-hidden="true">↗</span></a></dd></div>
        {Number.isInteger(proof.slot) ? <div><dt className="meta">Finalized</dt><dd className="base proof-num">Slot {proof.slot.toLocaleString('en-US')}</dd></div> : null}
        <div><dt className="meta">Bill</dt><dd className="base">{formatMoney(bill, currency)}, due {formatDate(dueDate)}</dd></div>
      </dl>

      <ProtectReplay bare currency={currency} bill={bill} days={days} before={before} after={after}
        on={replayed} onChange={setReplayed} offLabel="Before" onLabel="After" title="The same wallet before and after the swap" />

      <div className="proof-actions">
        <button type="button" className="proof-btn" onClick={reread} disabled={read.state === 'reading'}>
          {read.state === 'reading' ? 'Reading Solana…' : 'Re-read it from Solana'}
        </button>
        <button type="button" className="proof-btn proof-btn-quiet" onClick={tryStale} disabled={stale.state === 'holding'}>
          Try a stale quote ({held} s)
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

      {/* The same swap as a Solana Action: the server builds it unsigned, the reader's own wallet signs and sends it. */}
      <div className="proof-blink">
        <p className="proof-blink-k"><span className="proof-blink-dot" aria-hidden="true" />Non-custodial, also as a Blink</p>
        <p className="meta">Jupiter quotes an exact-output swap into the stablecoin, Covered returns it unsigned, and your own wallet signs and sends it. No deposit, no custody, no platform fee.</p>
        {bento ? (
          <ul className="proof-custody" aria-label="Custody compared">
            <li className="is-ours"><b>0% custody</b>Covered: nothing deposited, your wallet signs</li>
            <li><b>100% custody</b>A custodial bot: you deposit first, it signs for you</li>
          </ul>
        ) : null}
        <p className="proof-blink-links meta">
          {blink ? <a href={blink} target="_blank" rel="noopener noreferrer">Open the Blink on dial.to <span aria-hidden="true">↗</span></a> : null}
          <span className="code">{ACTION_PATH}</span>
        </p>
      </div>
    </section>
  );
}
