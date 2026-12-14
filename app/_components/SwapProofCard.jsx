'use client';
// The Protect swap, run once with real money (docs/SWAP-PROOF.md), in two columns. Left: the same wallet before and
// after the swap with its verdict, a live re-read of the transaction through this app's own server route (the public
// RPC refuses browser requests) and Solscan; the app's own 30-second rule, run on the quote the proof held for 35.5 s,
// waits in a collapsed check. Right: the reader's own way to run the same swap, signed only in their wallet, as a
// Blink on dial.to. Under both, every window of the year for that wallet, before or after. `variant="bento"` is the
// home page's stone tile with its two-tone title.
import { useEffect, useRef, useState } from 'react';
import { isQuoteStale, QUOTE_MAX_AGE_MS } from '../../lib/client/protect.mjs';
import { blinkUrl } from '../../lib/ui/blink.mjs';
import { fillFlags } from '../../lib/ui/drawdown.mjs';
import { countStressEpisodes, formatMoney, formatTokenAmount, formatWindowCount } from '../../lib/ui/format.mjs';
import DrawdownChart from './DrawdownChart.jsx';
import Verdict from './Verdict.jsx';

export default function SwapProofCard({ proof, variant = 'card' }) {
  const [showAfter, setShowAfter] = useState(false);
  const [read, setRead] = useState({ state: 'idle' });
  const [stale, setStale] = useState({ state: 'idle' });
  // dial.to needs a public HTTPS origin it can reach: undefined until the page knows its origin, null on a local server.
  const [blink, setBlink] = useState(undefined);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    setBlink(blinkUrl(typeof window !== 'undefined' ? window.location : null));
  }, []);
  if (!proof) return null;
  const { currency, bill, window: days, before, after, signature, staleQuote, wave } = proof;

  async function reread() {
    setRead({ state: 'reading' });
    try {
      const res = await fetch('/api/swap-proof', { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.message || 'Solana did not answer just now.');
      setRead({ state: 'done', body });
      if (body.matches?.before && body.matches?.after) setShowAfter(true);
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
  const Heading = bento ? 'h4' : 'h3';
  const side = showAfter ? after : before;
  const short = side.verdict === 'short';
  const body = read.body;
  const matched = Boolean(body?.matches?.before && body?.matches?.after);
  const held = (staleQuote.heldMs / 1000).toFixed(1);
  const limit = QUOTE_MAX_AGE_MS / 1000;
  const limitAt = `${(QUOTE_MAX_AGE_MS / staleQuote.heldMs * 100).toFixed(2)}%`;
  const tx = `https://solscan.io/tx/${signature}`;
  const utc = iso => `${new Date(iso).toISOString().slice(11, 16)} UTC`;
  // SOL first, then what the swap bought: "0.25 SOL" before, "0.0745 SOL + 9.95 EURC" after.
  const holdings = [...side.holdings].sort((a, b) => (b.symbol === 'SOL') - (a.symbol === 'SOL'))
    .map(h => `${formatTokenAmount(h.amount, h.symbol)} ${h.symbol}`).join(' + ');
  const ep = side.shortStretches > 0 && typeof side.shortMap === 'string' ? countStressEpisodes(side.shortMap, days) : 0;
  const count = side.shortStretches > 0 && ep > 0
    ? `${ep} separate ${ep === 1 ? 'drop' : 'drops'}; ${side.shortStretches} of ${side.windowsChecked} overlapping windows`
    : formatWindowCount(side.shortStretches, side.windowsChecked);

  return (
    <section className={bento ? 'proof bento-card' : 'proof card'} id="swap-proof" aria-label="The swap, run once for real">
      {bento
        ? <h3 className="proof-title bento-title">Protect, run once on mainnet. <span>Short before the swap, covered after it.</span></h3>
        : <p className="sec proof-title">This Protect swap has already run for real</p>}

      <div className="proof-split">
        <div className="proof-real" data-on={showAfter ? 'after' : 'before'}>
          <div className="proof-top">
            <div className="seg" role="group" aria-label="The wallet before or after the swap">
              <button type="button" aria-pressed={!showAfter} onClick={() => setShowAfter(false)}>Before</button>
              <button type="button" aria-pressed={showAfter} onClick={() => setShowAfter(true)}>After</button>
            </div>
            <span className="proof-holds">{holdings}</span>
          </div>
          <Verdict className="verdict proof-verdict" short={short} amount={formatMoney(short ? side.shortBy : side.spare, currency)} />
          <p className="proof-sub">{formatMoney(bill, currency)} bill · lowest {days}-day window: {formatMoney(side.worstStretch, currency)}{count ? ` (${count})` : ''}</p>

          <p className="proof-verify">
            <button type="button" className="proof-link" onClick={reread} disabled={read.state === 'reading'}>
              {read.state === 'reading' ? 'Reading Solana…' : 'Verify on Solana'}
            </button>
            <a className="proof-link" href={tx} target="_blank" rel="noopener noreferrer">Solscan <span aria-hidden="true">↗</span></a>
          </p>
          <div className="proof-out" aria-live="polite">
            {read.state === 'done' && body ? (
              <p className="proof-read" data-matched={matched ? 'yes' : 'no'}>{matched
                ? <><span className="proof-tick" aria-hidden="true">✓</span> Balances match Solana{Number.isFinite(body.slot) ? ` · slot ${body.slot.toLocaleString('en-US')}` : ''}{body.readAt ? <> · read <time dateTime={body.readAt}>{utc(body.readAt)}</time></> : null}</>
                : 'Solana returns different balances from the ones these answers were built from.'}</p>
            ) : read.state === 'error' ? <p className="proof-read">{read.message}</p> : null}
          </div>

          <details className="proof-stale-check">
            <summary>Stale-quote protection check</summary>
            <div className="proof-stale-body">
              <p>One quote in this run was held {held} s. Covered refuses any quote older than {limit} s before your wallet signs.</p>
              <button type="button" className="proof-link" onClick={tryStale} disabled={stale.state === 'holding'}>Try a stale quote ({held} s)</button>
              {stale.state !== 'idle' ? (
                <div className="proof-stale" data-state={stale.state} style={{ '--held': '100%' }}>
                  {/* The bar runs from 0 to the age the quote was held; the mark is the 30-second limit. */}
                  <div className="proof-age" role="img" aria-label={`Quote age ${held} seconds; the limit is ${limit} seconds.`}>
                    <span className="proof-age-fill" />
                    <span className="proof-age-limit" style={{ left: limitAt }} />
                    <span className="proof-age-mark" style={{ left: limitAt }}>{limit} s limit</span>
                  </div>
                  <div className="proof-age-scale"><span>0 s</span><span>held {held} s</span></div>
                  {stale.state === 'done' ? (
                    <p>{stale.refused
                      ? `Refused before signing: the quote was ${held} s old and the limit is ${limit} s. Nothing was signed or sent.`
                      : `Not refused: under the ${limit}-second limit.`}</p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </details>
        </div>

        {/* The same swap as a Solana Action: the server builds it unsigned, the reader's own wallet signs and sends it. */}
        <div className="proof-sign">
          <Heading className="proof-sign-title">Signed only in your wallet</Heading>
          <p>Jupiter quotes an exact-output swap into USDC or EURC. Covered returns the unsigned transaction, and your wallet approves it — nothing is ever deposited.</p>
          {blink === null
            ? <p className="proof-sign-note">The Blink link opens on the public site.</p>
            : <a className="btn-ink" href={blink} aria-disabled={blink ? undefined : 'true'} target="_blank" rel="noopener noreferrer">Open Blink on dial.to <span aria-hidden="true">↗</span></a>}
        </div>

        {wave ? (
          <div className="proof-chart">
            <DrawdownChart quiet values={wave.values} after={wave.after} filled={fillFlags(wave.fillMap)} afterFilled={fillFlags(wave.afterFillMap)}
              bill={bill} currency={currency} firstStart={proof.firstStart} lastStart={proof.lastStart} window={days} showAfter={showAfter} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
