import AsciiSculptures from './AsciiSculptures.jsx';

// CoinGecko attribution as plain text (the attribution guide allows text): one line inside each card that shows its
// data, and one in the dark footer of every page, under its three ASCII shapes.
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
      <AsciiSculptures />
      <div className="foot-bar mono">
        <div className="foot-text">
          <p className="meta">History, not a forecast. Not financial advice.</p>
          <p className="meta ft-attr-line">
            <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">Data provided by CoinGecko</a>
            <span aria-hidden="true"> · </span>
            <a href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer">On-chain data provided by GeckoTerminal</a>
          </p>
        </div>
        <nav className="foot-actions" aria-label="Footer">
          <a href="/">[ HOME ]</a>
          <a href="/check">[ CHECK ]</a>
          <a href="/method">[ METHOD ]</a>
          <a href="https://cryptobebra.xyz" target="_blank" rel="noopener noreferrer">[ CRYPTOBEBRA.XYZ ↗ ]</a>
        </nav>
      </div>
    </footer>
  );
}
