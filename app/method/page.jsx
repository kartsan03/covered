import { ArrowDownUp, ChartNoAxesCombined, ReceiptText, Wallet } from 'lucide-react';
import { getCohort, getHeadline } from '../../lib/server/check.mjs';
import { formatFullDate } from '../../lib/ui/format.mjs';
import { headlineLines } from '../../lib/ui/headline.mjs';
import { cohortPoolSource, cohortRebuildCommand } from '../../lib/ui/cohort.mjs';
import Footer, { PricesFrom } from '../_components/Footer.jsx';
import BackToCheckLink from '../_components/BackToCheckLink.jsx';
import StudioBar from '../_components/StudioBar.jsx';

export const metadata = {
  title: 'Method · Covered',
};

const intFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const count = n => (Number.isInteger(n) ? intFmt.format(n) : '\u2014');

export default function MethodPage() {
  const cohort = getCohort();
  const headline = getHeadline();
  const hm = headline?._meta || null;
  const atTimes = times => headline?.sensitivity.find(s => s.holdingsToBill === times);
  const rp = headline?.realPriceSet || null;
  const meta = cohort?._meta || null;
  const filters = meta?.filters || null;
  const dropped = meta?.dropped || null;
  const sensitivityRatios = (cohort?.USD?.sensitivity || [])
    .map(entry => entry.holdingsToBill)
    .filter(Number.isFinite)
    .sort((a, b) => b - a);
  const measuredDate = meta ? formatFullDate(meta.date) : '';
  const poolsUsed = Number.isInteger(meta?.poolsUsed) ? intFmt.format(meta.poolsUsed) : null;
  const tradesRead = Number.isInteger(meta?.tradesRead) ? intFmt.format(meta.tradesRead) : null;
  const minUsd = filters ? intFmt.format(filters.walletShowsUsd.min) : null;
  const maxUsd = filters ? intFmt.format(filters.walletShowsUsd.max) : null;
  const minDays = filters ? intFmt.format(filters.minimumHistoryDays) : null;
  const minSharePct = filters ? Math.round(filters.minimumHistorySaleShare * 100) : null;
  const repeatCutoff = Number.isInteger(filters?.maximumTradesPerAddress)
    ? filters.maximumTradesPerAddress + 1
    : 3;
  const highFreqDropped = Number.isInteger(meta?.highFrequencyDropped)
    ? intFmt.format(meta.highFrequencyDropped)
    : null;
  const candidatesFound = Number.isInteger(meta?.candidatesFound)
    ? intFmt.format(meta.candidatesFound)
    : null;
  const candidatesTried = Number.isInteger(meta?.candidatesTried)
    ? intFmt.format(meta.candidatesTried)
    : null;
  const walletsKept = meta ? intFmt.format(meta.walletsKept) : null;
  const failedWallets = Number.isInteger(meta?.failedWallets) ? meta.failedWallets : 0;
  // The human layer: one figure, one sentence, two bars. The raw counts sit in the collapsed sections below.
  // The figure is the scaled cohort (data/cohort.json); the two bars are the January 2026 study (data/headline.json).
  const lines = rp && hm ? headlineLines(headline) : null;
  const usd = meta && Number.isInteger(cohort?.USD?.walletsShort) ? cohort.USD : null;
  const codes = cohort ? Object.keys(cohort).filter(key => key !== '_meta') : [];
  const atRatio = (row, times) => row?.sensitivity?.find(entry => entry.holdingsToBill === times);
  const rebuild = meta && filters ? cohortRebuildCommand(meta) : null;
  const ratios = ['2', '1.5', '1.25'];
  const bar = (n, of) => `${Math.max(0, Math.min(100, (n / of) * 100)).toFixed(2)}%`;
  const steps = [
    [Wallet, 'Read the wallet', 'Every token in a Solana wallet, priced with CoinGecko in the bill’s currency.'],
    [ChartNoAxesCombined, 'Replay the past year', 'Every stretch as long as the time to the due date, with all tokens on the same past dates. The stretches overlap: each starts one day after the last, so one bad month shows up in many of them. We also count separate drops.'],
    [ReceiptText, 'Compare with the bill', 'The worst stretch against the bill: short, or covered with money to spare.'],
    [ArrowDownUp, 'Size one swap', 'If short, part of the token behind most of the drop goes into USDC or EURC through Jupiter. You sign it.'],
  ];

  return (
    <>
    <StudioBar current="method" />
    <main className="shell studio-main method-page">
      <nav className="method-nav mono" aria-label="Back"><BackToCheckLink /></nav>

      <div className="premise-grid">
      <section className="hero-metric method-hero saffron-panel" id={meta && filters ? 'real-wallets' : undefined} aria-label="What real wallets show">
        <p className="meta method-k">How Covered works</p>
        {usd ? (
          <>
            <h1 className="method-figure"><span className="pri">{intFmt.format(usd.walletsShort)} <span className="of">of {intFmt.format(usd.walletsChecked)}</span></span></h1>
            <p className="scope-line base">
              Holding {meta.holdingsToBill} times the bill, {Math.round(usd.pctShort)}% of {walletsKept} real wallets trading on {poolsUsed ? `${poolsUsed} ` : ''}busy Solana pools would have come up short if the past year&apos;s worst {meta.windowDays} days came back.
            </p>
          </>
        ) : lines ? (
          <>
            <h1 className="method-figure"><span className="pri">{lines.key}</span></h1>
            <p className="scope-line base">{lines.lead}</p>
          </>
        ) : (
          <h1 className="method-figure"><span className="pri">How Covered works</span></h1>
        )}
        <PricesFrom />
      </section>

      {lines ? (
        <section className="card method-compare" aria-label="January 2026 study: each token replayed, against one rule for all">
          <p className="meta method-card-k">January 2026 study · {rp.wallets} wallets, Jupiter sale prices</p>
          <p className="base method-card-title">Each token on its own prices, against one rule for all</p>
          <div className="compare-row">
            <div className="compare-label"><span className="base">Each token replayed</span><span className="sec">{rp.short['1.5']} of {rp.wallets}</span></div>
            <div className="compare-track"><span className="compare-fill" style={{ '--w': bar(rp.short['1.5'], rp.wallets) }} /></div>
          </div>
          <div className="compare-row is-flat">
            <div className="compare-label"><span className="base">Every token as if it fell like SOL ({rp.solOnlyRule.solJanuaryWorstPct}%)</span><span className="sec">{rp.solOnlyRule.flaggedAt15} of {rp.wallets}</span></div>
            <div className="compare-track"><span className="compare-fill" style={{ '--w': bar(rp.solOnlyRule.flaggedAt15, rp.wallets) }} /></div>
          </div>
          <p className="meta compare-caption">{lines.second}</p>
        </section>
      ) : null}
      </div>

      <div className="track-wrap">
      {/* The numbered orange rail: one stop per section below. */}
      <nav className="rail-col mono" aria-label="Sections">
        <ol className="rail">
          <li><a href="#how"><span className="rail-dot">01</span>How a check works</a></li>
          <li><a href="#limits"><span className="rail-dot">02</span>Limits</a></li>
          <li><a href="#details"><span className="rail-dot">03</span>The details</a></li>
        </ol>
      </nav>
      <div className="track-main">
      <section className="method-steps step-sec" id="how" aria-label="How a check works">
        <h2 className="sec section-title method-steps-title"><span className="mob-step mono">01</span>How a check works</h2>
        <ol className="steps">
          {steps.map(([Icon, title, text], i) => (
            <li key={title} className="card step work-row">
              <span className="who-ico method-step-icon" aria-hidden="true"><Icon strokeWidth={1.5} /></span>
              <span className="step-n mono" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
              <p className="base step-title">{title}</p>
              <p className="meta step-text">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="card method-limits step-sec" id="limits">
        <h2 className="sec section-title"><span className="mob-step mono">02</span>Limits</h2>
        <ul className="limit-list">
          <li>History, not a forecast. A future drop can be steeper or faster than anything in the past year.</li>
          <li>Not financial advice. You choose whether to act and sign every swap in your own wallet.</li>
          <li>Turning crypto into money to pay the bill costs extra. Fees charged by banks, exchanges or people buying your crypto are not included.</li>
          <li>USDC, EURC, and PAXG are issued by companies that can freeze tokens in a wallet.</li>
          <li>Tokens with under 30 days of price history, or no reliable market price, count as zero in the worst-stretch check.</li>
          <li>The EUR 12 replay uses the balances of the wallet from the finalized mainnet swap. The other currency examples are made-up holdings priced with market data, not anyone&apos;s real wallet.</li>
          <li>The swap sells the counted, unlocked token that caused the largest loss in the worst stretch, excluding the target coin. Selling a token other than SOL needs at least 0.02 SOL for fees and a new token account.</li>
        </ul>
      </section>

      <div className="step-sec method-details" id="details">
      <p className="sec section-title method-details-title"><span className="mob-step mono">03</span>The details</p>
      <details className="card hood method-more">
        <summary className="hood-summary base"><h2 className="sec section-title">How each number is made</h2></summary>
        <div className="method-list">
          <div className="method-row">
            <p className="method-term">Wallet shows</p>
            <p className="method-def">
              Every priced token in your Solana wallet at today&apos;s market price, converted into your bill&apos;s currency.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">Could sell for now</p>
            <p className="method-def">
              What selling everything now would bring. We ask Jupiter what selling each token&apos;s full movable amount into USDC would bring. If Jupiter does not answer, we use CoinGecko&apos;s pool-reserve estimate: V × (R/2) / (R/2 + V), where V is the token value and R is the pool reserve. A token with no Jupiter route counts as zero. USDC keeps its priced value. Tokens frozen in your wallet, made so they cannot be transferred, or paused by their issuer count as zero: they cannot be sold. A token that takes a fee on every transfer has that fee taken off (at its highest rate). Then the cost of turning dollars into your currency comes off: half the middle buy-sell gap of the exchanges behind the rate, plus your own exchange fee if you set it on the answer.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">Worst stretch</p>
            <p className="method-def">
              We use the days until your bill is due, with a minimum of 7 and a maximum of 30. We check every stretch of that length in the past year, in your bill&apos;s currency, and show the one that would leave the least money. All your tokens follow the same past dates, because they can fall together. When a token has no CoinGecko price at the start or end of a stretch, its own worst change of the year stands in for that stretch. The answer names the days with no price, says whether every price in the worst stretch is real, and gives the worst of the stretches that use real prices only.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">How often</p>
            <p className="method-def">
              We compare every stretch of the length used in your check in the past 365 days with your bill. All your holdings follow the same dates. The stretches start one day apart, so neighbouring ones share most of their days. Overlapping short stretches are grouped into one drop, including starts a few days apart. A drop shows in real prices when at least one of its stretches uses no stand-in; the answer says how many do. History, not a forecast.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">Exchange rate</p>
            <p className="method-def">
              We use recent local exchange prices for USDT or USDC, tokens that track the US dollar, from CoinGecko. We take the middle rate after leaving out unusually high or low prices. If none are available, we use CoinGecko&apos;s overall rate.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">Swap amount</p>
            <p className="method-def">
              If you are short, we calculate how much of the token causing the largest loss to sell for a set amount of USDC (a digital US dollar), or EURC (a digital euro) for a euro bill. Jupiter, a Solana swap service, finds the swap price. We keep 0.02 SOL for network fees and check the new balances against the same past dates. If that token cannot close the gap, we show what is still missing. Nothing moves unless you approve the swap in your wallet.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">Money beyond the bill</p>
            <p className="method-def">
              Changes over 1 and 3 years, and the worst 30 days of the past year, for USDC, gold (PAXG), and cash in your bill&apos;s currency. USDC is a digital US dollar. PAXG is a token backed by gold. For comparison only, not a suggestion.
            </p>
          </div>
        </div>
      </details>

      {meta && filters ? (
        <details className="card hood method-more">
          <summary className="hood-summary base"><h2 className="sec section-title">Real wallets</h2> <span className="hood-sub">· selection and raw counts</span></summary>
          <div className="table-wrap">
            {usd ? (
              <table className="cohort-table">
                <caption className="meta">Wallets short if the past year&apos;s worst {meta.windowDays} days came back, by bill currency: {walletsKept} wallets, measured {measuredDate}</caption>
                <thead>
                  <tr>
                    <th>Bill in</th>
                    <th className="num">Held 2 times</th>
                    <th className="num">Held {meta.holdingsToBill} times</th>
                    <th className="num">Held 1.25 times</th>
                    <th className="num">Median worst fall</th>
                  </tr>
                </thead>
                <tbody>
                  {codes.map(code => (
                    <tr key={code}>
                      <td>{code}</td>
                      <td className="num">{count(atRatio(cohort[code], 2)?.walletsShort)}</td>
                      <td className="num">{count(cohort[code].walletsShort)}</td>
                      <td className="num">{count(atRatio(cohort[code], 1.25)?.walletsShort)}</td>
                      <td className="num">{Number.isFinite(cohort[code].medianWorstFallPct) ? `${Math.round(cohort[code].medianWorstFallPct)}%` : '\u2014'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            {rp ? (
              <table className="cohort-table">
                <caption className="meta">January 2026 study: wallets short in a {hm?.windowDays || meta.windowDays}-day stretch starting in January 2026, by how many times over they held the bill (US dollars)</caption>
                <thead>
                  <tr>
                    <th>Bill held</th>
                    <th className="num">Each token replayed (of {rp.wallets})</th>
                    <th className="num">Every token as SOL (of {rp.wallets})</th>
                    <th className="num">All {hm.walletsKept}, stand-ins counted</th>
                  </tr>
                </thead>
                <tbody>
                  {ratios.map(r => (
                    <tr key={r}>
                      <td>{r} times</td>
                      <td className="num">{rp.baselines?.replay?.[r] ?? rp.short[r]}</td>
                      <td className="num">{rp.baselines?.solOnly?.[r] ?? '\u2014'}</td>
                      <td className="num">{atTimes(Number(r))?.januaryShort ?? '\u2014'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            <PricesFrom />
          </div>
          <div className="method-list">
            {hm ? (
              <div className="method-row">
                <p className="method-term">January 2026 study</p>
                <p className="method-def">
                  On {formatFullDate(hm.date)}, the {intFmt.format(hm.walletsReread)} wallets kept on {formatFullDate(hm.selectedOn)} were read again; {intFmt.format(hm.walletsKept)} still qualified ({intFmt.format(hm.dropped.underMinimum)} now held under $100 and {intFmt.format(hm.dropped.shortHistory)} had too little price history). Sale values use Jupiter quotes at full size for each holding worth $1 or more and CoinGecko&apos;s pool-reserve estimate for the rest. Tokens CoinGecko gives no value, such as look-alike tokens airdropped to many wallets, count as zero. {rp ? (
                    <>
                      The study counts the {rp.wallets} wallets that had a real CoinGecko price for every token at the start and end of at least one {hm.windowDays}-day stretch beginning in January 2026; for them, only such stretches count. The other {rp.of - rp.wallets} hold a token with no CoinGecko price in January 2026, so their January could only be filled with stand-ins, and they are left out. A wallet counts as short if one of those stretches would have left it below a bill it held that many times over, in US dollars: {rp.short['2']} of {rp.wallets} at 2 times, {rp.short['1.5']} of {rp.wallets} at 1.5 times, {rp.short['1.25']} of {rp.wallets} at 1.25 times. SOL&apos;s own fall was {rp.solShareOfShortfallPct}% of the loss of the wallets short at 1.5 times. Counting every token as if it fell like SOL ({rp.solOnlyRule.solJanuaryWorstPct}% in its worst January stretch) would mark {rp.solOnlyRule.flaggedAt15 === rp.wallets ? `all ${rp.wallets}` : rp.solOnlyRule.flaggedAt15} short at 1.5 times; replaying each token finds {rp.solOnlyRule.replayShortAt15}. With stand-ins counted, all {hm.walletsKept} wallets give {atTimes(2).januaryShort} at 2 times, {atTimes(1.5).januaryShort} at 1.5 times and {atTimes(1.25)?.januaryShort ?? 0} at 1.25 times. To rerun these counts: <code>node scripts/recheck.mjs --cohort</code>.
                    </>
                  ) : null}
                </p>
              </div>
            ) : null}
            <div className="method-row">
              <p className="method-term">Where the wallets came from</p>
              <p className="method-def">
                On {measuredDate}, we read {tradesRead ? `${tradesRead} ` : ''}recent trades on {cohortPoolSource(meta)}. Trades CoinGecko flags as anomalous were left out. Addresses that traded {repeatCutoff} or more times in those lists{highFreqDropped ? ` (${highFreqDropped} addresses)` : ''} were left out as likely automated.
                {rebuild ? <> To draw a fresh selection the same way (today&apos;s pools and trades, so other wallets): <code>{rebuild}</code>.</> : null}
              </p>
            </div>
            <div className="method-row">
              <p className="method-term">Filters</p>
              <p className="method-def">
                {candidatesFound && candidatesTried
                  ? `From ${candidatesFound} remaining addresses, we checked ${candidatesTried} in a shuffled order and kept ${walletsKept} wallets `
                  : `We kept ${walletsKept} wallets `}
                worth ${minUsd} to ${maxUsd} with at least {minSharePct}% of their sale value in tokens with {minDays} or more days of CoinGecko prices.
                {dropped
                  ? ` Left out along the way: ${intFmt.format(dropped.underMinimum)} under $${minUsd}, ${intFmt.format(dropped.overMaximum)} over $${maxUsd}, and ${intFmt.format(dropped.shortHistory)} without enough price history${failedWallets > 0 ? `, plus ${intFmt.format(failedWallets)} whose balances did not load` : ''}.`
                  : (failedWallets > 0 ? ` ${intFmt.format(failedWallets)} ${failedWallets === 1 ? 'wallet' : 'wallets'} did not load and ${failedWallets === 1 ? 'was' : 'were'} skipped.` : '')}
                {meta.stoppedForBudget && Number.isInteger(meta.callBudget)
                  ? ` The run stopped at its budget of ${intFmt.format(meta.callBudget)} data requests, with ${walletsKept} of the ${intFmt.format(filters.requestedWallets)} wallets it asked for.`
                  : ''}
              </p>
            </div>
            <div className="method-row">
              <p className="method-term">Bill rule and sale value</p>
              <p className="method-def">
                Each kept wallet was checked against a {meta.windowDays}-day bill it held {meta.holdingsToBill} times over
                {sensitivityRatios.length >= 2
                  ? ` (and compared with holding ${sensitivityRatios.map(r => `${r} times`).join(' and ')} over)`
                  : ''}. Sale values in this selection use CoinGecko&apos;s pool-reserve estimate, without Jupiter quotes{hm ? <>; the January 2026 study above read its wallets again on {formatFullDate(hm.date)} with Jupiter quotes</> : null}.
              </p>
            </div>
            <div className="method-row">
              <p className="method-term">Privacy and limits</p>
              <p className="method-def">
                Only group totals are published; wallet addresses are not published. Wallets that traded today on busy pools are not all Solana users. History, not a forecast.
              </p>
            </div>
          </div>
        </details>
      ) : null}

      <details className="card hood method-more">
        <summary className="hood-summary base"><h2 className="sec section-title">Data sources</h2></summary>
        <div className="method-list">
          <div className="method-row">
            <p className="method-term">CoinGecko</p>
            <p className="method-def">
              Wallet balances, token prices, daily prices over the past year for listed coins, local exchange prices, and overall currency rates.{' '}
              <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">
                Data provided by CoinGecko
              </a>.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">GeckoTerminal</p>
            <p className="method-def">
              The size of Solana trading markets and past prices for tokens not listed on CoinGecko. CoinGecko keeps about half a year (183 days) of on-chain daily prices; older stretches use that token&apos;s own worst 21 days for a 21-day check. Half-height marks show where prices were filled.{' '}
              <a href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer">
                On-chain data provided by GeckoTerminal
              </a>.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">Jupiter and Solana</p>
            <p className="method-def">
              Jupiter supplies the current swap price and details for your wallet to approve. The Solana network confirms whether the swap went through.
            </p>
          </div>
        </div>
      </details>
      </div>
      </div>
      </div>
    </main>
    <Footer />
    </>
  );
}
