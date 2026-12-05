import Link from 'next/link';
import { getCohort, getHeadline } from '../../lib/server/check.mjs';
import { formatFullDate } from '../../lib/ui/format.mjs';
import Footer, { PricesFrom } from '../_components/Footer.jsx';
import BackToCheckLink from '../_components/BackToCheckLink.jsx';

export const metadata = {
  title: 'Method — Covered',
};

const intFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export default function MethodPage() {
  const cohort = getCohort();
  const headline = getHeadline();
  const hm = headline?._meta || null;
  const atTimes = times => headline?.sensitivity.find(s => s.holdingsToBill === times);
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

  return (
    <main className="shell">
      <header className="hd meta">
        <Link href="/" className="hd-brand">Covered</Link>
        <div className="hd-right">
          <BackToCheckLink />
          <Link href="/check">Check my wallet</Link>
          <Link href="/?s=ars">Examples</Link>
        </div>
      </header>

      <section className="hero-metric">
        <h1 className="sec">How Covered works</h1>
        <p className="scope-line base">
          Plain rules behind the check, where the prices come from, and what this tool does not cover.
        </p>
        <PricesFrom />
      </section>

      <section className="section">
        <h2 className="sec section-title">Limits</h2>
        <ul className="limit-list">
          <li>History, not a forecast. A future drop can be steeper or faster than anything in the past year.</li>
          <li>Not financial advice. You choose whether to act and sign every swap in your own wallet.</li>
          <li>Turning crypto into money to pay the bill costs extra. Fees charged by banks, exchanges or people buying your crypto are not included.</li>
          <li>USDC, EURC, and PAXG are issued by companies that can freeze tokens in a wallet.</li>
          <li>Tokens with under 30 days of price history, or no reliable market price, count as zero in the worst-stretch check.</li>
          <li>The example wallets are made-up holdings priced with live data, not anyone&apos;s real wallet.</li>
          <li>The swap sells the counted, unlocked token that caused the largest loss in the worst stretch, excluding the target coin. Selling a token other than SOL needs at least 0.02 SOL for fees and a new token account.</li>
        </ul>
      </section>

      <section className="section">
        <h2 className="sec section-title">How each number is made</h2>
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
              What selling everything now would bring. We ask Jupiter what selling each token&apos;s full movable amount into USDC would bring. If Jupiter does not answer, we use CoinGecko&apos;s pool-reserve estimate: V × (R/2) / (R/2 + V), where V is the token value and R is the pool reserve. A token with no Jupiter route counts as zero. USDC keeps its priced value. Tokens frozen in your wallet, or made so they cannot be transferred, count as zero: they cannot be sold.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">Worst stretch</p>
            <p className="method-def">
              We use the days until your bill is due, with a minimum of 7 and a maximum of 30. We check every stretch of that length in the past year, in your bill&apos;s currency, and show the one that would leave the least money. All your tokens follow the same past dates, because they can fall together.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">How often</p>
            <p className="method-def">
              We compare every stretch of the length used in your check in the past 365 days with your bill. All your holdings follow the same dates. The stretches start one day apart, so neighbouring ones share most of their days. Overlapping short stretches are grouped into one drop, including starts a few days apart. History, not a forecast.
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
      </section>

      {meta && filters ? (
        <section className="section" id="real-wallets">
          <h2 className="sec section-title">Real wallets</h2>
          <div className="method-list">
            {hm ? (
              <div className="method-row">
                <p className="method-term">Headline numbers</p>
                <p className="method-def">
                  On {formatFullDate(hm.date)}, the {intFmt.format(hm.walletsReread)} wallets kept on {formatFullDate(hm.selectedOn)} were read again; {intFmt.format(hm.walletsKept)} still qualified ({intFmt.format(hm.dropped.underMinimum)} now held under $100 and {intFmt.format(hm.dropped.shortHistory)} had too little price history). Sale values use Jupiter quotes at full size for each holding worth $1 or more and CoinGecko&apos;s pool-reserve estimate for the rest. Tokens CoinGecko gives no value, such as look-alike tokens airdropped to many wallets, count as zero. A wallet counts as short if a {hm.windowDays}-day stretch starting in January 2026 would have left it below a bill it held that many times over, in US dollars: {atTimes(2).januaryShort} of {hm.walletsKept} at 2 times, {atTimes(1.5).januaryShort} of {hm.walletsKept} at 1.5 times, {atTimes(1.25)?.januaryShort ?? 0} of {hm.walletsKept} at 1.25 times. SOL&apos;s own fall was {headline.solShareOfShortfallPct}% of the shortfall of the wallets short at 1.5 times.
                </p>
              </div>
            ) : null}
            <div className="method-row">
              <p className="method-term">Where the wallets came from</p>
              <p className="method-def">
                On {measuredDate}, we read {tradesRead ? `${tradesRead} ` : ''}recent trades on the {poolsUsed || 20} busiest Solana pools on CoinGecko. Trades CoinGecko flags as anomalous were left out. Addresses that traded {repeatCutoff} or more times in those lists{highFreqDropped ? ` (${highFreqDropped} addresses)` : ''} were left out as likely automated.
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
              </p>
            </div>
            <div className="method-row">
              <p className="method-term">Bill rule and sale value</p>
              <p className="method-def">
                Each kept wallet was checked against a {meta.windowDays}-day bill it held {meta.holdingsToBill} times over
                {sensitivityRatios.length >= 2
                  ? ` (and compared with holding ${sensitivityRatios.map(r => `${r} times`).join(' and ')} over)`
                  : ''}. Sale values in this measurement use CoinGecko&apos;s pool-reserve estimate, without Jupiter quotes.
              </p>
            </div>
            <div className="method-row">
              <p className="method-term">Privacy and limits</p>
              <p className="method-def">
                Only group totals are published; wallet addresses are not published. Wallets that traded today on busy pools are not all Solana users. History, not a forecast.
              </p>
            </div>
          </div>
        </section>
      ) : null}

      <section className="section">
        <h2 className="sec section-title">Data sources</h2>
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
      </section>

      <Footer />
    </main>
  );
}
