# Claims and how to check them

Every number in the README, where it comes from, and the command that shows it.

| Claim (README) | Source | Check |
|---|---|---|
| First sample: ARS 41,623 short, worst 21 days leave ARS 408,377; shows ARS 792,346, could sell for ARS 733,754 (HUAHUA 10.9% below its price on Jupiter), 16 Jan to 6 Feb 2026 | `data/samples.json`, first entry (`shortBy`, `funnel`) | `node -e "const [a]=require('./data/samples.json');console.log(a.shortBy,a.funnel)"` |
| On its own worst 21 days, in pesos: HUAHUA −54.0%, SOL −44.9%, USDC −5.7% (not the shared stretch) | `holdings[].worstRatio` of the same entry | same file; each is that token's own worst 21-day change |
| Median ARS 1,749 per dollar on Bitso and Binance, 8.07% above the reference | `rate` of the same entry | `node -e "const [a]=require('./data/samples.json');console.log(a.rate)"` |
| Swap about 1,183,618 HUAHUA for 53.09 USDC leaves ARS 459,001 | `protect` of the same entry | same file, `protect.after` |
| One drop: short in 18 of the past year's 344 stretches of 21 days, all starting 14 Jan-3 Feb 2026 (`funnel.shortDrops` has one entry) | `funnel.shortStretches`, `funnel.windowsChecked`, `funnel.shortMap` (one mark per stretch from `funnel.firstStart`) of the same entry | `node -e "const [a]=require('./data/samples.json');console.log(a.funnel.shortStretches,a.funnel.windowsChecked,a.funnel.firstStart,a.funnel.shortMap.indexOf('1'),a.funnel.shortMap.lastIndexOf('1'))"` |
| 44 bill currencies; a full year of daily USDC prices in each | `lib/currencies.mjs`; CoinGecko `/simple/supported_vs_currencies` and `/coins/usd-coin/market_chart` (probe 3 Dec 2026: 365 of 365 days for all 44) | `node --input-type=module -e "import {CURRENCIES} from './lib/currencies.mjs';console.log(CURRENCIES.length)"` |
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
| About 1 in 10 wallets trading on Solana's busiest pools (11 of 108), holding 2 times their bill, would have come up short in a 21-day stretch starting in January 2026; at 1.5 times, 61 of 108 (more than half), with SOL's own fall 71.8% of their shortfall; 80 of 108 at 1.25 times. n = 108, read 5 Dec 2026 04:03-04:16 UTC, in US dollars, Jupiter sale prices | `data/headline.json` (aggregates only; `scripts/headline-probe.mjs` over the 150 wallets kept on 4 Dec) | `node -e "const h=require('./data/headline.json');console.log(h._meta.walletsKept,h.sensitivity,h.solShareOfShortfallPct)"` |
| The 150 wallets were picked on 4 Dec 2026: 922 of 1,082 addresses from the 20 busiest Solana pools checked, 150 kept (n = 150; pool-reserve sale values) | `data/cohort.json` `_meta` (`scripts/build-cohort.mjs`) | `node -e "console.log(require('./data/cohort.json')._meta)"` |
