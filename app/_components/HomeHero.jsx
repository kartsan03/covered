'use client';
// The home page from the top to the year: the question and the one check link, the example wallet's bill card (its
// answer at any bill and due date) over two more examples, the currencies, the measured real-wallet finding, the
// sections the page passes in, then the wave of every stretch of the example's past year. Every number comes from
// data/sample-grid.json, data/recheck.json and data/headline.json, which the engine built from the same prices as the
// full answer below.
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, useScroll, useTransform } from 'motion/react';
import { buildCheckPath } from '../../lib/ui/check-input.mjs';
import { formatDate, formatFullDate, formatHoldingAmount, formatMoney, formatSampleHoldings, formatTokenAmount } from '../../lib/ui/format.mjs';
import { CURRENCIES } from '../../lib/currencies.mjs';
import { PricesFrom } from './Footer.jsx';
import { GRID_DAYS, gridPoint } from '../../lib/sample-grid.mjs';
import StressWave from './StressWave.jsx';

const DUE_LABELS = { 7: '1 week', 14: '2 weeks', 21: '3 weeks', 30: '30 days' };
const EASE = [0.22, 1, 0.36, 1];
// The first screen arrives in order: each line rises out of a soft blur.
const rise = i => ({
  initial: { opacity: 0, y: 18, filter: 'blur(8px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
  transition: { duration: 0.7, delay: 0.08 + i * 0.09, ease: EASE },
});
const inView = (delay = 0) => ({
  initial: { opacity: 0, y: 28 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '0px 0px -12% 0px' },
  transition: { duration: 0.75, delay, ease: EASE },
});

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

// ---------- Desk art: four objects of our own around the bill, drawn as SVG ----------

function Paperclip() {
  return (
    <svg viewBox="0 0 64 168" fill="none">
      <defs>
        <linearGradient id="clip-wire" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7d97ad" /><stop offset="0.45" stopColor="#e9f1f8" /><stop offset="1" stopColor="#6f889e" />
        </linearGradient>
      </defs>
      <path d="M22 40v96a16 16 0 0 0 32 0V28a22 22 0 0 0-44 0v104a8.5 8.5 0 0 0 17 0V46" stroke="url(#clip-wire)" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

function Phone() {
  return (
    <svg viewBox="0 0 230 460" fill="none">
      <defs>
        <linearGradient id="ph-screen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#eaf5ff" /><stop offset="1" stopColor="#ffffff" /></linearGradient>
        <linearGradient id="ph-body" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3a3f4a" /><stop offset="0.5" stopColor="#14171e" /><stop offset="1" stopColor="#2a2e37" /></linearGradient>
      </defs>
      <rect x="2" y="2" width="226" height="456" rx="38" fill="url(#ph-body)" />
      <rect x="11" y="11" width="208" height="438" rx="30" fill="url(#ph-screen)" />
      <rect x="84" y="22" width="62" height="16" rx="8" fill="#14171e" />
      <text x="30" y="84" fontSize="11" fontWeight="600" fill="#6b7079" letterSpacing="1">BILL DUE</text>
      <text x="30" y="112" fontSize="24" fontWeight="600" fill="#1e1e1e">27 Dec</text>
      <rect x="30" y="134" width="170" height="92" rx="16" fill="#ffffff" stroke="#e3e8ee" />
      {[18, 34, 26, 46, 40, 58, 30, 64, 52, 70].map((h, i) => (
        <rect key={i} x={42 + i * 15} y={212 - h} width="9" height={h} rx="3" fill={i === 6 ? '#f05434' : '#1a96f5'} opacity={i === 6 ? 1 : 0.85} />
      ))}
      <rect x="30" y="246" width="170" height="40" rx="20" fill="#0d111b" />
      <text x="115" y="271" fontSize="12.5" fontWeight="600" fill="#ffffff" textAnchor="middle">Check my wallet</text>
      <rect x="30" y="304" width="120" height="9" rx="4.5" fill="#dfe6ee" />
      <rect x="30" y="322" width="90" height="9" rx="4.5" fill="#e9eef3" />
    </svg>
  );
}

function Calculator() {
  const keys = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) {
    const fill = r === 4 && c === 3 ? '#f05434' : c === 3 ? '#1a96f5' : '#ffffff';
    keys.push(<g key={`${r}-${c}`}>
      <rect x={26 + c * 54} y={122 + r * 44 + 3} width="44" height="34" rx="9" fill="#cfd5dc" />
      <rect x={26 + c * 54} y={122 + r * 44} width="44" height="34" rx="9" fill={fill} stroke={c === 3 ? 'none' : '#e1e5ea'} />
    </g>);
  }
  return (
    <svg viewBox="0 0 260 352" fill="none">
      <defs>
        <linearGradient id="calc-body" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fbfcfd" /><stop offset="1" stopColor="#e3e7ec" /></linearGradient>
      </defs>
      <rect x="2" y="2" width="256" height="348" rx="30" fill="url(#calc-body)" stroke="#d3d8de" />
      <rect x="24" y="26" width="212" height="72" rx="14" fill="#e4ece8" />
      <text x="222" y="74" fontSize="30" fontWeight="600" fill="#2b2f36" textAnchor="end">450,000</text>
      {keys}
    </svg>
  );
}

function Coins() {
  const coin = (x, y, k) => (
    <g key={k}>
      <path d={`M${x} ${y}v16a46 15 0 0 0 92 0v-16z`} fill="#d39417" />
      <ellipse cx={x + 46} cy={y + 16} rx="46" ry="15" fill="#c2860f" />
      <ellipse cx={x + 46} cy={y} rx="46" ry="15" fill="#ffd36b" />
      <ellipse cx={x + 46} cy={y} rx="34" ry="10" fill="none" stroke="#e8ad2a" strokeWidth="3" />
    </g>
  );
  return (
    <svg viewBox="0 0 200 190" fill="none">
      {[0, 1, 2, 3].map(i => coin(26 + (i % 2) * 4, 150 - i * 20, i))}
      <g transform="rotate(-24 150 120)">{coin(104, 132, 'lean')}</g>
    </svg>
  );
}

// The four objects come in from the edges on load and drift apart as the page scrolls.
function DeskArt() {
  const { scrollY } = useScroll();
  const up = useTransform(scrollY, [0, 900], [0, -110]);
  const down = useTransform(scrollY, [0, 900], [0, 80]);
  const item = (cls, from, delay, drift, art) => (
    <motion.div className={`desk-item ${cls}`} style={{ y: drift }}>
      <motion.div initial={{ opacity: 0, ...from }} animate={{ opacity: 1, x: 0, y: 0, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 70, damping: 18, delay }}>{art}</motion.div>
    </motion.div>
  );
  return (
    <div className="desk" aria-hidden="true">
      {item('desk-clip', { x: -80, y: -30, rotate: -25 }, 0.35, down, <Paperclip />)}
      {item('desk-phone', { x: 120, y: -60, rotate: 10 }, 0.45, up, <Phone />)}
      {item('desk-calc', { x: -140, y: 60, rotate: 12 }, 0.55, up, <Calculator />)}
      {item('desk-coins', { x: 120, y: 80, rotate: -14 }, 0.65, down, <Coins />)}
    </div>
  );
}

function Tick() {
  return (
    <svg className="tick" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="10" fill="currentColor" />
      <path d="M5.8 10.3l2.8 2.8 5.6-6" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// A back sheet: another example, tilted behind the card.
function Sheet({ sample, side }) {
  if (!sample) return null;
  return (
    <div className={`hc-sheet hc-sheet-${side}`} aria-hidden="true">
      <div className="sheet-row"><span className="sheet-k">Bill</span><span className="sheet-v">{formatMoney(sample.inputs.bill, sample.inputs.currency)}</span></div>
      <div className="sheet-row"><span className="sheet-k">Paid from</span><span className="sheet-v">{formatSampleHoldings(sample)}</span></div>
      <div className="sheet-row"><span className="sheet-k">Short by</span><span className="sheet-v">{formatMoney(sample.shortBy || 0, sample.inputs.currency)}</span></div>
    </div>
  );
}

export default function HomeHero({ answer, grid, samples = [], wave = null, study = null, children = null }) {
  const currency = answer.inputs.currency;
  const days = useMemo(() => GRID_DAYS.filter(d => grid?.points?.some(p => p.days === d)), [grid]);
  const [day, setDay] = useState(answer.inputs.window);
  const bills = useMemo(() => [...new Set((grid?.points || []).filter(p => p.days === day).map(p => p.bill))].sort((a, b) => a - b), [grid, day]);
  const [bill, setBill] = useState(answer.inputs.bill);
  // One tap previews the proposed swap on the same past year (nothing is sent); the bill stays where it is.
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
  const others = samples.filter(s => s.inputs.sampleId !== answer.inputs.sampleId);
  const tested = study?.realPriceSet?.wallets;
  const built = answer.funnel || {};
  const builtAfter = answer.protect?.after;
  const real = study?.realPriceSet;

  return (
    <>
    <section className="hero" aria-label="Covered">
      <DeskArt />
      <div className="hero-copy">
        <motion.p className="hero-pill" {...rise(0)}>
          {tested ? `Tested on ${tested} real Solana wallets` : 'Read-only check on Solana'}
        </motion.p>
        <motion.div {...rise(1)}>
          <h1 className="hero-title">Will your crypto pay the bill if the worst weeks come back?</h1>
        </motion.div>
        <motion.p className="hero-sub" {...rise(2)}>
          Covered replays the past year&apos;s worst weeks on a Solana wallet before a bill is due, and shows the one swap that would have closed the gap.
        </motion.p>
        <motion.div className="hero-actions" {...rise(3)}>
          <Link href={checkPath} className="hc-cta">Check my own wallet for this bill <span aria-hidden="true">→</span></Link>
        </motion.div>
        <motion.ul className="hero-checks" {...rise(4)}>
          <li><Tick />Read-only</li>
          <li><Tick />{built.windowsChecked ? `${built.windowsChecked} stretches replayed` : 'Every stretch replayed'}</li>
          <li><Tick />One swap{builtAfter?.verdict === 'covered' ? <span className="hero-delta"><i aria-hidden="true">▲</i> covered</span> : null}</li>
        </motion.ul>
      </div>

      <div className="hc-stack">
        <motion.div className="hc-sheets" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.9, delay: 0.55, ease: EASE }}>
          <Sheet sample={others[0]} side="left" />
          <Sheet sample={others[1]} side="right" />
        </motion.div>
        <motion.div className="hero-card" role="group" aria-label="Example wallet"
          initial={{ opacity: 0, y: 90, rotate: -1.5 }} animate={{ opacity: 1, y: 0, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 60, damping: 16, delay: 0.42 }}>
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

          <div className="hc-answer" aria-live="polite">
            <p className="hc-k mono">If the worst weeks came back</p>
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

          <div className="hc-swap">
            <p className="hc-k mono">The one swap</p>
            {protect ? (
              <p className="hc-protect">
                {protect}{after ? <>{' '}<button type="button" className={`hc-replay${replaying ? ' is-on' : ''}`} aria-pressed={replaying} onClick={() => setWithSwap(v => !v)}>{replaying ? 'Back to as it is' : 'Preview after swap'}</button></> : null}
              </p>
            ) : point.verdict !== 'short' ? <p className="hc-protect">Nothing to do for this bill.</p> : null}
          </div>

          <div className="mark-footer mono">
            <p className="hc-note">History, not a forecast. Not financial advice.</p>
            <PricesFrom />
          </div>
        </motion.div>
      </div>
    </section>

    <section className="logos" aria-label={`Bills in ${CURRENCIES.length} currencies`}>
      <motion.p className="logos-cap" {...inView()}>Bills in {CURRENCIES.length} currencies, priced with CoinGecko</motion.p>
      <div className="marquee">
        <motion.div className="marquee-track" animate={{ x: ['0%', '-50%'] }} transition={{ duration: 90, ease: 'linear', repeat: Infinity }}>
          {[0, 1].map(copy => (
            <ul key={copy} className="marquee-set" aria-hidden={copy ? 'true' : undefined}>
              {CURRENCIES.map(c => <li key={c.code}><b>{c.code}</b><span>{c.name}</span></li>)}
            </ul>
          ))}
        </motion.div>
      </div>
    </section>

    {real ? (
      <section className="finding" aria-label="What real wallets show">
        <motion.figure className="finding-panel" {...inView()}>
          <div className="meter" role="img" aria-label={`${real.short['1.5']} of ${real.wallets} wallets short`}>
            {Array.from({ length: 10 }, (_, i) => (
              <motion.i key={i} className={i < Math.round((real.short['1.5'] / real.wallets) * 10) ? 'is-short' : ''}
                initial={{ scale: 0 }} whileInView={{ scale: 1 }} viewport={{ once: true }}
                transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.2 + i * 0.05 }} />
            ))}
          </div>
          <blockquote className="finding-quote">
            “{real.short['1.5']} of {real.wallets} real Solana wallets holding 1.5 times their bill would have come up short if January 2026 came back.”
          </blockquote>
          <figcaption className="finding-sign">{real.wallets} wallets on Solana&apos;s busiest pools, read on {formatFullDate(study._meta.date)}</figcaption>
          <PricesFrom />
        </motion.figure>
      </section>
    ) : null}

    {children}

    {wave ? (
      <section className="year" id="how" aria-label="How it works">
        <div className="wrap">
          <motion.h2 className="h2 year-title" {...inView()}>Replay the past year before the bill is due</motion.h2>
          <motion.div className="sub-head" {...inView(0.05)}>
            <h3 className="sub-title">Every stretch of the year, against your bill</h3>
            <p className="sub-text">
              <span className="ink">Each column is one {wave.window}-day stretch of the past year, replayed on today&apos;s wallet.</span>{' '}
              Coral where it would fall short of the bill, blue where it holds, green with the swap applied. Change the bill or the due date on the card at the top and the wave follows.
            </p>
          </motion.div>
          <motion.div className="year-panel" {...inView(0.08)}>
            <div className="year-paper">
              <StressWave wave={wave} beam={onWave ? point.bill : wave.bill} showAfter={waveAfter}
                matches={onWave && (!replaying || waveAfter)}
                onReset={() => { setDay(wave.window); setBill(wave.bill); }} />
            </div>
          </motion.div>
          {built.windowsChecked ? (
            <motion.figure className="quote-line" {...inView(0.05)}>
              <span className="quote-dots" aria-hidden="true"><i /><i /><i /><i /><i /></span>
              <blockquote>
                “{built.shortStretches === 1 ? 'One stretch' : `${built.shortStretches} stretches`} in {built.windowsChecked} would have left this wallet short of the bill.
                {builtAfter ? (builtAfter.verdict === 'covered' ? ' With the one swap, none would.”' : ` With the one swap, ${builtAfter.shortStretches} would.”`) : '”'}
              </blockquote>
              <figcaption className="sign">The {currency} example, as built</figcaption>
            </motion.figure>
          ) : null}
        </div>
      </section>
    ) : null}
    </>
  );
}
