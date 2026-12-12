// Shared answer layout for server rendering and completed swaps.
// Used on the server by AnswerView (SSR for / and /check) and on the client after a completed swap.
import Link from 'next/link';
import { buildCardPath } from '../../lib/ui/card-query.mjs';
import { buildCheckPath } from '../../lib/ui/check-input.mjs';
import { shortHash } from '../../lib/ui/base58.mjs';
import {
  duplicateHoldingSymbols,
  formatDate,
  formatFullDate,
  formatDateRange,
  formatHoldingAmount,
  formatHoldingDuplicateMint,
  isNotableUncounted,
  formatHoldingQuantity,
  formatChartPrices,
  formatHistoryFill,
  formatObserved,
  formatMoney,
  formatProtectExplanation,
  formatProtectLimitReason,
  formatProtectSource,
  formatSwapCosts,
  formatTokenAmount,
  formatSwapSize,
  formatSwapMove,
  formatCoveredHeading,
  formatPartialCheck,
  answerExtrasOn,
  formatUnchecked,
  formatOfframp,
  formatRateLine,
  formatRatioChangePct,
  formatSampleHoldings,
  formatSignedPct,
  formatStablecoinExplanation,
  formatStretchCount,
  stretchStrip,
  stripRuns,
} from '../../lib/ui/format.mjs';
import CopyLinkButton from './CopyLinkButton.jsx';
import Footer, { PricesFrom } from './Footer.jsx';
import LastCheckBanner from './LastCheckBanner.jsx';
import LocalAsOf from './LocalAsOf.jsx';
import ProtectFlow from './ProtectFlow.jsx';
import ProtectReplay from './ProtectReplay.jsx';
import SwapProofCard from './SwapProofCard.jsx';
import ReminderLink from './ReminderLink.jsx';
import { Alert, AlertDescription } from './ui/alert.jsx';
import StudioBar from './StudioBar.jsx';
import { Badge } from './ui/badge.jsx';
import { Button } from './ui/button.jsx';
import { Input } from './ui/input.jsx';
import { Label } from './ui/label.jsx';
import { headlineLines } from '../../lib/ui/headline.mjs';

// The mainnet swap's raw facts, behind the answer's "Under the hood" tap; the card above shows only its outcome.
function ChainFacts({ proof }) {
  const { signature, staleQuote: q, before, after } = proof;
  const amount = (holdings, symbol) => holdings.find(h => h.symbol === symbol)?.amount || 0;
  const utc = iso => new Date(iso).toISOString().slice(11, 19);
  return (
    <section className="rate-block chain-facts" aria-label="Chain details">
      <p className="meta section-title">The mainnet swap</p>
      <p className="meta">
        Run on {formatFullDate(proof.builtAt)} for a {formatMoney(proof.bill, proof.currency)} bill due {formatDate(proof.dueDate)}: the wallet went
        from {formatTokenAmount(amount(before.holdings, 'SOL'), 'SOL')} SOL to {formatTokenAmount(amount(after.holdings, 'SOL'), 'SOL')} SOL
        and {formatTokenAmount(amount(after.holdings, 'EURC'), 'EURC')} EURC, routed by Jupiter.{' '}
        Transaction: <a className="code" href={`https://solscan.io/tx/${signature}`} target="_blank" rel="noopener noreferrer">{shortHash(signature, 8, 8)}</a>.
      </p>
      <p className="meta">
        Re-reading asks Solana for this finalized transaction through Covered&apos;s own server and compares its before and after
        balances with the ones both answers were built from (the read is kept for up to 5 minutes).
      </p>
      <p className="meta">
        Stale quote: the quote recorded at {utc(q.quotedAt)} UTC ({formatTokenAmount(q.inputSol, 'SOL')} SOL for {formatTokenAmount(q.outAmount, q.target)} {q.target})
        was held {(q.heldMs / 1000).toFixed(1)} s. Covered never sends a quote older than 30 s: the Protect button fetches a fresh one
        and asks again if the price moved.
      </p>
    </section>
  );
}

