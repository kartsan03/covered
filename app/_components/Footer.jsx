// CoinGecko attribution as plain text (the attribution guide allows text): one line inside each card that shows its
// data, and one in the footer of every page. The print's credit lives in the footer only, never on or under the art.
export function PricesFrom() {
  return (
    <p className="prices-from meta">
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">Data provided by CoinGecko</a>
      <span aria-hidden="true"> · </span>
      <a href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer">GeckoTerminal</a>
    </p>
  );
}

export default function Footer({ artCredit = false }) {
  return (
    <footer className="ft">
      <p className="meta">History, not a forecast. Not financial advice.</p>
      <p className="meta ft-attr-line">
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">Data provided by CoinGecko</a>
        <span aria-hidden="true"> · </span>
        <a href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer">On-chain data provided by GeckoTerminal</a>
      </p>
      {artCredit ? (
        <p className="meta ft-credit">
          Print: <a href="https://www.metmuseum.org/art/collection/search/45434" target="_blank" rel="noopener noreferrer">Katsushika Hokusai, Under the Wave off Kanagawa, ca. 1830–32</a> · The Met, public domain
        </p>
      ) : null}
    </footer>
  );
}
