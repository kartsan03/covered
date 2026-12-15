'use client';
// The home page's first screen: the question, one line on what Covered does and the one field (a Solana address
// straight into /check). Under it, one calm surface with an example wallet: pick ARS, TRY or PHP, read the verdict,
// see every window of the past year against the bill, and preview the one swap that closes the gap. Then three
// measured figures on a hairline strip and the 44 bill currencies.
// Example numbers come from data/samples.json and data/recheck.json, which the engine built from the same prices as
// the full answers; the real-wallet figures come from data/cohort.json.
import { useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import { CURRENCIES } from '../../lib/currencies.mjs';
import { formatCompactToken, formatLowestWithDrops, formatMoney, formatTokenAmount } from '../../lib/ui/format.mjs';
import { fillFlags } from '../../lib/ui/drawdown.mjs';
import ActionBar from './ActionBar.jsx';
import DrawdownChart from './DrawdownChart.jsx';
import Verdict from './Verdict.jsx';
import WalletConnectButton from './WalletConnectButton.jsx';

const EASE = [0.22, 1, 0.36, 1];
// The first screen arrives in order: each line rises out of a soft blur.
const rise = i => ({
  initial: { opacity: 0, y: 14, filter: 'blur(6px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
  transition: { duration: 0.7, delay: 0.06 + i * 0.08, ease: EASE },
});

// The one swap in a few words: what goes in and what comes out.
export function swapWords(answer) {
  const p = answer?.protect;
  if (!p?.possible) return null;
  const from = p.fromSymbol === 'SOL' ? formatTokenAmount(p.inputEstimate, 'SOL') : formatCompactToken(p.inputEstimate, p.fromSymbol);
  return { from: `${from} ${p.fromSymbol}`, to: `${formatTokenAmount(Number(p.outAmount), p.target)} ${p.target}` };
}

export default function HomeHero({ samples = [], initialId = null, waves = {}, cohort = null }) {
  const [id, setId] = useState(initialId || samples[0]?.inputs?.sampleId);
  const [withSwap, setWithSwap] = useState(false);
  const answer = samples.find(s => s.inputs.sampleId === id) || samples[0];
  if (!answer) return null;
  const wave = waves[answer.inputs.sampleId] || null;
  const { currency, bill, window: days } = answer.inputs;
  const after = answer.protect?.possible ? answer.protect.after : null;
  const previewing = Boolean(after && withSwap);
  const side = previewing ? after : answer;
  const short = side.verdict === 'short';
  const figure = short ? side.shortBy : previewing ? after.worstStretch - bill : answer.spare;
  const worst = previewing ? after.worstStretch : answer.funnel.worstStretch;
  const shortCount = previewing ? after.shortStretches : answer.funnel.shortStretches;
  const activeMap = previewing ? after.shortMap : answer.funnel.shortMap;
  const lowestLine = formatLowestWithDrops(worst, currency, shortCount, answer.funnel.windowsChecked, activeMap, days);
  // The euro example is the swap made on mainnet; the others are example wallets replayed through saved prices.
  const realSwap = answer.inputs.sampleId === 'eur';
  const swap = swapWords(answer);
  // The euro example shows what the mainnet swap actually received, not the estimate it was offered.
  const got = realSwap ? after?.holdings?.find(t => t.symbol === 'EURC') : null;
  const kept = cohort?._meta?.walletsKept;
  const usd = cohort?.USD;
  const pick = next => { setId(next); setWithSwap(false); };

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="wrap hero-copy">
          <motion.h1 className="hero-title" id="hero-title" {...rise(0)}><span>Will your crypto pay the bill?</span> <span>Know before it drops.</span></motion.h1>
          <motion.p className="hero-sub" {...rise(1)}>
            Rent, a phone bill, a flight in three weeks. One real €12 bill: a wallet €4.28 short in its worst 21 days,
            then €0.22 to spare after one swap.
          </motion.p>
          <Link className="proof-jump" prefetch={false} href="/check?s=eur#replay">Replay the €12 bill without connecting →</Link>
          <motion.div className="hero-action" {...rise(2)}><ActionBar id="hero-wallet" promptOnEmpty /></motion.div>
          <motion.div className="hero-quiet" {...rise(3)}>
            <WalletConnectButton variant="inline" />
            <span aria-hidden="true">·</span>
            <span>Or paste any address — nothing to sign.</span>
            <Link prefetch={false} href="/example">See a worked example</Link>
          </motion.div>
          <p className="hero-quiet">
            <span>Open source</span>
            <span aria-hidden="true">·</span>
            <a href="https://github.com/kartsan03/covered" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
            <span aria-hidden="true">·</span>
            <a href="https://youtu.be/W-MghRLo5rI" target="_blank" rel="noopener noreferrer">49 s demo ↗</a>
          </p>
        </div>

        <div className="wrap">
          <motion.div className="showcase" role="group" aria-label={`Example: a ${currency} bill`}
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.32, ease: EASE }}>
            <div className="sc-top">
              {samples.length > 1 ? (
                <div className="seg" role="group" aria-label="Example bill currency">
                  {samples.map(s => (
                    <button key={s.inputs.sampleId} type="button" aria-pressed={s.inputs.sampleId === answer.inputs.sampleId}
                      onClick={() => pick(s.inputs.sampleId)}>{s.inputs.currency}</button>
                  ))}
                </div>
              ) : null}
              <p className="sc-bill">{formatMoney(bill, currency)} bill · due in {days} days · {realSwap ? 'swapped on mainnet' : 'example wallet, historical replay'}</p>
            </div>
            <div className="sc-head">
              <Verdict className="verdict sc-verdict" short={short} amount={formatMoney(Math.max(0, figure), currency)} />
              <p className="sc-sub">{lowestLine}</p>
            </div>
            {wave ? (
              <div className="sc-chart">
                <DrawdownChart key={id} quiet values={wave.values} after={wave.after} filled={fillFlags(wave.fillMap)} afterFilled={fillFlags(wave.afterFillMap)}
                  bill={bill} currency={currency} firstStart={answer.funnel.firstStart || wave.yearStart} lastStart={answer.funnel.lastStart}
                  window={days} showAfter={previewing} />
              </div>
            ) : null}
            <div className="sc-foot">
              <p className="sc-swap">{got ? <>Swapped SOL for <b>{formatTokenAmount(got.amount, 'EURC')} EURC</b> on mainnet</> : swap ? <>Swap <b>{swap.from}</b> → <b>{swap.to}</b></> : 'Nothing to swap for this bill.'}</p>
              {after ? (
                <button type="button" className="sr-toggle" aria-pressed={previewing} onClick={() => setWithSwap(v => !v)}>
                  {previewing ? 'View before swap' : <>{got ? 'View after swap' : 'Preview after swap'} <span aria-hidden="true">→</span></>}
                </button>
              ) : null}
            </div>
          </motion.div>
        </div>
      </section>

      <section className="facts" aria-label="Measured so far">
        <div className="wrap">
          <ul className="fact-strip">
            {kept ? <li><b>{kept.toLocaleString('en-US')}</b><span>Solana wallets checked</span></li> : null}
            {usd && kept ? <li><b>{Math.round(usd.pctShort)}%</b><span>fell short starting with {cohort._meta.holdingsToBill}× the bill</span></li> : null}
            <li><b>0%</b><span>custody — your wallet signs</span></li>
          </ul>
          <p className="fact-note">
            <span>Market data by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">CoinGecko</a>
              {' · '}<a href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer">GeckoTerminal</a></span>
            <span>History, not a forecast. Not financial advice.</span>
          </p>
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