function WorstStretchChart({ answer }) {
  const { worstPath: path, worstWindow, firstShortDay, worstPathFilled } = answer.funnel;
  if (!Array.isArray(path) || path.length < 2 || !path.every(Number.isFinite) || !worstWindow) return null;
  const { bill, currency, window: days } = answer.inputs;
  // Scale between the lowest and highest of the path and the bill, so the crossing is visible; the start value is labelled.
  const lo = Math.min(...path, bill), hi = Math.max(...path, bill);
  const pad = (hi - lo) * 0.1 || hi * 0.05 || 1;
  const y = value => 22 + (hi + pad - value) / (hi - lo + 2 * pad) * 90;
  const billY = y(bill);
  // Where the line first crosses below the bill (a dot there; none if it starts below or never crosses).
  const i = firstShortDay;
  const crossX = answer.verdict === 'short' && i > 0 && path[i - 1] > path[i]
    ? (i - 1 + Math.min(1, Math.max(0, (path[i - 1] - bill) / (path[i - 1] - path[i])))) / (path.length - 1) * 536 / 560 * 100 : null;
  const billTop = `${billY / 120 * 100}%`;
  const billBelow = path[0] >= bill && billY / 120 <= 0.6;
  const label = `Wallet sale value from ${formatMoney(path[0], currency)} to ${formatMoney(path.at(-1), currency)}, against a bill of ${formatMoney(bill, currency)}, from ${formatFullDate(worstWindow.start)} to ${formatFullDate(worstWindow.end)}.`;
  return (
    <figure className="worst-chart">
      <div className="value-chart">
        <svg role="img" aria-label={label} viewBox="0 0 560 120" preserveAspectRatio="none">
          <line x1="0" x2="560" y1={billY} y2={billY} style={{ stroke: 'var(--ink-2)' }} strokeWidth="1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          <polyline points={path.map((value, i) => `${i / (path.length - 1) * 536},${y(value)}`).join(' ')} fill="none" style={{ stroke: 'var(--ink)' }} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="chart-start meta">{formatMoney(path[0], currency)}</span>
        {/* Below the dashed line only when it sits high in the chart: low down, a label under it would run into the dates. */}
        {/* Above the line near the top, it moves to the right end so it does not sit on the start label. */}
        <span className={!billBelow && billY / 120 < 0.4 ? 'chart-bill chart-bill-end meta' : 'chart-bill meta'} style={{ top: billBelow ? `calc(${billTop} + 4px)` : `calc(${billTop} - 18px)` }}>Bill {formatMoney(bill, currency)}</span>
        {crossX != null ? <span className="chart-dot" style={{ left: `${crossX}%`, top: billTop }} /> : null}
      </div>
      <div className="chart-axis meta"><span>{formatFullDate(worstWindow.start)}</span><span>{formatFullDate(worstWindow.end)}</span></div>
      {firstShortDay != null ? <p className="meta chart-note">{firstShortDay === days ? `Below the bill on day ${days}, the due date` : firstShortDay === 0 ? 'Below the bill from the start' : `Below the bill from day ${firstShortDay} of ${days}`}</p> : null}
    </figure>
  );
}

function clampPct(value, max) {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.max(0, Math.min(100, (value / max) * 100));
}

