'use client';
// First screen of the home page: the painting, one promise, and the example wallet's answer at any bill and due date.
// Every number comes from data/sample-grid.json, which the engine built from the same prices as the full answer below.
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { buildCheckPath } from '../../lib/ui/check-input.mjs';
import { formatDate, formatHoldingAmount, formatMoney, formatSampleHoldings, formatTokenAmount } from '../../lib/ui/format.mjs';
import { GRID_DAYS, gridPoint } from '../../lib/sample-grid.mjs';
import { ModeToggle } from './ui/mode-toggle.jsx';

const DUE_LABELS = { 7: '1 week', 14: '2 weeks', 21: '3 weeks', 30: '30 days' };

function useEasedNumber(value) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce || start === value) { from.current = value; setShown(value); return undefined; }
    let frame = 0;
    const began = performance.now();
    const tick = now => {
      const t = Math.min(1, (now - began) / 320);
      const eased = 1 - (1 - t) ** 3;
      const current = start + (value - start) * eased;
      from.current = current;
      setShown(current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return shown;
}

export function protectLine(point, currency) {
  const p = point?.protect;
  if (point?.verdict !== 'short' || !p) return null;
  if (!p.possible) return p.limitReason || null;
  const from = p.fromSymbol === 'SOL' ? formatTokenAmount(p.inputEstimate, 'SOL') : formatHoldingAmount(p.inputEstimate);
  const after = p.after?.verdict === 'covered'
    ? `the same ${point.days} days leave ${formatMoney(p.after.worstStretch, currency)}: covered.`
    : `the same ${point.days} days leave ${formatMoney(p.after?.worstStretch, currency)}, still ${formatMoney(p.after?.shortBy, currency)} short.`;
  return `Swap about ${from} ${p.fromSymbol} for ${formatTokenAmount(Number(p.outAmount), p.target)} ${p.target} and ${after}`;
}

export default function HomeHero({ answer, grid, samples = [] }) {
  const currency = answer.inputs.currency;
  const days = useMemo(() => GRID_DAYS.filter(d => grid?.points?.some(p => p.days === d)), [grid]);
  const [day, setDay] = useState(answer.inputs.window);
  const bills = useMemo(() => [...new Set((grid?.points || []).filter(p => p.days === day).map(p => p.bill))].sort((a, b) => a - b), [grid, day]);
  const [bill, setBill] = useState(answer.inputs.bill);
  // One tap applies the proposed swap to the same past year; the bill stays where it is.
  const [withSwap, setWithSwap] = useState(false);
  const index = Math.max(0, bills.indexOf(bill));
  const point = gridPoint(grid, day, bills[index]);
  const after = point?.verdict === 'short' && point.protect?.possible ? point.protect.after : null;
  const replaying = Boolean(after && withSwap);
  const worst = point ? (replaying ? after.worstStretch : point.worstStretch) : 0;
  // Worst stretch minus the bill, eased: below zero is short, at or above zero is to spare.
  const gap = useEasedNumber(point ? worst - point.bill : 0);
  if (!point) return null;
  const short = gap < 0;
  const shown = Math.abs(gap);
  const checkPath = buildCheckPath({ currency, bill: point.bill, dueDate: point.dueDate });
  const stretch = point.worstWindow;
  const protect = protectLine(point, currency);

  return (
    <section className="hero" aria-label="Covered">
      <picture className="hero-art" aria-hidden="true">
        <source type="image/webp" srcSet="/art/great-wave-900.webp 900w, /art/great-wave-1600.webp 1600w, /art/great-wave-2400.webp 2400w" sizes="100vw" />
        <img src="/art/great-wave-1600.webp" alt="" fetchPriority="high" decoding="async" />
      </picture>
      <div className="hero-grain" aria-hidden="true" />

      <header className="hero-nav">
        <Link href="/" className="hero-brand">Covered</Link>
        <nav className="hero-links" aria-label="Sections">
          <a href="#example">The example</a>
          <Link href="/method">Method</Link>
          <Link href="/method#real-wallets">Real wallets</Link>
        </nav>
        <div className="hero-actions">
          <ModeToggle />
          <Link href="/check" className="hero-btn hero-btn-solid hero-nav-cta">Check my wallet <span aria-hidden="true">→</span></Link>
        </div>
      </header>

      <div className="hero-body">
        <div className="hero-col">
        <div className="hero-copy">
          <h1 className="hero-title">Will your crypto pay the bill if the worst weeks come back?</h1>
          <p className="hero-sub">Covered replays the past year&apos;s worst stretches on a Solana wallet before a bill is due. If it falls short, it shows the one swap that would have closed the gap.</p>
        </div>

        <div className="hero-card" role="group" aria-label="Example wallet">
          <div className="hc-top">
            <div className="hc-who">
              <span className="hc-k">Example wallet<span className="hc-asof"> · prices of {formatDate(answer.asOf)}</span></span>
              <span className="hc-holdings">{formatSampleHoldings(answer)}</span>
            </div>
            {samples.length > 1 ? (
              <nav className="hc-samples" aria-label="Example wallets">
                {samples.map(s => {
                  const id = s.inputs.sampleId;
                  return id === answer.inputs.sampleId
                    ? <span key={id} className="hc-sample is-on" aria-current="page">{s.inputs.currency}</span>
                    : <Link key={id} href={`/?s=${encodeURIComponent(id)}`} className="hc-sample" scroll={false}>{s.inputs.currency}</Link>;
                })}
              </nav>
            ) : null}
          </div>

          <div className="hc-field">
            <div className="hc-row">
              <label htmlFor="hero-bill" className="hc-k">Bill</label>
              <output htmlFor="hero-bill" className="hc-v">{formatMoney(point.bill, currency)}</output>
            </div>
            <input id="hero-bill" className="hc-range" type="range" min={0} max={bills.length - 1} step={1} value={index}
              aria-valuetext={formatMoney(point.bill, currency)}
              onChange={event => setBill(bills[Number(event.target.value)])} />
          </div>

          <div className="hc-field hc-due">
            <div className="hc-row">
              <span className="hc-k" id="hero-due">Due</span>
              <span className="hc-v">{formatDate(point.dueDate)}</span>
            </div>
            <div className="hc-pills" role="group" aria-labelledby="hero-due">
              {days.map(d => (
                <button key={d} type="button" className={`hc-pill${d === day ? ' is-on' : ''}`} aria-pressed={d === day}
                  onClick={() => { setDay(d); }}>{DUE_LABELS[d] || `${d} days`}</button>
              ))}
            </div>
          </div>

          <div className="hc-answer" aria-live="polite">
            <p className={`hc-number${short ? ' is-short' : ''}`}>
              {formatMoney(shown, currency)} <span>{short ? 'short' : 'to spare'}</span>
            </p>
            <p className="hc-scope">
              {replaying
                ? <>With the swap, the past year&apos;s worst {point.days} days would leave {formatMoney(after.worstStretch, currency)} of this wallet.</>
                : <>The past year&apos;s worst {point.days} days{stretch?.start ? ` (${formatDate(stretch.start)} to ${formatDate(stretch.end)})` : ''} would leave {formatMoney(point.worstStretch, currency)} of this wallet.</>}
            </p>
          </div>

          {protect ? (
            <p className="hc-protect">
              {protect}{after ? <>{' '}<button type="button" className="hc-replay" aria-pressed={replaying} onClick={() => setWithSwap(v => !v)}>{replaying ? 'Back to as it is' : 'Apply this swap'}</button></> : null}
            </p>
          ) : point.verdict !== 'short' ? <p className="hc-protect">Nothing to do for this bill.</p> : null}

          <Link href={checkPath} className="hero-btn hero-btn-solid hc-cta">Check my own wallet for this bill <span aria-hidden="true">→</span></Link>
          <p className="hc-note"><span className="hc-note-asof">Prices of {formatDate(answer.asOf)}. </span>History, not a forecast. Not financial advice.</p>
        </div>
        </div>
      </div>
      <p className="hero-credit">
        <a href="https://www.metmuseum.org/art/collection/search/45434" target="_blank" rel="noopener noreferrer">
          Katsushika Hokusai, Under the Wave off Kanagawa, ca. 1830–32. The Met, public domain.
        </a>
      </p>
    </section>
  );
}
