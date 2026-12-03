import Link from 'next/link';
import Footer from '../_components/Footer.jsx';
import BackToCheckLink from '../_components/BackToCheckLink.jsx';

export const metadata = {
  title: 'Method — Covered',
};

export default function MethodPage() {
  return (
    <main className="shell">
      <header className="hd meta">
        <Link href="/" className="hd-brand">Covered</Link>
        <div className="hd-right">
          <BackToCheckLink />
          <Link href="/check">Check my wallet</Link>
          <Link href="/">Samples</Link>
        </div>
      </header>

      <section className="hero-metric">
        <h1 className="sec">How Covered works</h1>
        <p className="scope-line base">
          Plain rules behind the check, where the prices come from, and what this tool does not cover.
        </p>
      </section>

      <section className="section">
        <h2 className="sec section-title">Limits</h2>
        <ul className="limit-list">
          <li>History, not a forecast. A future drop can be steeper or faster than anything in the past year.</li>
          <li>Not financial advice. You choose whether to act and sign every swap in your own wallet.</li>
          <li>Turning crypto into money to pay the bill costs extra. Fees charged by banks, exchanges or people buying your crypto are not included.</li>
          <li>USDC, EURC, and PAXG are issued by companies that can freeze tokens in a wallet.</li>
          <li>Tokens with under 30 days of price history, or no reliable market price, count as zero in the worst-stretch check.</li>
          <li>The samples on the home page are made-up holdings priced with live data, not anyone&apos;s real wallet.</li>
          <li>The swap button only sells SOL. If the rest of the gap is in other tokens, you would need to sell some of those yourself.</li>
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
              What selling everything now would bring. We lower a token&apos;s value when there are few buyers and selling it all would push the price down. Tokens frozen in your wallet, or made so they cannot be transferred, count as zero: they cannot be sold.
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
              We compare every stretch of the length used in your check in the past 365 days with your bill. All your holdings follow the same dates. The stretches start one day apart, so neighbouring ones share most of their days. The count shows how many stretches would leave you short. History, not a forecast.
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
              If you are short, we calculate how much SOL to sell for a set amount of USDC (a digital US dollar), or EURC (a digital euro) for a euro bill. Jupiter, a Solana swap service, finds the swap price. We keep 0.02 SOL for network fees and check the new balances against the same past dates. If there is not enough SOL to close the gap, we show what is still missing. Nothing moves unless you approve the swap in your wallet.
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

      <section className="section">
        <h2 className="sec section-title">Data sources</h2>
        <div className="method-list">
          <div className="method-row">
            <p className="method-term">CoinGecko</p>
            <p className="method-def">
              Wallet balances, token prices, daily prices over the past year, local exchange prices, and overall currency rates.{' '}
              <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">
                Data provided by CoinGecko
              </a>.
            </p>
          </div>
          <div className="method-row">
            <p className="method-term">GeckoTerminal</p>
            <p className="method-def">
              The size of Solana trading markets and past prices for tokens not listed on CoinGecko.{' '}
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