function ScaleStrip({ answer }) {
  const currency = answer.inputs.currency;
  const windowDays = answer.inputs.window;
  const bill = Math.max(0, Number(answer.inputs.bill) || 0);
  const walletShows = Math.max(0, Number(answer.funnel.walletShows) || 0);
  const couldSellNow = Math.max(0, Number(answer.funnel.couldSellNow) || 0);
  const worstStretch = Math.max(0, Number(answer.funnel.worstStretch) || 0);

  const scaleMax = Math.max(walletShows, bill, 1);
  const pWallet = clampPct(walletShows, scaleMax);
  const pSell = clampPct(couldSellNow, scaleMax);
  const pWorst = clampPct(worstStretch, scaleMax);
  const pBill = clampPct(bill, scaleMax);
  const isShort = answer.verdict === 'short' && pBill > pWorst;

  const billLabelAlign = pBill < 14
    ? 'strip-bill-label strip-bill-label-left'
    : pBill > 86
      ? 'strip-bill-label strip-bill-label-right'
      : 'strip-bill-label';
  // Phones: the label starts or ends at its own line, never pinned to an edge away from it.
  const billLabelPhone = pBill < 50 ? 'strip-bill-phone-start' : 'strip-bill-phone-end';

  return (
    <section className="strip-section" aria-label="Bill coverage scale">
      <div className="strip-top">
        <span className={`meta ${billLabelAlign} ${billLabelPhone}`} style={{ left: `${pBill}%` }}>
          Bill {formatMoney(bill, currency)}
        </span>
      </div>

      <div className="strip-track">
        <div className="strip-wallet" style={{ width: `${pWallet}%` }} />
        <div className="strip-worst-bar" style={{ width: `${pWorst}%` }} />
        {isShort ? (
          <div
            className="strip-gap"
            style={{ left: `${pWorst}%`, width: `${Math.max(0.5, pBill - pWorst)}%` }}
            title={`Short by ${formatMoney(answer.shortBy, currency)}`}
          />
        ) : null}
        <div
          className="strip-mark-sell"
          style={{ left: `${pSell}%` }}
          title={`Could sell for now: ${formatMoney(couldSellNow, currency)}`}
        />
        <div
          className="strip-mark-worst"
          style={{ left: `${pWorst}%` }}
          title={`Worst ${windowDays} days: ${formatMoney(worstStretch, currency)}`}
        />
        <div
          className="strip-bill-line"
          style={{ left: `${pBill}%` }}
          title={`Bill: ${formatMoney(bill, currency)}`}
        />
      </div>

      <div className="strip-axis meta">
        <span>0</span>
        <span>
          {walletShows >= bill
            ? `Wallet shows ${formatMoney(walletShows, currency)}`
            : `Bill ${formatMoney(bill, currency)}`}
        </span>
      </div>

      <div className="strip-legend meta">
        <span className="strip-legend-item">
          <span className="strip-tick" aria-hidden="true" />
          Worst {windowDays} days: {formatMoney(worstStretch, currency)}
        </span>
        <span className="strip-legend-item">
          <span className="strip-tick strip-tick-muted" aria-hidden="true" />
          Could sell for now: {formatMoney(couldSellNow, currency)}
        </span>
        {isShort ? (
          <span className="bad strip-gap-tag">
            Gap: {formatMoney(answer.shortBy, currency)} short
          </span>
        ) : null}
      </div>
    </section>
  );
}

// The measured real-wallet finding, shown under the example answer on the home page. Same sentences as the study.
function StudyCard({ study }) {
  const lines = study ? headlineLines(study) : null;
  if (!lines) return null;
  return (
    <section className="study-card card" aria-label="Measured real-wallet finding">
      <p className="meta">January 2026 replay, measured {formatFullDate(study._meta.date)}</p>
      <p className="sec study-key">{lines.key}</p>
      <p className="base">{lines.lead}</p>
      <p className="meta"><Link prefetch={false} href="/method#real-wallets">How we measured</Link></p>
      <PricesFrom />
    </section>
  );
}

