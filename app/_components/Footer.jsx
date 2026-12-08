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

export default function Footer() {
  return (
    <footer className="ft">
      <div className="ft-in">
        <div className="ft-brand">
          <a className="brand-mark" href="/" aria-label="Covered, home"><CoveredMark /><span>Covered</span></a>
          <p className="ft-tag">Know if your crypto pays the bill, before it is due</p>
          <a className="pill-btn" href="/check">Check my wallet</a>
          <p className="ft-from">
            With <svg className="ft-heart" viewBox="0 0 24 24" aria-label="love" role="img"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.2 5.4 3.2 1.8-2 3.3-3.2 5.4-3.2 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z" /></svg> from the <a href="https://cryptobebra.xyz" target="_blank" rel="noopener noreferrer">CryptoBebra studio</a>
          </p>
        </div>
        <nav className="ft-cols" aria-label="Footer">
          <div className="ft-col">
            <p className="ft-h">Covered</p>
            <a href="/">Home</a>
            <a href="/check">Check a wallet</a>
            <a href="/method">Method</a>
            <a href="/method#real-wallets">Real-wallet study</a>
            <a href="/#faq">FAQ</a>
          </div>
          <div className="ft-col ft-attr-line">
            <p className="ft-h">Data</p>
            <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">Data provided by CoinGecko</a>
            <a href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer">On-chain data provided by GeckoTerminal</a>
            <a href="https://jup.ag" target="_blank" rel="noopener noreferrer">Quotes and swaps by Jupiter</a>
          </div>
          <div className="ft-col">
            <p className="ft-h">Studio</p>
            <a href="https://cryptobebra.xyz" target="_blank" rel="noopener noreferrer">cryptobebra.xyz ↗</a>
          </div>
        </nav>
      </div>
      <div className="ft-base">
        <p className="meta">History, not a forecast. Not financial advice.</p>
      </div>
    </footer>
  );
}
