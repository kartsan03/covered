'use client';
// The home page's first screen and the strip under it. Left-aligned: the measured finding as a one-line ticker, the
// question, one line on what Covered does, and the one field (a Solana address straight into /check). Under it, the
// stone stage: the example wallet's replay (switch ARS, TRY, PHP; preview the one swap and watch every stretch of
// the year move), the stretch-by-stretch scan beside it, and the mainnet swap that already ran. Then the telemetry
// strip (each figure read from the data files) and the 44 bill currencies.
// Example numbers come from data/samples.json and data/stretch-wave.json, which the engine built from the same
// prices as the full answers; the real-wallet figures come from data/cohort.json; the swap from docs/SWAP-PROOF.md.
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import { CURRENCIES } from '../../lib/currencies.mjs';
import { formatCompactToken, formatMoney, formatTokenAmount } from '../../lib/ui/format.mjs';
import ActionBar from './ActionBar.jsx';
import { PricesFrom } from './Footer.jsx';
import Odometer from './Odometer.jsx';
import StressWave from './StressWave.jsx';

const EASE = [0.22, 1, 0.36, 1];
// The first screen arrives in order: each line rises out of a soft blur.
const rise = i => ({
  initial: { opacity: 0, y: 14, filter: 'blur(6px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
  transition: { duration: 0.7, delay: 0.06 + i * 0.08, ease: EASE },
});

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
// The counted holdings as amount and symbol pairs; amounts of a million or more in short form (6M).
export function holdingPairs(answer) {
  const counted = (answer?.holdings || []).filter(h => h.counted);
  return (counted.length ? counted : (answer?.holdings || []).slice(0, 3)).map(h => ({
    symbol: h.symbol,
    amount: Math.abs(Number(h.amount)) >= 1e6 ? compact.format(Number(h.amount)) : formatCompactToken(h.amount, h.symbol),
  }));
}

// The one swap in a few words: what goes in and what comes out.
export function swapWords(answer) {
  const p = answer?.protect;
  if (!p?.possible) return null;
  const from = p.fromSymbol === 'SOL' ? formatTokenAmount(p.inputEstimate, 'SOL') : formatCompactToken(p.inputEstimate, p.fromSymbol);
  return { from: `${from} ${p.fromSymbol}`, to: `${formatTokenAmount(Number(p.outAmount), p.target)} ${p.target}` };
}

const pct1 = value => `${Number(value).toFixed(1)}%`;
const amountOf = (holdings, symbol) => holdings?.find(h => h.symbol === symbol)?.amount || 0;

function Spark() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M3.4 3.4l2.1 2.1M10.5 10.5l2.1 2.1M3.4 12.6l2.1-2.1M10.5 5.5l2.1-2.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

// Left card: every stretch of the example's past year as one cell, brick where the wallet would have come up short.
function ScanCard({ answer, after }) {
  const map = answer.funnel?.shortMap;
  const afterMap = answer.protect?.after?.shortMap;
  const cells = typeof map === 'string' && /^[01]+$/.test(map) ? map : null;
  const shown = after && typeof afterMap === 'string' && afterMap.length === cells?.length ? afterMap : cells;
  if (!shown) return null;
  const short = shown.split('1').length - 1;
  return (
    <motion.div className="float-card stage-scan" aria-hidden="true" initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.8, delay: 0.55, ease: EASE }}>
      <p className="card-k">Replaying {shown.length} stretches</p>
      <div className="scan-cells is-armed">
        {[...cells].map((c, i) => (
          <i key={i} className={shown[i] === '1' ? 'is-short' : c === '1' ? 'is-fixed' : undefined} style={{ '--i': i }} />
        ))}
      </div>
      <dl className="scan-rows">
        <div><dt>Window</dt><dd>{answer.inputs.window} days</dd></div>
        <div><dt>{after ? 'Short after the swap' : 'Short'}</dt><dd>{short === 0 ? 'none' : `${short} of ${shown.length}`}</dd></div>
      </dl>
    </motion.div>
  );
}

