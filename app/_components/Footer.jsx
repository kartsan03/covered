export function PricesFrom() {
  return (
    <div className="prices-from meta" aria-label="Price sources">
      <span>Prices from</span>
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">
        <img src="/brand/coingecko-lockup-dark-bg.svg" alt="CoinGecko" width={82} height={18} />
      </a>
      <a href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer">
        <img src="/brand/geckoterminal-lockup-dark-bg.svg" alt="GeckoTerminal" width={95} height={18} />
      </a>
    </div>
  );
}

export default function Footer() {
  return (
    <footer className="ft">
      <p className="meta">History, not a forecast. Not financial advice.</p>
      <div className="ft-attributions">
        <a
          className="ft-attr meta"
          href="https://www.coingecko.com/en/api"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span>Data provided by CoinGecko</span>
          <img
            src="/brand/coingecko-lockup-dark-bg.svg"
            alt="CoinGecko"
            className="ft-logo"
            width={82}
            height={18}
          />
        </a>
        <a
          className="ft-attr meta"
          href="https://www.geckoterminal.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span>On-chain data provided by GeckoTerminal</span>
          <img
            src="/brand/geckoterminal-lockup-dark-bg.svg"
            alt="GeckoTerminal"
            className="ft-logo"
            width={95}
            height={18}
          />
        </a>
      </div>
    </footer>
  );
}
