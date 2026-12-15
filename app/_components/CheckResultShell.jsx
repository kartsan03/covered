'use client';
// The checker's answer in one column: the bill in a line, the verdict, the past year's windows against the bill, then
// the one swap that closes the gap with its preview (and, for a checked wallet, the button that signs it in the
// wallet). Holdings, the swap's details and the replay's sources wait in three closed disclosures; the share card and
// the calendar reminder close it.
import { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { buildCardPath } from '../../lib/ui/card-query.mjs';
import { buildCheckPath } from '../../lib/ui/check-input.mjs';
import { shortHash } from '../../lib/ui/base58.mjs';
import { blinkUrl } from '../../lib/ui/blink.mjs';
import { afterSwapAnswer, countStressEpisodes, formatDate, formatHistoryFill, formatHoldingQuantity, formatLowestWindow, formatLowestWithDrops, formatMoney, formatObserved, formatPartialCheck, formatProtectLimitReason, formatRateLine, formatTokenAmount, formatUnchecked } from '../../lib/ui/format.mjs';
import { SwapResultContext } from './SwapResultContext.jsx';
import BlinkPreview from './BlinkPreview.jsx';
import CopyLinkButton from './CopyLinkButton.jsx';
import LastCheckBanner from './LastCheckBanner.jsx';
import ProtectFlow from './ProtectFlow.jsx';
import ReminderLink from './ReminderLink.jsx';
import ReplayDrawdown from './ReplayDrawdown.jsx';
import Verdict from './Verdict.jsx';
import { PricesFrom } from './Footer.jsx';

function HoldingsTable({ holdings, currency }) {
  return (
    <table className="check-holdings-table">
      <thead><tr><th scope="col">Token</th><th scope="col">Balance</th><th scope="col">Sale value</th></tr></thead>
      <tbody>
        {holdings.map((token, i) => (
          <tr key={token.mint || `${token.symbol}-${i}`}>
            <th scope="row">{token.symbol}{token.reason && <small>{token.reason}</small>}</th>
            <td>{formatHoldingQuantity(token.amount)}</td>
            <td>{formatMoney(token.couldSellLocal, currency)}</td>
          </tr>
        ))}
        {!holdings.length ? <tr><td colSpan={3}>No token balances</td></tr> : null}
      </tbody>
    </table>
  );
}

export default function CheckResultShell({ answer: original, preset, wave, checkedWallet }) {
  const [postSwap, setPostSwap] = useState(null);
  // Server-rendered results can be read before the replay button can respond.
  const [ready, setReady] = useState(false);
  const [preview, setPreview] = useState(false);
  // dial.to opens the Blink for browser visitors on a public origin; a local server has no Blink link.
  const [blink, setBlink] = useState(null);
  useEffect(() => {
    setBlink(blinkUrl(typeof window !== 'undefined' ? window.location : null));
    setReady(true);
  }, []);
  const answer = postSwap?.answer || original;
  const { inputs, funnel, protect } = answer;
  const { currency, bill, window: days, dueDate, exchangeFeePct } = inputs;
  const wallet = preset ? null : inputs.wallet || checkedWallet;
  const proposed = protect?.possible ? protect.after : null;
  // Any answer with a proposed swap can preview it, a follow-up swap after a partial one included.
  const showAfter = Boolean(preview && proposed);
  const side = showAfter ? proposed : answer;
  const short = side.verdict === 'short';
  const worst = showAfter ? side.worstStretch : funnel.worstStretch;
  const shortCount = showAfter ? side.shortStretches : funnel.shortStretches;
  const count = funnel.windowsChecked;
  const holdings = (showAfter && proposed.holdings) || answer.holdings || [];
  const moves = proposed && protect.fromSymbol && protect.target
    ? `${formatTokenAmount(protect.inputEstimate, protect.fromSymbol)} ${protect.fromSymbol} → ${formatTokenAmount(Number(protect.outAmount), protect.target)} ${protect.target}` : null;
  const executedToken = preset?.signature ? proposed?.holdings?.find(token => token.symbol === 'EURC') : null;
  const signature = postSwap?.signature || preset?.signature;
  const tx = signature ? `https://solscan.io/tx/${signature}` : null;
  const caution = (answer.verdict === 'covered' && formatPartialCheck(answer)) || formatUnchecked(answer);
  const checkPath = buildCheckPath({ currency, bill, dueDate, wallet, exchangeFeePct });
  const reminderPath = `/api/reminder.ics?${new URLSearchParams({ c: currency, b: String(bill), d: dueDate, ...(wallet ? { w: wallet } : {}),
    ...(exchangeFeePct > 0 ? { x: String(exchangeFeePct) } : {}) })}`;
  const cardPath = buildCardPath(answer, { beforeShort: postSwap?.beforeShort, wave });
  // An example's reminder opens that example again; its days count from today (the page passes the date).
  const presetReminder = preset?.reminderDue
    ? `/api/reminder.ics?${new URLSearchParams({ s: preset.id, c: currency, b: String(bill), d: preset.reminderDue })}` : null;
  // The card is the checked answer, never the previewed swap: say so while the preview is on screen.
  const shareLabel = showAfter ? 'Share original check' : 'Share card';
  const shareHelp = showAfter ? 'Share original check: the card shows this check before the previewed swap' : undefined;
  // The stand-in lines follow the curve on screen: while the swap is previewed, its own replay's.
  const priced = (showAfter && afterSwapAnswer(answer, wave?.afterFillMap)) || answer;
  const historyFill = formatHistoryFill(priced);
  const observed = formatObserved(priced);
  const canProtect = Boolean(wallet && answer.verdict === 'short' && protect?.possible);
  // A seeded example says it is one and names the bill date it was frozen on; a checked wallet names its due date and
  // the address.
  const context = [...(preset ? ['Historical replay'] : []), `${formatMoney(bill, currency)} bill`, `${days} days`,
    ...(wallet ? [`due ${formatDate(dueDate)}`, shortHash(wallet, 4, 4)] : preset ? [`Saved ${formatDate(answer.asOf)} · bill due ${formatDate(dueDate)}`] : [])].join(' · ');
  const activeMap = showAfter ? side.shortMap : answer.funnel?.shortMap;
  const episodes = shortCount > 0 && typeof activeMap === 'string' ? countStressEpisodes(activeMap, days) : 0;
  // A confirmed swap brings a new answer: its preview starts closed.
  function onProtected(next) {
    setPreview(false);
    setPostSwap(next);
  }

  return (
    <SwapResultContext.Provider value={{ onProtected }}>
      <section className="check-workbench card" aria-label={preset ? 'Worked example' : 'Check result'}>
        <header className="cr-head" id={preset ? 'replay' : undefined}>
          <p className="cr-context">{context}</p>
          <Verdict className="verdict check-number" short={short} amount={formatMoney(short ? side.shortBy : side.spare, currency)} />
          {executedToken ? (
            <>
              <p className="cr-sub">{shortCount
                ? `The wallet fell short in ${episodes > 0 ? `${episodes} separate ${episodes === 1 ? 'drop' : 'drops'} last year (` : ''}${shortCount} of ${count} overlapping ${days}-day periods${episodes > 0 ? ')' : ''}. The lowest balance was ${formatMoney(worst, currency)}.`
                : `The wallet covered the bill in all ${count} past ${days}-day periods. The lowest balance was ${formatMoney(worst, currency)}.`}</p>
              <p className="cr-sub">CoinGecko replay · No wallet needed</p>
            </>
          ) : preset ? (
            <>
              <p className="cr-sub">{formatLowestWithDrops(worst, currency, shortCount, count, activeMap, days)}</p>
              <p className="cr-sub">Example wallet · CoinGecko replay · Swap previewed from a saved quote, not made</p>
            </>
          ) : <p className="cr-sub">{formatLowestWindow(worst, currency, shortCount, count)}</p>}
        </header>

        <div className="cr-chart">
          {count > 0 || funnel.worstWindow ? <ReplayDrawdown quiet answer={answer} wave={wave} showAfter={showAfter} protectedOnChain={Boolean(postSwap && !short)} />
            : <p className="check-empty-chart">No past windows are available for these holdings.</p>}
          {caution ? <p className="check-result-note" role="note">{caution}</p> : null}
          {wallet ? <LastCheckBanner checkPath={checkPath} answer={answer} /> : null}
          {postSwap && tx ? <a className="check-text-link" href={tx} target="_blank" rel="noopener noreferrer">Confirmed on Solana <ArrowUpRight aria-hidden="true" /></a> : null}
        </div>

        <div className="cr-action" data-protect={canProtect ? 'yes' : undefined}>
          {proposed ? (
            <>
              <p className="cr-move">
                <b>{executedToken ? 'What changed?' : answer.verdict === 'short' ? 'Cover the gap' : 'Swap'}</b>
                <span>{executedToken ? `We swapped SOL for ${formatTokenAmount(executedToken.amount, executedToken.symbol)} EURC, a token tied to the euro.` : moves ? `Swap ${moves}` : 'One swap into a stablecoin'}</span>
              </p>
              <div className="cr-buttons">
                <button type="button" className="sr-toggle" disabled={!ready} aria-pressed={showAfter} onClick={() => setPreview(!showAfter)}>
                  {!ready ? 'Loading replay…' : showAfter ? 'View before swap' : executedToken ? 'View after swap' : 'Preview after swap'}
                </button>
                {preset?.signature && tx ? <a className="check-text-link" href={tx} target="_blank" rel="noopener noreferrer">Verify the swap on Solscan <ArrowUpRight aria-hidden="true" /></a> : null}
                {canProtect ? <ProtectFlow answer={answer} checkedWallet={wallet} compact startLabel="Protect in wallet" /> : null}
              </div>
            </>
          ) : <p className="cr-move"><span>{answer.verdict === 'short' ? 'No swap is available for this wallet.' : 'The bill is covered. Nothing to swap.'}</span></p>}
        </div>

        <details className="check-details">
          <summary>Holdings ({holdings.length} {holdings.length === 1 ? 'token' : 'tokens'}){showAfter && proposed.holdings ? ', after the swap' : ''}</summary>
          <div className="check-details-body">
            <HoldingsTable holdings={holdings} currency={currency} />
          </div>
        </details>
        <details className="check-details" open={preset ? true : undefined}>
          <summary>Swap &amp; Blink details</summary>
          <div className="check-details-body">
            {proposed ? <p>After the swap, the lowest {days}-day window is {formatMoney(proposed.worstStretch, currency)}.</p> : null}
            {formatProtectLimitReason(answer) ? <p>{formatProtectLimitReason(answer)}</p> : null}
            <p>Jupiter quotes an exact-output swap; Covered returns it unsigned and your wallet signs it. Nothing is deposited.</p>
            <BlinkPreview currency={currency} amount={String(bill)} />
            {blink ? <a className="check-text-link" href={blink} target="_blank" rel="noopener noreferrer">Open Blink on dial.to <ArrowUpRight aria-hidden="true" /></a>
              : <p>On the public site, the same swap also opens as a Blink.</p>}
          </div>
        </details>
        <details className="check-details">
          <summary>Replay &amp; price details</summary>
          <div className="check-details-body">
            <p>{formatRateLine(answer.rate)}</p>
            {showAfter && (historyFill || observed) ? <p className="check-details-lead">With the previewed swap:</p> : null}
            {historyFill ? <p>{historyFill}</p> : null}
            {observed ? <p>{observed}</p> : null}
            {(answer.notes || []).filter(note => note !== 'History, not a forecast. Not financial advice.').map(note => <p key={note}>{note}</p>)}
            <PricesFrom />
          </div>
        </details>

        <div className="check-result-tools">
          <a className="check-text-link" href={cardPath} target="_blank" rel="noopener noreferrer" aria-label={shareHelp} title={shareHelp}>{shareLabel} <ArrowUpRight aria-hidden="true" /></a>
          {wallet ? <><ReminderLink path={reminderPath} dueDate={dueDate} /><CopyLinkButton path={checkPath} /></>
            : presetReminder ? <ReminderLink path={presetReminder} dueDate={preset.reminderDue} /> : null}
          {preset?.next ? <a className="check-text-link" href={`/check?s=${preset.next.id}#replay`}>{preset.next.label} <ArrowRight aria-hidden="true" /></a> : null}
        </div>
      </section>
    </SwapResultContext.Provider>
  );
}