export default function AnswerDisplay({
  answer,
  mode = 'sample',
  samples = [],
  checkedWallet = null,
  beforeShort = null,
  signature = null,
  justProtected = false,
  study = null,
  embedded = false,
  swapProof = null,
  children = null,
}) {
  const isSample = mode === 'sample';
  // On the home page, under its own h2: that page holds the bar, the h1 and the example switch.
  const Heading = embedded ? 'h3' : 'h1';
  const currency = answer.inputs.currency;
  const wallet = isSample ? null : (answer.inputs.wallet || checkedWallet || null);
  const checkPath = buildCheckPath({
    currency,
    bill: answer.inputs.bill,
    dueDate: answer.inputs.dueDate,
    wallet,
    exchangeFeePct: answer.inputs.exchangeFeePct,
  });
  const sampleCheckPath = buildCheckPath({
    currency,
    bill: answer.inputs.bill,
    dueDate: answer.inputs.dueDate,
  });
  const reminderPath = `/api/reminder.ics?${new URLSearchParams({
    c: currency,
    b: String(answer.inputs.bill),
    d: answer.inputs.dueDate,
    ...(wallet ? { w: wallet } : {}),
  }).toString()}`;
  const cardPath = buildCardPath(answer, { beforeShort });

  const isShort = answer.verdict === 'short';
  const worstWindowLabel = formatDateRange(
    answer.funnel?.worstWindow?.start,
    answer.funnel?.worstWindow?.end,
  );
  const worstPctLabel = formatRatioChangePct(answer.funnel?.worstRatio);
  const rateLine = formatRateLine(answer.rate);
  const stretchCountLine = formatStretchCount(answer.verdict, answer.funnel?.shortStretches, answer.funnel?.windowsChecked, answer.inputs.window, answer.funnel?.shortDrops);
  const strip = stretchCountLine ? stretchStrip(answer) : null;
  const extraNotes = (answer.notes || []).filter(
    n => n && n.trim() !== 'History, not a forecast. Not financial advice.',
  );
  const protect = answer.protect;
  const limitReasonText = formatProtectLimitReason(answer);
  const duplicateSymbols = duplicateHoldingSymbols(answer.holdings);
  const checkInTools = (
    <>
      <CopyLinkButton path={isSample ? sampleCheckPath : checkPath} />
      <ReminderLink path={reminderPath} dueDate={answer.inputs.dueDate} />
    </>
  );
  const holdingExplanations = [...new Set((answer.holdings || []).map(row => row.symbol))]
    .map(symbol => formatStablecoinExplanation(symbol, currency)).filter(Boolean);
  const savingsExplanations = [...new Set((answer.savings?.rows || []).map(row => row.asset))]
    .map(symbol => formatStablecoinExplanation(symbol, currency))
    .filter(line => line && !holdingExplanations.includes(line));

  return (
    <>
    {embedded ? null : <StudioBar current={isSample ? 'example' : 'check'} />}
    <main className={embedded ? 'shell studio-main shell-embedded' : 'shell studio-main answer-page'}>
      {embedded ? (
        <div className="sub-head example-head">
          <h2 className="sub-title">The {currency} example in full</h2>
          <p className="sub-text"><span className="ink">The bill and due date it was built with.</span> The verdict, the one swap replayed on the same year, the swap that ran for real, and what real wallets show.</p>
        </div>
      ) : (
        // The strip says what this screen is: a seeded example or a live read of a wallet on Solana.
        <section className="result-strip" aria-label="This check">
          <span className={isSample ? 'seed-pill mono' : 'live-pill mono'}>{isSample ? 'Seeded example' : 'Read live from Solana · nothing signed'}</span>
          <p className="result-strip-line">
            {formatMoney(answer.inputs.bill, currency)} due {formatDate(answer.inputs.dueDate)}
            <span className="hd-result"><time dateTime={answer.asOf}>{formatDate(answer.asOf)}</time><span>{currency}</span>
              {!isSample && wallet ? (
                <Link prefetch={false} href={`${checkPath}&edit=1`}><span className="hd-long">Edit inputs</span><span className="hd-short">Edit</span></Link>
              ) : null}</span>
          </p>
        </section>
      )}
      <div className={`result-grid${(isShort && swapProof) || (isSample && study) ? ' has-side' : ''}`}>
      <div className="result-main">

      {isSample && !embedded ? (
        <div className="bar">
          {samples.length > 1 ? (
            <nav className="sample-switch meta" aria-label="Sample wallets">
              <span className="sample-switch-label">Examples:</span>
              {samples.map(s => {
                const id = s.inputs.sampleId;
                const active = id === answer.inputs.sampleId;
                return active ? (
                  <Badge key={id} className="sample-active rounded-md" aria-current="page">{s.inputs.currency}</Badge>
                ) : (
                  <Button key={id} asChild variant="outline" size="sm" className="sample-pill">
                    <Link prefetch={false} href={`/example?s=${encodeURIComponent(id)}`}>{s.inputs.currency}</Link>
                  </Button>
                );
              })}
            </nav>
          ) : (
            <span className="meta">Example wallet</span>
          )}
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href={sampleCheckPath} className="meta own-wallet-link">Check my own wallet</Link>
          </Button>
        </div>
      ) : isSample ? null : (
        <LastCheckBanner checkPath={checkPath} answer={answer} />
      )}

      <section className="bill-card hero-metric" aria-label="Coverage verdict">
        <dl className="bill-summary">
          <div className="bill-summary-row">
            <dt className="meta">Bill</dt>
            <dd className="base bill-summary-val">{formatMoney(answer.inputs.bill, currency)}</dd>
          </div>
          <div className="bill-summary-row">
            <dt className="meta">Due</dt>
            <dd className="base bill-summary-val">{formatDate(answer.inputs.dueDate)}</dd>
          </div>
          <div className="bill-summary-row">
            <dt className="meta">Paid from</dt>
            <dd className="base bill-summary-val">
              {!isSample && wallet ? (
                <span className="code">{shortHash(wallet, 6, 6)}</span>
              ) : (
                <span>Example: {formatSampleHoldings(answer)}</span>
              )}
            </dd>
          </div>
        </dl>

        <div className="bill-stamp">
          {beforeShort != null ? (
            <div className="before-line meta">
              <span>Before: {formatMoney(beforeShort, currency)} short</span>
              {signature ? (
                <a
                  className="code"
                  href={`https://solscan.io/tx/${signature}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Solscan: {shortHash(signature, 8, 8)}
                </a>
              ) : null}
            </div>
          ) : null}

          {isSample ? <p className="sample-label"><Badge variant="outline" className="base">Example wallet, not yours</Badge></p> : null}
          {!isShort ? <p className="sec">{formatCoveredHeading(answer, justProtected)}</p> : null}
          <Heading className="headline-sentence">
            <span className={isShort ? 'pri key-number' : 'pri spare-line'}>{formatMoney(isShort ? answer.shortBy : answer.spare, currency)}</span>
            <span className="scope-line base">
              {isShort ? 'short of' : 'to spare for'} your {formatMoney(answer.inputs.bill, currency)} bill if the past year&apos;s worst {answer.inputs.window} days came back before {formatDate(answer.inputs.dueDate)}.
            </span>
          </Heading>
          {!isShort && formatPartialCheck(answer) ? <Alert role="note" className="base unchecked-line"><AlertDescription>{formatPartialCheck(answer)}</AlertDescription></Alert>
            : formatUnchecked(answer) ? <p className="base unchecked-line">{formatUnchecked(answer)}</p> : null}
          <WorstStretchChart answer={answer} />
          <PricesFrom />
        </div>
      </section>

      {!isShort ? (
        <section className="action-block card" aria-label="Next check">
          <p className="base">Nothing to do now. Check again next week.</p>
        </section>
      ) : null}

      {isShort ? (
        isSample ? (
          <section className="action-block card" aria-label="Protect action">
            <div className="protect-line">
              <Button asChild size="lg"><Link prefetch={false} href={sampleCheckPath} className="btn-primary">Protect {formatMoney(answer.shortBy, currency)}</Link></Button>
              {formatSwapMove(answer) ? <p className="swap-move"><span className="meta">Moves about</span> <span className="sec">{formatSwapMove(answer)}</span></p> : null}
            </div>
            {formatSwapMove(answer) ? <p className="base">{formatProtectExplanation(answer)}{formatSwapSize(answer) ? ` ${formatSwapSize(answer)}` : ''}</p> : null}
            <p className="base">Example wallet: this checks your own wallet with the same bill first.</p>
          </section>
        ) : (
          <ProtectFlow answer={answer} checkedWallet={wallet} />
        )
      ) : null}

      {isShort && protect?.possible && protect.after ? (
        <ProtectReplay currency={currency} bill={answer.inputs.bill} days={answer.inputs.window}
          before={{ worstStretch: answer.funnel.worstStretch, verdict: answer.verdict, shortBy: answer.shortBy, spare: answer.spare, shortMap: answer.funnel.shortMap }}
          after={protect.after} />
      ) : null}
      </div>
      {(isShort && swapProof) || (isSample && study) ? (
        <div className="result-side">
          {isShort && swapProof ? <SwapProofCard proof={swapProof} /> : null}
          {isSample ? <StudyCard study={study} /> : null}
        </div>
      ) : null}
      <div className="result-more">

      {/* Everything past the outcome waits behind one tap: balances, the stretch strip, fees, swap limits and chain facts. */}
      <details className="card answer-details hood" aria-label="Check details">
        <summary className="hood-summary base">Under the hood <span className="hood-sub">· stretch &amp; chain details</span></summary>
        <p className="meta hood-asof"><LocalAsOf asOf={answer.asOf} sample={isSample} /></p>
        {/* Whether the worst-stretch chart above uses only real prices. */}
        {formatChartPrices(answer) ? <p className="meta chart-note">{formatChartPrices(answer)}</p> : null}
        <section className="funnel" aria-label="Value steps">
          <div className="funnel-step">
            <span className="meta">Wallet shows</span>
            <span className="sec">{formatMoney(answer.funnel.walletShows, currency)}</span>
          </div>
          <div className="funnel-step">
            <span className="meta">Could sell for now</span>
            <span className="sec">{formatMoney(answer.funnel.couldSellNow, currency)}</span>
            <span className="meta">what selling everything now would bring; lower when few people are buying that token</span>
          </div>
          <div className="funnel-step">
            <span className="meta">Worst {answer.inputs.window} days of the past year</span>
            <span className="sec">{formatMoney(answer.funnel.worstStretch, currency)}</span>
            <span className="meta">{worstWindowLabel ? `${worstWindowLabel}, ${worstPctLabel}` : worstPctLabel}</span>
          </div>
        </section>

        {isShort && protect ? (
          <div className="rate-block" aria-label="Swap details">
            {isSample && protect.possible && !formatSwapSize(answer) ? <p className="meta">{formatProtectExplanation(answer)}</p> : null}
            {formatSwapCosts(answer) ? <p className="meta">{formatSwapCosts(answer)}</p> : null}
            {/* Live answers show a non-SOL token's reason and the partial-cover warning on the Protect card itself. */}
            {isSample || protect.fromSymbol === 'SOL' ? (formatProtectSource(protect) ? <p className="meta">{formatProtectSource(protect)}</p> : null) : null}
            {isSample && limitReasonText ? (
              <>
                <p className="meta">{limitReasonText}</p>
                <p className="meta">To sell other tokens, use the swap screen in your wallet app.</p>
              </>
            ) : null}
          </div>
        ) : null}

      {rateLine ? (
        <section className="rate-block" aria-label="Exchange rate">
          <p className="meta">{rateLine}</p>
        </section>
      ) : null}

      <section className="section" aria-label="Wallet holdings">
        <p className="meta section-title">Holdings</p>
        {holdingExplanations.map(line => <p key={line} className="base secondary section-title">{line}</p>)}
        <div className="table-wrap holdings-desktop">
          <table>
            <thead>
              <tr>
                <th>Token</th>
                <th className="num">Amount</th>
                <th className="num">Value</th>
                <th className="num">Could sell for now</th>
                <th className="num">Worst {answer.inputs.window}d</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {(answer.holdings || []).map(row => {
                const uncounted = !row.counted;
                const shortMint = formatHoldingDuplicateMint(row, duplicateSymbols);
                return (
                  <tr key={row.mint}>
                    <td>
                      <span>{row.symbol}</span>
                      {shortMint ? (
                        <span className="meta code token-sub">{shortMint}</span>
                      ) : null}
                      {row.name && row.name !== row.symbol ? (
                        <span className="meta token-sub">{row.name}</span>
                      ) : null}
                    </td>
                    <td className="num">{formatHoldingAmount(row.amount)}</td>
                    <td className="num">{formatMoney(row.valueLocal, currency)}</td>
                    <td className="num">{formatMoney(row.couldSellLocal, currency)}</td>
                    <td className="num">
                      {uncounted ? '\u2014' : formatRatioChangePct(row.worstRatio)}
                    </td>
                    <td className={isNotableUncounted(row) ? 'cell-wrap bad' : 'cell-wrap'}>
                      {uncounted
                        ? (row.reason || 'Not counted')
                        : (row.impactPct >= 1 ? `${row.impactPct.toFixed(1)}% ${row.saleSource === 'jupiter' ? 'sale' : 'pool'} impact` : '')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <ul className="holdings-mobile">
          {(answer.holdings || []).map(row => {
            const uncounted = !row.counted;
            const shortMint = formatHoldingDuplicateMint(row, duplicateSymbols);
            return (
              <li key={row.mint} className="holding-row">
                <div className="holding-line-1">
                  <span className="holding-token">
                    {formatHoldingQuantity(row.amount, row.symbol)}
                    {shortMint ? <span className="meta code token-sub">{shortMint}</span> : null}
                  </span>
                  <span className="money-nowrap">{formatMoney(row.valueLocal, currency)}</span>
                </div>
                <div className="holding-line-2 meta">
                  {uncounted ? (
                    <>
                      <span>could sell now {formatMoney(row.couldSellLocal, currency)}</span>
                      <span className={isNotableUncounted(row) ? 'bad holding-note' : 'holding-note'}>{row.reason || 'Not counted'}</span>
                    </>
                  ) : (
                    <span>
                      could sell now {formatMoney(row.couldSellLocal, currency)} {'\u00b7'} worst {answer.inputs.window} days {formatRatioChangePct(row.worstRatio)}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {answer.notChecked?.count > 0 ? (
          <p className="meta not-checked">
            {answer.notChecked.count} small {answer.notChecked.count === 1 ? 'token' : 'tokens'} ({formatMoney(answer.notChecked.valueLocal, currency)} total) not checked.
          </p>
        ) : null}
        <PricesFrom />
      </section>

      {stretchCountLine ? (
        <section className="rate-block" aria-label="Past year stretches">
          <p className="scope-line meta">{stretchCountLine}</p>
          {strip ? (
            <div className="stretch-strip-wrap">
              <svg className="stretch-strip" role="img" aria-label={stretchCountLine} viewBox={`0 0 ${strip.cells.length} 2`}
                preserveAspectRatio="none" shapeRendering="crispEdges">
                {stripRuns(strip).map(run => (
                  <rect key={run.x} x={run.x} y={run.filled ? 1 : 0} width={run.width} height={run.filled ? 1 : 2}
                    className={run.short ? 'short-stretch' : undefined} />
                ))}
              </svg>
              <div className="stretch-strip-axis meta"><span>{strip.startLabel}</span><span>{strip.endLabel}</span></div>
              <p className="meta stretch-strip-caption">{strip.caption}</p>
              {formatChartPrices(answer) !== formatHistoryFill(answer) && formatHistoryFill(answer) ? <p className="meta stretch-strip-caption">{formatHistoryFill(answer)}</p> : null}
              {formatObserved(answer) ? <p className="meta stretch-strip-caption">{formatObserved(answer)}</p> : null}
            </div>
          ) : null}
        </section>
      ) : null}

      <ScaleStrip answer={answer} />

      {!isShort && answer.savings?.rows?.length > 0 ? (
        <details className="section" aria-label="Historical savings comparison">
          <summary className="base section-title">Compare with gold and cash</summary>
          <p className="base secondary section-title">
            Money beyond the bill, for comparison only, not a suggestion. PAXG is a token backed by gold. History, not a forecast.
          </p>
          {savingsExplanations.map(line => <p key={line} className="base secondary section-title">{line}</p>)}
          <div className="table-wrap">
            <table className="savings-table">
              <thead>
                <tr>
                  <th>Asset</th>
                  <th className="num">1 year</th>
                  <th className="num">3 years</th>
                  <th className="num">Worst 30 days of the past year</th>
                </tr>
              </thead>
              <tbody>
                {answer.savings.rows.map(row => (
                  <tr key={row.asset}>
                    <td>{row.asset}</td>
                    <td className="num">{formatSignedPct(row.change1y)}</td>
                    <td className="num">{formatSignedPct(row.change3y)}</td>
                    <td className="num">{formatSignedPct(row.worst30d)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}

        <section className="rate-block" aria-label="Limits and notes">
          <p className="meta">{formatOfframp(answer)}</p>
          {wallet && answerExtrasOn() ? (
            <form action="/check" method="get" className="fee-form">
              <input type="hidden" name="c" value={currency} />
              <input type="hidden" name="b" value={String(answer.inputs.bill)} />
              <input type="hidden" name="d" value={answer.inputs.dueDate} />
              <input type="hidden" name="w" value={wallet} />
              <Label className="meta" htmlFor="exchange-fee">Your exchange&apos;s fee to turn crypto into {currency}, in %</Label>
              <Input id="exchange-fee" name="x" type="number" min="0" max="10" step="0.01" inputMode="decimal"
                defaultValue={answer.inputs.exchangeFeePct || ''} placeholder="0" className="max-w-32" />
              <Button type="submit" variant="outline" className="btn-secondary">Check again with this fee</Button>
            </form>
          ) : null}
          <p className="meta">Not counted here: a drop worse than last year&apos;s, or {currency === 'EUR' ? 'EURC' : 'USDC'} being frozen by its issuer.</p>
          {extraNotes.map((note, idx) => (
            <p key={idx} className="meta">{note}</p>
          ))}
        </section>

        {isShort && swapProof ? <ChainFacts proof={swapProof} /> : null}
      </details>

      <nav className="links-row" aria-label="Check-in tools">{checkInTools}</nav>

      <nav className="links-row" aria-label="Answer tools">
        <Link prefetch={false} href="/method">Method</Link>
        <a href={cardPath} target="_blank" rel="noopener noreferrer">Share card</a>
        {/* One click saves the same image: the card is built from the bill and the answer only, never the wallet. */}
        <a href={cardPath} download={`covered-${currency.toLowerCase()}-${answer.inputs.dueDate}.png`}>Download card</a>
      </nav>

      </div>
      </div>
    </main>
    {/* The home page's closing sections, between the example and the footer. */}
    {children}
    <Footer />
    </>
  );
}
