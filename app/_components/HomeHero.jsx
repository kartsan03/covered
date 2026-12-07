'use client';
// First screen of the home page: the example wallet's answer at any bill and due date on the left, and the wave of
// every stretch of its past year on the right. Every number comes from data/sample-grid.json and data/recheck.json,
// which the engine built from the same prices as the full answer below.
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { buildCheckPath } from '../../lib/ui/check-input.mjs';
import { formatDate, formatHoldingAmount, formatMoney, formatSampleHoldings, formatTokenAmount } from '../../lib/ui/format.mjs';
import { PricesFrom } from './Footer.jsx';
import { GRID_DAYS, gridPoint } from '../../lib/sample-grid.mjs';
import StressWave from './StressWave.jsx';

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

export default function HomeHero({ answer, grid, samples = [], wave = null }) {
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
  // The wave is the example as built: its own window, every bill on it (the series does not depend on the bill), and
  // the after-swap series only at its own bill.
  const onWave = Boolean(wave && day === wave.window);
  const waveAfter = Boolean(onWave && replaying && wave.after && point.bill === wave.bill);

  return (
    <>
    <section className="hero-grid" aria-label="Covered">
      <div className="mark-cell">
        <div className="hc-top">
          <div className="hc-who">
            <span className="seed-pill mono">Seeded example</span>
            <span className="hc-holdings">{formatSampleHoldings(answer)}</span>
          </div>
          {samples.length > 1 ? (
            <nav className="hc-samples mono" aria-label="Example wallets">
              {samples.map(s => {
                const id = s.inputs.sampleId;
                return id === answer.inputs.sampleId
                  ? <span key={id} className="hc-sample is-on" aria-current="page">{s.inputs.currency}</span>
                  : <Link key={id} href={`/?s=${encodeURIComponent(id)}`} className="hc-sample" scroll={false}>{s.inputs.currency}</Link>;
              })}
            </nav>
          ) : null}
        </div>

        <h1 className="hero-title">Will your crypto pay the bill if the worst weeks come back?</h1>

        <div className="hero-card" role="group" aria-label="Example wallet">
          <div className="hc-answer" aria-live="polite">
            <p className={`hc-number${short ? ' is-short' : ' is-spare'}`}>
              {formatMoney(shown, currency)} <span>{short ? 'short' : 'to spare'}</span>
            </p>
            <p className="hc-scope">
              {replaying
                ? <>With the swap, the past year&apos;s worst {point.days} days would leave {formatMoney(after.worstStretch, currency)} of this wallet.</>
                : <>The past year&apos;s worst {point.days} days{stretch?.start ? ` (${formatDate(stretch.start)} to ${formatDate(stretch.end)})` : ''} would leave {formatMoney(point.worstStretch, currency)} of this wallet.</>}
            </p>
          </div>

          <div className="hc-controls">
            <div className="hc-field">
              <div className="hc-row">
                <label htmlFor="hero-bill" className="hc-k mono">Bill</label>
                <output htmlFor="hero-bill" className="hc-v">{formatMoney(point.bill, currency)}</output>
              </div>
              <input id="hero-bill" className="hc-range" type="range" min={0} max={bills.length - 1} step={1} value={index}
                aria-valuetext={formatMoney(point.bill, currency)}
                onChange={event => setBill(bills[Number(event.target.value)])} />
            </div>

            <div className="hc-field hc-due">
              <div className="hc-row">
                <span className="hc-k mono" id="hero-due">Due</span>
                <span className="hc-v">{formatDate(point.dueDate)}</span>
              </div>
              <div className="hc-pills" role="group" aria-labelledby="hero-due">
                {days.map(d => (
                  <button key={d} type="button" className={`hc-pill${d === day ? ' is-on' : ''}`} aria-pressed={d === day}
                    onClick={() => { setDay(d); }}>{DUE_LABELS[d] || `${d} days`}</button>
                ))}
              </div>
            </div>
          </div>

          {protect ? (
            <p className="hc-protect">
              {protect}{after ? <>{' '}<button type="button" className={`hc-replay${replaying ? ' is-on' : ''}`} aria-pressed={replaying} onClick={() => setWithSwap(v => !v)}>{replaying ? 'Back to as it is' : 'Apply this swap'}</button></> : null}
            </p>
          ) : point.verdict !== 'short' ? <p className="hc-protect">Nothing to do for this bill.</p> : null}

          <Link href={checkPath} className="hc-cta">Check my own wallet for this bill <span aria-hidden="true">→</span></Link>
        </div>

        <div className="mark-footer mono">
          <p className="hc-note">History, not a forecast. Not financial advice.</p>
          <PricesFrom />
        </div>
      </div>

      <div className="art-cell wave-cell">
        {wave ? (
          <StressWave wave={wave} beam={onWave ? point.bill : wave.bill} showAfter={waveAfter}
            matches={onWave && (!replaying || waveAfter)}
            onReset={() => { setDay(wave.window); setBill(wave.bill); }} />
        ) : null}
      </div>
    </section>

    <section className="sub-strip" aria-label="What Covered does">
      <div className="orange-cell">
        <p>Covered replays the past year&apos;s worst stretches on a Solana wallet before a bill is due. If it falls short, it shows the one swap that would have closed the gap.</p>
      </div>
      <div className="notes-cell">
        <span className="ramp" aria-hidden="true"><i className="ramp-short" /><i className="ramp-hold" /><i className="ramp-after" /></span>
        <p>Each column of the wave is one stretch of the past year replayed on today&apos;s wallet: orange where it would fall short of the bill, ochre where it holds, teal with the swap applied.</p>
      </div>
    </section>
    </>
  );
}
