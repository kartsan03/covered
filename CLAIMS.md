# Claims and how to check them

Every number in the README, where it comes from, and the command that shows it.

| Claim (README) | Source | Check |
|---|---|---|
| First sample: ARS 20,068 short, worst 21 days leave ARS 429,932; shows ARS 779,442, could sell for ARS 777,679 (HUAHUA 0.1% below its price on Jupiter; about 0.06% off for turning dollars into pesos), 16 Jan to 6 Feb 2026 | `data/samples.json`, first entry (`shortBy`, `funnel`, `rate.offrampPct`) | `node -e "const [a]=require('./data/samples.json');console.log(a.shortBy,a.funnel.worstStretch,a.funnel.walletShows,a.funnel.couldSellNow,a.rate.offrampPct)"` |
| On its own worst 21 days, in pesos: HUAHUA −54.0%, SOL −44.9%, USDC −5.7% (not the shared stretch) | `holdings[].worstRatio` of the same entry | same file; each is that token's own worst 21-day change |
| Median ARS 1,774 per dollar on Binance and Bitso, 9.33% above the reference; half their median buy-sell gap (about 0.06%) is taken off for turning dollars into pesos | `rate` of the same entry (`exchanges`, `sellCostPct`, from the `bid_ask_spread_percentage` of the CoinGecko tickers behind the rate) | `node -e "const [a]=require('./data/samples.json');console.log(a.rate)"` |
| Swap about 643,119 HUAHUA for 30.59 USDC (worth about ARS 54,170 today) leaves ARS 459,004 | `protect` of the same entry (`localAmount`, `after`) | same file, `protect` |
| One drop: short in 1 of the past year's 344 stretches of 21 days, the one starting 16 Jan 2026, in real prices (HUAHUA has no CoinGecko price on 10 days of the year; none falls in that stretch) | `funnel.shortDrops` (each with `observed`), `funnel.estimated` (missing price days per token), `funnel.observed`, `funnel.shortMap` of the same entry | `node -e "const [a]=require('./data/samples.json');console.log(a.funnel.shortDrops,a.funnel.estimated,a.funnel.observed)"` |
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
- **Partly modelled:** turning dollars into your currency: half the exchanges' buy-sell gap is taken off, plus your own exchange fee if you set it on the answer. **Not modelled:** bank transfer fees and taxes.
| Holding 1.5 times their bill, about half of the wallets trading on Solana's busiest pools (40 of 79) would have come up short in a 21-day stretch starting in January 2026, with SOL's own fall 89.9% of their loss; 2 of 79 at 2 times, 54 of 79 at 1.25 times. n = 79: the wallets of the 108 read on 5 Dec 2026 (04:03-04:16 UTC) with a real CoinGecko price for every token at both ends of at least one January stretch; only such stretches count. In US dollars, Jupiter sale prices | `data/headline.json` `realPriceSet` (aggregates only; `scripts/build-recheck.mjs` over the private rows of `scripts/headline-probe.mjs`) | `node -e "console.log(require('./data/headline.json').realPriceSet)"` |
| Counting every token as if it fell like SOL (−44.9% in SOL's worst January stretch) marks all 79 short at 1.5 times; replaying each token finds 40 (the rule is wrong for 39 of 79). n = 79, same read | `data/headline.json` `realPriceSet.solOnlyRule` | same command |
| What a simpler check would have said on the 79, short at 2, 1.5 and 1.25 times: every token falling like SOL 0/79/79; Covered 2/40/54; the same with the price impact of selling doubled or left out 2/40/54. n = 79, same read | `data/headline.json` `realPriceSet.baselines` (`scripts/build-recheck.mjs`) | `node -e "console.log(require('./data/headline.json').realPriceSet.baselines)"` |
| Counted with stand-ins for the 29 wallets holding a token with no CoinGecko price in January 2026, all 108 give 11 at 2 times, 61 at 1.5 times, 80 at 1.25 times. n = 108, same read | `data/headline.json` `sensitivity` | `node -e "const h=require('./data/headline.json');console.log(h._meta.walletsKept,h.sensitivity)"` |
| A second implementation, written from a description of the method without the app's code, reruns the published numbers: run on 6 Dec 2026 with a key, it passed 281 checks with 0 failures. The three examples matched in every stretch (largest gap 0.0000%) and after their protecting swaps (ARS and TRY covered, PHP 409.75 short), 96 of the 108 wallets were recomputed within 0.5%, and the 79 gave the same 2, 40 and 54. It skips 12 wallets priced only from on-chain trades | `scripts/recheck.mjs` over `data/recheck.json` and `data/samples.json`; after-swap holdings from `scripts/build-after-swap.mjs` | `node scripts/recheck.mjs --cohort` (no key: published arithmetic only); add `COINGECKO_DEMO_API_KEY=...` to refetch prices |
| Holding 1.5 times the bill, 3,722 of 4,778 wallets trading on 899 busy Solana pools would have come up short if the past year's worst 21 days came back (in US dollars; ARS 3,727, TRY 3,715, PHP 3,733, NGN 3,766, EUR 3,737 of 4,778). Picked on 9 Dec 2026 from 173,745 trades of $50 or more on 4 CoinGecko pool lists: all 15,345 remaining addresses checked, 4,778 kept; the run asked for 5,000 and ran out of candidates after 50,563 of its 65,000 data requests (n = 4,778; pool-reserve sale values, no Jupiter quotes) | `data/cohort.json` (`scripts/build-cohort.mjs`, aggregates only) | `node -e "const c=require('./data/cohort.json');console.log(c._meta,c.USD)"` |
| The 150 wallets behind the January study were picked on 4 Dec 2026: 922 of 1,082 addresses from the 20 busiest Solana pools checked, 150 kept (n = 150; pool-reserve sale values) | `data/cohort-2026-12-04.json` `_meta` (`data/cohort.json` at `c968b90`) | `node -e "console.log(require('./data/cohort-2026-12-04.json')._meta)"` |
