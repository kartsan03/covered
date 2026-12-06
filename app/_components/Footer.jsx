// Brand-kit lockups: the grey ones (black wordmark) on the light theme, the dark-bg ones on the dark theme.
export function PricesFrom() {
  return (
    <div className="prices-from meta" aria-label="Price sources">
      <span>Prices from</span>
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">
        <img src="/brand/coingecko-lockup-grey.svg" alt="CoinGecko" className="logo-on-light" width={82} height={18} />
        <img src="/brand/coingecko-lockup-dark-bg.svg" alt="CoinGecko" className="logo-on-dark" width={82} height={18} />
      </a>
      <a href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer">
        <img src="/brand/geckoterminal-lockup-grey.svg" alt="GeckoTerminal" className="logo-on-light" width={95} height={18} />
        <img src="/brand/geckoterminal-lockup-dark-bg.svg" alt="GeckoTerminal" className="logo-on-dark" width={95} height={18} />
      </a>
    </div>
  );
}

export default function Footer({ artCredit = false }) {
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
            src="/brand/coingecko-lockup-grey.svg"
            alt="CoinGecko"
            className="ft-logo logo-on-light"
            width={82}
            height={18}
          />
          <img
            src="/brand/coingecko-lockup-dark-bg.svg"
            alt="CoinGecko"
            className="ft-logo logo-on-dark"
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
            src="/brand/geckoterminal-lockup-grey.svg"
            alt="GeckoTerminal"
            className="ft-logo logo-on-light"
            width={95}
            height={18}
          />
          <img
            src="/brand/geckoterminal-lockup-dark-bg.svg"
            alt="GeckoTerminal"
            className="ft-logo logo-on-dark"
            width={95}
            height={18}
          />
        </a>
      </div>
      {artCredit ? (
        <p className="meta ft-credit">
          Print: <a href="https://www.metmuseum.org/art/collection/search/45434" target="_blank" rel="noopener noreferrer">Hokusai, Under the Wave off Kanagawa, ca. 1830–32 (The Met, public domain)</a>
        </p>
      ) : null}
    </footer>
  );
}
