# Claims and how to check them

Every number in the README, where it comes from, and the command that shows it.

| Claim (README) | Source | Check |
|---|---|---|
| First sample: ARS 29,426 short, worst 21 days leave ARS 420,574 of ARS 647,903, 16 Jan to 6 Feb 2026 | `data/samples.json`, first entry (`shortBy`, `funnel`) | `node -e "const [a]=require('./data/samples.json');console.log(a.shortBy,a.funnel)"` |
| On its own worst 21 days, in pesos: SOL −44.9%, JUP −31.9%, USDC −5.7% (not the shared stretch) | `holdings[].worstRatio` of the same entry | same file; each is that token's own worst 21-day change |
| ARS 1,740 per dollar on Bitso and Binance, 7.62% above the reference | `rate` of the same entry | `node -e "const [a]=require('./data/samples.json');console.log(a.rate)"` |
| Swap about 0.69 SOL for 49.52 USDC leaves ARS 459,003 | `protect` of the same entry | same file, `protect.after` |
| The README quotes these numbers exactly | `test/readme-claims.test.mjs` | `npm test` |
| The replay matches a hand computation | `test/engine-core.test.mjs`, "joint replay: hand-computed 3 assets with a gap day" | `npm test` |
| No key in client code | `test/ui-ical-card-security.test.mjs` (client file scan) and the key sentinel tests in `test/engine-core.test.mjs` | `npm test` |
| All tests run without network | every fetch is injected in tests | `npm test` with the network off |

To recompute the samples from live data (needs a key): `node --env-file=.env.local scripts/build-derived.mjs`. The
numbers change with the market; `npm test` then fails until the README quotes the new ones.

## What is measured and what is assumed

- **Measured:** prices, pool reserves, wallet balances, exchange tickers and daily histories, all from the CoinGecko
  API at the time shown on each answer.
- **Assumed:** that selling into a pool follows the constant-product rule on half the pool's total reserve; that the
  dollar's path in your currency is CoinGecko's USDC price in that currency; that the past year's worst stretch is a
  fair stress test. None of these is a forecast.
- **Not modelled:** exchange fees when you cash out to pay the bill, taxes, and tokens other than SOL as a swap source.