// Right card: the Protect swap that already ran on mainnet, linking down to its full proof.
function ProofCard({ proof }) {
  if (!proof) return null;
  const solBefore = amountOf(proof.before.holdings, 'SOL');
  const solAfter = amountOf(proof.after.holdings, 'SOL');
  const bought = proof.after.holdings.filter(h => h.symbol !== 'SOL' && !(amountOf(proof.before.holdings, h.symbol) > 0));
  return (
    <motion.a href="#swap-proof" className="float-card stage-proof" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.8, delay: 0.65, ease: EASE }}>
      <span className="handle h-tl" aria-hidden="true" /><span className="handle h-tr" aria-hidden="true" />
      <span className="handle h-bl" aria-hidden="true" /><span className="handle h-br" aria-hidden="true" />
      <span className="card-k">Solana mainnet · execution proof</span>
      <span className="sp-flow">{formatTokenAmount(solBefore, 'SOL')} SOL <span>→</span> {formatTokenAmount(solAfter, 'SOL')} SOL{bought.map(h => ` + ${formatTokenAmount(h.amount, h.symbol)} ${h.symbol}`).join('')}</span>
      <span className="sp-pill">{proof.after.verdict === 'covered' ? 'Covered' : 'Still short'}</span>
      <dl className="sp-rows">
        {Number.isInteger(proof.slot) ? <div><dt>Finalized slot</dt><dd>{proof.slot.toLocaleString('en-US')}</dd></div> : null}
        <div><dt>Route</dt><dd>Jupiter ExactOut</dd></div>
        <div><dt>Custody</dt><dd>0% · signed in the wallet</dd></div>
      </dl>
      <span className="sp-go">See the proof <span aria-hidden="true">↓</span></span>
    </motion.a>
  );
}

