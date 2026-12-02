import Link from 'next/link';
import Footer from '../_components/Footer.jsx';

export const metadata = {
  title: 'Method — Covered',
};

export default function MethodPage() {
  return (
    <main className="shell">
      <header className="hd meta">
        <Link href="/" className="hd-brand">Covered</Link>
        <div className="hd-right">
          <Link href="/check">Check my wallet</Link>
          <Link href="/">Samples</Link>
        </div>
      </header>

      <section className="hero-metric">
        <h1 className="sec">How Covered calculates each number</h1>
        <p className="scope-line meta">
          Plain rules behind the check, where the prices come from, and what this tool does not cover.
        </p>
      </section>

      <section className="section">
        <p className="meta section-title">What each number means</p>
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
              What you could realistically get by selling today. Each holding is capped by what its Solana trading pools can absorb without moving the price sharply. Thin pools cut this number; deep pools barely move it.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">Worst stretch (joint replay)</p>
            <p className="method-def">
              We take the number of days until your bill is due (clamped between 7 and 30 days) and replay every rolling stretch of that length over the past 365 days across your whole wallet together, priced in your bill&apos;s currency. Tokens often fall on the same days, so replaying the whole wallet jointly on real past dates is more honest than looking at one token at a time.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">Exchange rate</p>
            <p className="method-def">
              When fresh local-exchange USDT or USDC prices exist on CoinGecko for your currency, we take their median and drop any exchange flagged as an outlier. When no local exchange price is listed (such as NGN or EUR), we use CoinGecko&apos;s reference rate.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">Protect sizing</p>
            <p className="method-def">
              When the worst stretch leaves you short, we size an ExactOut swap on Jupiter from SOL into USDC (a coin that tracks the US dollar) or EURC for EUR (a coin that tracks the euro). We always keep 0.02 SOL in your wallet for network fees, and re-run the same joint replay on the post-swap wallet so the sized swap actually closes the gap when enough SOL is available.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">Money beyond the bill</p>
            <p className="method-def">
              Historical 1-year change, 3-year change, and worst 30-day drop for USDC, gold (PAXG), and cash in your currency. Shown for context only.
            </p>
          </div>
        </div>
      </section>

      <section className="section">
        <p className="meta section-title">Data sources</p>
        <div className="method-list">
          <div className="method-row">
            <p className="method-term">CoinGecko</p>
            <p className="method-def">
              Token prices, 365-day daily histories, local exchange tickers, and reference currency rates.{' '}
              <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">
                Data provided by CoinGecko
              </a>.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">GeckoTerminal</p>
            <p className="method-def">
              On-chain Solana pool depth and price histories for tokens not listed on CoinGecko.{' '}
              <a href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer">
                On-chain data provided by GeckoTerminal
              </a>.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">Jupiter and Solana RPC</p>
            <p className="method-def">
              Live ExactOut swap quotes and unsigned transactions come from Jupiter. Wallet balances come from the CoinGecko API; swap confirmation comes from Solana mainnet RPC.
            </p>
          </div>
        </div>
      </section>

      <section className="section">
        <p className="meta section-title">Limits to know before acting</p>
        <ul className="limit-list">
          <li>History, not a forecast. A future drop can be steeper or faster than anything in the past year.</li>
          <li>Not financial advice. You choose whether to act and sign every transaction in your own wallet.</li>
          <li>Cashing out to pay the bill (bank transfer fees, P2P spreads, exchange withdrawals) costs extra and is not counted in the bill amount.</li>
          <li>USDC, EURC, and PAXG are issued by companies that can freeze tokens in a wallet.</li>
          <li>Tokens with under 30 days of price history (or no reliable pool price) count as zero in the worst-stretch check.</li>
          <li>The samples on the home page are made-up holdings priced with live data, not anyone&apos;s real wallet.</li>
          <li>The protect button only swaps SOL. If your shortfall is held in other tokens, you would need to sell some of those yourself.</li>
        </ul>
      </section>

      <Footer />
    </main>
  );
}
