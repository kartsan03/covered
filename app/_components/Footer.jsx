import CoveredMark from './CoveredMark.jsx';

// CoinGecko attribution as plain text (the attribution guide allows text): one line inside each card that shows its
// data, and the official wording in the footer of every page.
export function PricesFrom() {
  return (
    <p className="prices-from meta">
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">Data provided by CoinGecko</a>
      <span aria-hidden="true"> · </span>
      <a href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer">GeckoTerminal</a>
    </p>
  );
}

// The two data sources as their own grey lockups (public/brand, unchanged), for the cards built on their data.
export function DataMarks() {
  return (
    <p className="marks">
      <span className="marks-k">Data provided by</span>
      <a className="wordmark" href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">
        <img src="/brand/coingecko-lockup-grey.svg" alt="CoinGecko" width="82" height="18" />
      </a>
      <a className="wordmark" href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer">
        <img src="/brand/geckoterminal-lockup-grey.svg" alt="GeckoTerminal" width="95" height="18" />
      </a>
    </p>
  );
}

export default function Footer() {
  return (
    <footer className="ft">
      <div className="ft-in">
        <div className="ft-brand">
          <a className="brand-mark" href="/" aria-label="Covered, home"><CoveredMark /><span>Covered</span></a>
          <p className="ft-tag">Know if your crypto pays the bill. <span>Before it is due.</span></p>
          <DataMarks />
          <p className="ft-from">A <a href="https://cryptobebra.xyz" target="_blank" rel="noopener noreferrer">CryptoBebra studio</a> project</p>
        </div>
        <nav className="ft-cols" aria-label="Footer">
          <div className="ft-col">
            <p className="ft-h">Covered</p>
            <a href="/check">Check a wallet</a>
            <a href="/example">Worked example</a>
            <a href="/#how">How it works</a>
            <a href="/#swap-proof">Swap proof</a>
            <a href="/#faq">FAQ</a>
          </div>
          <div className="ft-col">
            <p className="ft-h">Method</p>
            <a href="/method">How a check works</a>
            <a href="/method#real-wallets">Real-wallet study</a>
          </div>
          <div className="ft-col ft-attr-line">
            <p className="ft-h">Data</p>
            <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">Data provided by CoinGecko</a>
            <a href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer">On-chain data provided by GeckoTerminal</a>
            <a href="https://jup.ag" target="_blank" rel="noopener noreferrer">Quotes and swaps by Jupiter</a>
          </div>
          <div className="ft-col">
            <p className="ft-h">Project</p>
            <a href="https://github.com/kartsan03/covered" target="_blank" rel="noopener noreferrer">Source on GitHub ↗</a>
            <a href="https://youtu.be/W-MghRLo5rI" target="_blank" rel="noopener noreferrer">Watch the 49 s demo ↗</a>
            <a href="https://cryptobebra.xyz" target="_blank" rel="noopener noreferrer">cryptobebra.xyz ↗</a>
          </div>
        </nav>
      </div>
      <div className="ft-base">
        <p className="meta">History, not a forecast. Not financial advice.</p>
        <nav className="ft-legal" aria-label="Legal">
          <a href="https://cryptobebra.xyz/privacy" target="_blank" rel="noopener noreferrer">Privacy</a>
          <a href="https://cryptobebra.xyz/terms" target="_blank" rel="noopener noreferrer">Terms</a>
        </nav>
      </div>
    </footer>
  );
}