export default function HomeHero({ samples = [], initialId = null, waves = {}, cohort = null, proof = null }) {
  const [id, setId] = useState(initialId || samples[0]?.inputs?.sampleId);
  const [withSwap, setWithSwap] = useState(false);
  const answer = samples.find(s => s.inputs.sampleId === id) || samples[0];
  const wave = answer ? waves[answer.inputs.sampleId] || null : null;
  const usd = cohort?.USD;
  const kept = cohort?._meta?.walletsKept;
  const holdings = useMemo(() => holdingPairs(answer), [answer]);
  if (!answer) return null;
  const currency = answer.inputs.currency;
  const after = answer.protect?.possible ? answer.protect.after : null;
  const replaying = Boolean(after && withSwap);
  const short = replaying ? after.verdict === 'short' : answer.verdict === 'short';
  const figure = replaying
    ? (after.verdict === 'short' ? after.shortBy : after.worstStretch - answer.inputs.bill)
    : (answer.verdict === 'short' ? answer.shortBy : answer.spare);
  const swap = swapWords(answer);
  const windows = answer.funnel?.windowsChecked;
  const pick = next => { setId(next); setWithSwap(false); };

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="wrap hero-copy">
          {usd && kept ? (
            <motion.p className="ticker" {...rise(0)}>
              <span>Real Solana wallets short at {cohort._meta.holdingsToBill}× buffer:</span>
              <span className="ticker-v"><b>{pct1(usd.pctShort)}</b><i aria-hidden="true" />{kept.toLocaleString('en-US')} wallets tested</span>
            </motion.p>
          ) : null}
          <motion.h1 className="hero-title" id="hero-title" {...rise(1)}><span>Will your crypto pay the bill?</span> <span>Know before it drops.</span></motion.h1>
          <motion.p className="hero-sub" {...rise(2)}>
            Replay the past year&apos;s worst 21 days on any Solana wallet — then size one non-custodial swap before your bill is due.
          </motion.p>
          <motion.div className="hero-action" {...rise(3)}><ActionBar id="hero-wallet" /></motion.div>
          <motion.p className="hero-quiet" {...rise(4)}>
            <span>Or try a seeded example:</span>
            {samples.map((s, i) => (
              <span key={s.inputs.sampleId}>{i ? '· ' : ''}<Link prefetch={false} href={`/example?s=${encodeURIComponent(s.inputs.sampleId)}`}>{s.inputs.currency}</Link></span>
            ))}
            {proof ? <span>· <a href="#swap-proof">{proof.currency} swap</a></span> : null}
            <span className="q-sep" aria-hidden="true" />
            <span className="q-safe">Read-only · nothing to sign</span>
          </motion.p>
        </div>

        <div className="wrap">
          <motion.div className="stage" initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.35, ease: EASE }}>
            <ScanCard answer={answer} after={replaying} />

            <motion.div className="float-card stage-main" role="group" aria-label="Seeded wallet replay"
              initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 70, damping: 17, delay: 0.45 }}>
              <div className="sr-head">
                <span className="card-k">Live seeded wallet replay</span>
                {samples.length > 1 ? (
                  <div className="seg" role="group" aria-label="Example wallets">
                    {samples.map(s => (
                      <button key={s.inputs.sampleId} type="button" aria-pressed={s.inputs.sampleId === answer.inputs.sampleId}
                        onClick={() => pick(s.inputs.sampleId)}>{s.inputs.currency}</button>
                    ))}
                  </div>
                ) : null}
              </div>
              <div className="sr-body" aria-live="polite">
                <ul className="sr-holdings" aria-label="Holdings">
                  {holdings.map(p => <li key={p.symbol}><b>{p.amount}</b><span>{p.symbol}</span></li>)}
                </ul>
                <p className="sr-bill">Bill {formatMoney(answer.inputs.bill, currency)} · due in {answer.inputs.window} days · {windows ? `${windows} stretches replayed` : 'every stretch replayed'}</p>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.p key={`${id}-${replaying}`} className={`sr-verdict ${short ? 'is-short' : 'is-ok'}`}
                    initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.28, ease: EASE }}>
                    {short
                      ? <><span className="sr-fig">{formatMoney(figure, currency)}</span> <span className="sr-word">short</span></>
                      : <><span className="sr-fig">Covered</span> <span className="sr-word">{formatMoney(Math.max(0, figure), currency)} to spare</span></>}
                  </motion.p>
                </AnimatePresence>
              </div>
              {wave ? (
                <div className="sr-wave">
                  <StressWave wave={wave} beam={wave.bill} showAfter={replaying && Boolean(wave.after)} compact />
                </div>
              ) : null}
              <div className="sr-foot">
                <p className="sr-swap">{swap ? <>One swap: <b>{swap.from}</b> → <b>{swap.to}</b></> : 'Nothing to swap for this bill.'}</p>
                {after ? (
                  <button type="button" className="sr-toggle" aria-pressed={replaying} onClick={() => setWithSwap(v => !v)}>
                    {replaying ? 'Back to as it is' : <>Preview after 1 swap <span aria-hidden="true">→</span></>}
                  </button>
                ) : null}
              </div>
            </motion.div>

            <ProofCard proof={proof} />

            <div className="stage-foot">
              <PricesFrom />
              <p>History, not a forecast. Not financial advice.</p>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="telemetry" aria-label="Measured so far">
        <div className="wrap tel-row">
          <p className="tel-lead"><Spark />Measured, not modelled:</p>
          <dl className="tel-list">
            {kept ? <div className="tel-item"><dt>Wallets tested</dt><dd><Odometer value={kept.toLocaleString('en-US')} /></dd></div> : null}
            <div className="tel-item"><dt>Bill currencies</dt><dd><Odometer value={CURRENCIES.length} delay={0.1} /></dd></div>
            {windows ? <div className="tel-item"><dt>{answer.inputs.window}-day stretches replayed</dt><dd><Odometer value={windows} delay={0.2} /></dd></div> : null}
            {Number.isInteger(proof?.slot) ? <div className="tel-item"><dt>Mainnet Protect swap</dt><dd><Odometer value={`Slot ${proof.slot.toLocaleString('en-US')}`} delay={0.3} /></dd></div> : null}
            <div className="tel-item"><dt>Custody</dt><dd><Odometer value="0% non-custodial" delay={0.4} /></dd></div>
          </dl>
        </div>
        <div className="marquee" aria-label={`Bills in ${CURRENCIES.length} currencies`}>
          <motion.div className="marquee-track" animate={{ x: ['0%', '-50%'] }} transition={{ duration: 45, ease: 'linear', repeat: Infinity }}>
            {[0, 1].map(copy => (
              <ul key={copy} className="marquee-set" aria-hidden={copy ? 'true' : undefined}>
                {CURRENCIES.map(c => <li key={c.code}><b>{c.code}</b><span>{c.name}</span></li>)}
              </ul>
            ))}
          </motion.div>
        </div>
      </section>
    </>
  );
}
