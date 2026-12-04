// Pure presentational answer layout following rails-ui.
// Used on the server by AnswerView (SSR for / and /check) and on the client after a completed swap.
import Link from 'next/link';
import { buildCardPath } from '../../lib/ui/card-query.mjs';
import { buildCheckPath } from '../../lib/ui/check-input.mjs';
import { shortHash } from '../../lib/ui/base58.mjs';
import {
  duplicateHoldingSymbols,
  formatDate,
  formatDateRange,
  formatHoldingAmount,
  formatHoldingDuplicateMint,
  isNotableUncounted,
  formatHoldingQuantity,
  formatHistoryFill,
  formatMoney,
  formatProtectExplanation,
  formatProtectLimitReason,
  formatProtectSource,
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
import Footer from './Footer.jsx';
import LastCheckBanner from './LastCheckBanner.jsx';
import LocalAsOf from './LocalAsOf.jsx';
import ProtectFlow from './ProtectFlow.jsx';
import ReminderLink from './ReminderLink.jsx';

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

export default function AnswerDisplay({
  answer,
  mode = 'sample',
  samples = [],
  checkedWallet = null,
  beforeShort = null,
  signature = null,
  justProtected = false,
}) {
  const isSample = mode === 'sample';
  const currency = answer.inputs.currency;
  const wallet = isSample ? null : (answer.inputs.wallet || checkedWallet || null);
  const checkPath = buildCheckPath({
    currency,
    bill: answer.inputs.bill,
    dueDate: answer.inputs.dueDate,
    wallet,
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
    <main className="shell">
      <header className="hd meta">
        <Link href="/" className="hd-brand">Covered</Link>
        <div className="hd-right">
          <LocalAsOf asOf={answer.asOf} sample={isSample} />
          <span>{currency}</span>
          {!isSample && wallet ? (
            <Link href={`${checkPath}&edit=1`}>Edit inputs</Link>
          ) : null}
        </div>
      </header>

      {isSample ? (
        <div className="bar">
          {samples.length > 1 ? (
            <nav className="sample-switch meta" aria-label="Sample wallets">
              <span>Examples:</span>
              {samples.map((s, idx) => {
                const id = s.inputs.sampleId;
                const active = id === answer.inputs.sampleId;
                return (
                  <span key={id}>
                    {idx > 0 ? ' \u00b7 ' : null}
                    {active ? (
                      <span className="sample-active">{s.inputs.currency}</span>
                    ) : (
                      <Link href={`/?s=${encodeURIComponent(id)}`}>{s.inputs.currency}</Link>
                    )}
                  </span>
                );
              })}
            </nav>
          ) : (
            <span className="meta">Example wallet</span>
          )}
          <Link href="/" className="meta">Check my own wallet</Link>
        </div>
      ) : (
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

          <div className="verdict-row">
            {isShort ? (
              <div className="bad pri-badge">
                {isSample ? <p className="base sample-label">Example wallet, not yours</p> : null}
                <h1 className="pri">
                  <span className="money-nowrap">{formatMoney(answer.shortBy, currency)}</span> short
                </h1>
              </div>
            ) : (
              <>
                {isSample ? <p className="base sample-label">Example wallet, not yours</p> : null}
                <h1 className="sec">{justProtected ? 'Now covered' : 'Bill covered'}</h1>
                <p className="pri spare-line">
                  <span className="money-nowrap">{formatMoney(answer.spare, currency)}</span> <span className="sec">to spare</span>
                </p>
              </>
            )}
          </div>

          <p className="scope-line base">Before the fees to turn crypto into {currency}.</p>

          <p className="scope-line base">
            if the worst {answer.inputs.window} days of the past year came back before {formatDate(answer.inputs.dueDate)} {'\u00b7'} bill {formatMoney(answer.inputs.bill, currency)}
          </p>

          {stretchCountLine ? <p className="scope-line meta">{stretchCountLine}</p> : null}

          {strip ? (
            <div className="stretch-strip-wrap">
              <svg className="stretch-strip" role="img" aria-label={stretchCountLine} viewBox={`0 0 ${strip.cells.length} 2`}
                preserveAspectRatio="none" shapeRendering="crispEdges">
                {stripRuns(strip).map(run => (
                  <rect key={run.x} x={run.x} y={run.filled ? 1 : 0} width={run.width} height={run.filled ? 1 : 2}
                    className={run.short ? 'bad' : undefined} />
                ))}
              </svg>
              <div className="stretch-strip-axis meta"><span>{strip.startLabel}</span><span>{strip.endLabel}</span></div>
              <p className="meta stretch-strip-caption">{strip.caption}</p>
              {formatHistoryFill(answer) ? <p className="meta stretch-strip-caption">{formatHistoryFill(answer)}</p> : null}
            </div>
          ) : null}
        </div>
      </section>

      {!isShort ? (
        <section className="action-block" aria-label="Next check">
          <p className="base">Nothing to do now. Check again next week.</p>
          <p className="base secondary">Not counted here: cash-out fees, a drop worse than last year&apos;s, or {currency === 'EUR' ? 'EURC' : 'USDC'} being frozen by its issuer.</p>
          <nav className="inline-actions" aria-label="Check-in tools">{checkInTools}</nav>
        </section>
      ) : null}

      <ScaleStrip answer={answer} />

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
          <span className="meta">
            {worstWindowLabel ? `${worstWindowLabel}, ${worstPctLabel}` : worstPctLabel}
          </span>
        </div>
      </section>

      {isShort && protect ? (
        isSample ? (
          <section className="action-block" aria-label="Protect action">
            {protect.possible ? (
              <>
                <Link href={sampleCheckPath} className="btn-primary">
                  Check my own wallet
                </Link>
                <p className="meta sample-swap-copy">{formatProtectExplanation(answer)}</p>
                {formatProtectSource(protect) ? <p className="meta">{formatProtectSource(protect)}</p> : null}
              </>
            ) : null}
            {limitReasonText ? (
              <>
                <p className="meta">{limitReasonText}</p>
                <p className="meta">To sell other tokens, use the swap screen in your wallet app.</p>
              </>
            ) : null}
          </section>
        ) : (
          <ProtectFlow answer={answer} checkedWallet={wallet} />
        )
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
      </section>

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

      {extraNotes.length > 0 ? (
        <section className="rate-block">
          {extraNotes.map((note, idx) => (
            <p key={idx} className="meta">{note}</p>
          ))}
        </section>
      ) : null}

      <nav className="links-row" aria-label="Answer tools">
        <Link href="/method">Method</Link>
        {isShort ? checkInTools : null}
        <a href={cardPath} target="_blank" rel="noopener noreferrer">Share card</a>
      </nav>

      <Footer />
    </main>
  );
}
