# Covered

A phone bill, groceries, a flight in three weeks: would the crypto you hold for it still pay after a bad stretch? Covered replays your wallet through the past year's CoinGecko prices, in your currency, and names one swap that closes the gap. [Try a real €12 bill](https://covered.cryptobebra.xyz/check?s=eur#replay) without connecting a wallet.

![Value after each of 344 overlapping 21-day historical windows, before and after one SOL to EURC swap](docs/header.png)

[Watch 49s demo](https://youtu.be/W-MghRLo5rI) · [Check a wallet](https://covered.cryptobebra.xyz) · [Replay the €12 bill](https://covered.cryptobebra.xyz/check?s=eur#replay) · [Inspect the finalized swap](https://solscan.io/tx/3PPYKW3ZyA2kG6XVTnXnSdCk27ZEXPbV24UvCSwLNCHGZAsM4mVm74vD4hSQHg7sGHiqr2i84RZihfqF6Y1GC7Uk)

Covered used CoinGecko prices to replay a wallet holding 0.25 SOL through 344 **overlapping** 21-day historical windows (starting one day apart across the past year). The wallet fell short in **66 of 344 overlapping windows**, in **4 separate drops** (Jan–Feb, Mar, May–Jun, Oct–Dec). After a [finalized swap](docs/SWAP-PROOF.md) into
9.95 EURC, a token tied to the euro, it fell short in **zero**. The worst result moved from €7.72 to €12.22. These are historical replay counts, not a forward probability of missing a bill.

Choose **View after swap**, then **View before swap** to compare balances. The swap happened on mainnet. The stress test uses historical prices,
and future losses can be larger.

| Before the swap · €4.28 short | After the swap · €0.22 spare |
|---|---|
| ![Saved euro bill replay before swapping SOL](docs/euro-before.png) | ![Same bill and price history after acquiring EURC](docs/euro-after.png) |

The [transaction record](docs/SWAP-PROOF.md) shows a €4.26 shortfall and €0.21 to spare in the original checks.
The saved comparison uses one price history for both balances, giving €4.28 short before the swap and €0.22 to spare afterward.

**What if a quote expires?** The [stale quote test](docs/SWAP-PROOF.md#a-quote-that-was-too-old-refused)
held a second quote for 35.5 seconds. The script signed it only to simulate it, then the 30-second limit refused to send it.

**A second bill, in lira.** [TRY 12,000 due in 14 days](https://covered.cryptobebra.xyz/check?s=try#replay) is a historical replay of an example wallet (4 SOL, 25 USDC and 2,000,000 BONK, priced on 6 Dec 2026), not a second mainnet swap. Its worst 14 days (23 Jan to 6 Feb 2026) would leave TRY 9,155, **TRY 2,845 short**; 39 of 351 overlapping windows fell short, in 3 separate drops. Swapping about 2.53 SOL for 155.44 USDC would leave TRY 12,240, **TRY 240 to spare**. That swap is previewed from saved prices, not made.

**A weekly reminder and a Blink preview.** Every replay, the examples included, offers a weekly `.ics` reminder you can import into your calendar until the bill is due ([`/api/reminder.ics`](app/api/reminder.ics/route.js)). Under **Swap & Blink details**, each check shows the Protect swap as a Blink client draws it, read from the live [`/api/actions/protect`](app/api/actions/protect/route.js) metadata and set to that bill.

## Verify in a few minutes

The first two checks run in under a second with Node 20.9+ and no install or API key. After `npm ci`, `npm run dev` opens [the local replay](http://localhost:3000/check?s=eur#replay), where the same €12 bill goes from **€4.28 short** to **€0.22 spare**.

| Claim | Run or open | You see |
|---|---|---|
| 3,722 of 4,778 real wallets short | `node -e "const c=require('./data/cohort.json');console.log(c._meta.walletsKept,c.USD)"` | The home page's counts (no install, no key) |
| January study recounted | `node scripts/recheck.mjs --cohort` | 2, 40, 54 of 79 from a second implementation (no install, no key) |
| Tested offline | `npm ci && npm test` | Every test passes; no key, no wallet |
| Protect ran on mainnet | [Solscan](https://solscan.io/tx/3PPYKW3ZyA2kG6XVTnXnSdCk27ZEXPbV24UvCSwLNCHGZAsM4mVm74vD4hSQHg7sGHiqr2i84RZihfqF6Y1GC7Uk) | Swapped 0.173973057 SOL for 9.95 EURC: the wallet went from 0.25 SOL to 0.074529664 SOL + 9.95 EURC, finalized in slot 478,283,730 |
| One swap closes the gap | `npm run build && npm start`, open `/` | EUR €4.28 short (or ARS 20,068 short on the ARS tab); Preview after swap: covered |

Node 20.9 or later. To check any wallet locally, set `COINGECKO_API_KEY` in `.env.local` to a CoinGecko **Pro / Analyst** key (server only; a free Demo key does not work). `scripts/recheck.mjs` accepts `COINGECKO_PRO_API_KEY` or `COINGECKO_DEMO_API_KEY`. Each claim, its commit and its check: [docs/EVIDENCE_LEDGER.md](docs/EVIDENCE_LEDGER.md).

## 4,778 real wallets, the worst 21 days

![4,778 real Solana wallets replayed across six fiat currencies](docs/cohort-stress.png)

Holding 1.5 times a USD bill, 3,722 of 4,778 wallets trading on 899 busy Solana pools would have come up short if the past year's worst 21 days came back. The bill's currency hardly changes the count:

| Bill in | 2× the bill | 1.5× | 1.25× | Median worst fall |
|---|---|---|---|---|
| ARS | 1,145 | 3,727 | 3,987 | 44.9% |
| TRY | 1,120 | 3,715 | 3,967 | 44.5% |
| PHP | 1,171 | 3,733 | 3,993 | 45.5% |
| NGN | 1,255 | 3,766 | 4,014 | 47.1% |
| USD | 1,145 | 3,722 | 4,015 | 44.9% |
| EUR | 1,179 | 3,737 | 3,992 | 45.7% |

- **Measured on 9 Dec 2026**, sale values from CoinGecko pool reserves (no Jupiter quotes).
- **Which wallets:** 173,745 trades of $50 or more on 899 busy Solana pools from 4 CoinGecko pool lists, less trades flagged as anomalous and 7,073 addresses that traded 3 or more times (likely automated). All 15,345 remaining addresses were checked to keep 4,778 wallets worth $100 to $25,000 with at least 90% of sale value in tokens with 30 or more days of CoinGecko prices. Of the others, 6,537 held under $100, 675 held over $25,000, 3,314 had too little price history and 41 did not load.
- **Where it stopped:** the run asked for 5,000 wallets and ran out of candidates with 4,778, after 50,563 of its 65,000 data requests.
- **Why aggregates only:** these are real people's wallets, so addresses are never published. To see the method on wallets anyone can recompute without a key, rerun the January study (`node scripts/recheck.mjs --cohort`) or rebuild a fresh cohort with a CoinGecko key using the command below.
- **Fresh selection, same rules** (today's pools, so other wallets): `node scripts/build-cohort.mjs --wallets 5000 --candidates 35000 --pools 899 --pages 10 --discovery wide --min-trade-usd 50 --budget 65000 --seed covered-cohort-v3-scaled`.

## January 2026: 79 wallets with Jupiter quotes

Holding 1.5 times the bill, about half of the wallets trading on Solana's busiest pools would have come up short if January 2026 came back, mostly from SOL's own fall. Counting every token as if it fell like SOL marks all 79 short; replaying each token finds 40.

- **1.5 times the bill:** 40 of 79 wallets would have missed a bill due in 21 days, in a stretch starting in January 2026. SOL's own fall was 89.9% of their loss.
- **Everything falls like SOL:** SOL fell 44.9% in its worst January stretch. Applying that to every token marks all 79 wallets short; replaying each token on the same dates finds 40. The other 39 held stablecoins or tokens that fell less.
- **Other multiples:** twice the bill, 2 of 79, and at 1.25 times, 54 of 79.
- **Which wallets:** 79 of the 108 wallets read on 5 Dec 2026 had a real CoinGecko price for every token in a 21-day stretch beginning in January 2026. The other 29 hold a token with no CoinGecko price in January 2026; they are left out. Counted with stand-ins, all 108 give 11 at twice the bill, 61 at 1.5 times and 80 at 1.25 times.
- **Measured on 5 Dec 2026** (04:03 to 04:16 UTC), in US dollars, with full-size Jupiter quotes.

What a simpler check would have said about the same 79 wallets (number short):

| Check | 2× the bill | 1.5× | 1.25× |
|---|---|---|---|
| Every token falls like SOL (−44.9%) | 0 | 79 | 79 |
| Covered: each token replayed on the same dates | 2 | 40 | 54 |
| Covered, with the price impact of selling doubled, or left out | 2, 2 | 40, 40 | 54, 54 |

How the wallets were picked, on 4 Dec 2026 ([data/cohort-2026-12-04.json](data/cohort-2026-12-04.json)): 6,000 trades on the 20 busiest Solana pools, less 197 addresses (likely automated); of 1,082 remaining addresses, 922 were checked to keep 150 wallets worth $100 to $25,000 with 90% of sale value in tokens with 30 or more days of prices (628 held under $100, 44 held over $25,000, 99 had too little price history). On 5 Dec 2026 the same 150 were read again: 108 still qualified (32 now held under $100 and 10 had too little price history).

## One bill, checked

`/example` shows three example wallets in full (ARS, TRY, PHP); the home page opens on the €12 EUR swap-proof replay with ARS, TRY and PHP tabs beside it. Priced on 6 Dec 2026, the ARS example holds 1.5 SOL, 6,000,000 HUAHUA and 60 USDC and has a bill of ARS 450,000 due in 21 days.

- **ARS 20,068 short.** The worst 21 days of the past year (16 Jan to 6 Feb 2026) would leave ARS 429,932. Of the ARS 779,442 the wallet shows, it could sell for ARS 777,679: Jupiter would pay 0.1% less than HUAHUA's price (0.23% in all including the 0.06% off-ramp spread). On its own worst 21 days, in pesos, HUAHUA fell 54.0%, SOL 44.9%, and even USDC lost 5.7% as the peso firmed for a few weeks. Covered replays them on the same dates, since they fall together.
- **Real prices or a stand-in.** HUAHUA has no CoinGecko price on 10 days of the year, so in 16 of the 344 stretches its own worst 21 days stand in. Every price in the worst stretch is real.
- **How often:** one drop. 1 of the past year's 344 stretches of 21 days would have left this wallet short: the one starting 16 Jan 2026, and it shows in real prices.
- **The local rate matters.** Binance and Bitso paid a median ARS 1,774 per dollar, 9.33% more than CoinGecko's reference rate.
- **The fix:** swap about 643,119 HUAHUA for 30.59 USDC (HUAHUA caused 79% of the drop in the worst stretch). After that, the same worst 21 days would leave ARS 459,004, above the bill. "Preview after 1 swap" shows that year without sending anything.

## How CoinGecko API is used

Every price on an answer comes from CoinGecko (sale values use Jupiter quotes); every card that shows one credits CoinGecko and GeckoTerminal.

| Endpoint | What it drives |
|---|---|
| `/onchain/wallets/{address}/balances`, `/onchain/simple/networks/solana/token_price/{mints}` | Holdings, live prices and pool reserves |
| `/coins/{id}/market_chart` (365 days, daily) | Price history of listed tokens |
| `/onchain/networks/solana/tokens/{mint}/ohlcv/day` | History of tokens CoinGecko does not list (GeckoTerminal) |
| `/coins/usd-coin/market_chart?vs_currency={fiat}` | The dollar's daily path in the bill's currency |
| `/coins/tether/tickers`, `/coins/usd-coin/tickers`, `/simple/price` | Local exchange rates, their buy-sell gap and the reference rate |
| `/onchain/networks/solana/pools`, `/trending_pools`, `/pools/{address}/trades` | Real-wallet candidates from recent trades |

**CoinGecko API edge cases, solved:**

- **Unlisted long-tail tokens.** A token with no coin page has no `market_chart`, so its history comes from its GeckoTerminal pools by address. On-chain daily prices reach back 183 days and can skip days; older or missing stretches use the token's own worst 21 days, marked on the answer.
- **Look-alike airdrops.** Balances CoinGecko gives no value count as zero and get no sale quote, so a look-alike stablecoin pays nothing toward the bill.
- **Thin pools and fast currencies.** With no Jupiter quote, selling value V into pool reserve R returns V × (R/2) / (R/2 + V). The bill's currency is USDC's daily price in 45 currencies (USD plus 44 local fiat currencies), so tokens and currency move on the same dates.

Cached: histories per coin per day, prices 5 minutes, balances 60 seconds; at most 120 calls a minute.

## How Solana is used

- **Read-only check:** connect a wallet-standard wallet (Phantom, Solflare) or paste an address. The server reads token accounts (`getTokenAccountsByOwner`, both token programs). A frozen account, a paused or non-transferable Token-2022 token counts as zero, and a transfer fee comes off the sale value.
- **One swap, non-custodial:** Protect asks Jupiter for an exact-output (`ExactOut`) quote into USDC or EURC, checks mints, amount, 0.5% slippage and no platform fee, and returns the unsigned transaction. The wallet signs and sends it (`solana:signAndSendTransaction`); the app tracks the signature (`getSignatureStatuses`) and re-checks the balances. No deposit, no custody, no fee to Covered.
- **Blink:** `/api/actions/protect` is a Solana Action (with `actions.json`) that builds the same exact-output swap, unsigned, for any Blink client such as dial.to; the reader's own wallet signs it.
- **On mainnet:** on 6 Dec 2026 Protect ran from a new wallet through the app's own routes: EUR 4.26 short of a EUR 12 bill at 18:31:47 UTC (the finalized-balance replay at 18:33:48 UTC shows EUR 4.28 after prices moved), it swapped about 0.174 SOL for 9.95 EURC and came out covered. The home page's swap card (`/#swap-proof`) shows 0.25 SOL before, 0.0745 SOL + 9.95 EURC after, slot 478,283,730, a live re-read from Solana and a quote signed for simulation and refused before sending at 35.5 seconds old. Details: [docs/SWAP-PROOF.md](docs/SWAP-PROOF.md); `node scripts/swap-proof.mjs <signature>` reads it back.

## Setup

Use Node 20.9 or later. Run `npm ci` and `npm run dev`, then open
[the saved bill](http://localhost:3000/check?s=eur#replay). For live balances, copy [.env.example](.env.example)
to `.env.local` and set the CoinGecko key on the server. No secret belongs in the browser.

## Built during the hackathon

Work in this repository began on Dec 2, 2026. The wallet replay, local-currency estimates, Jupiter
swap preview, proof transaction and independent recalculation were built during the event. The first commit reused a small Solana Action helper from an earlier experiment; it was removed the same day and is not in the product.

## Check it yourself

[scripts/recheck.mjs](scripts/recheck.mjs) reimplements the method from its description alone, reading only `data/recheck.json` and `data/samples.json`. Without a key it rebuilds each example's worst stretch and recounts 40 of 79; with `COINGECKO_DEMO_API_KEY` it refetches every price series (281 checks, 0 failures on 6 Dec 2026).

## Where it can be wrong

- History, not a forecast, and not financial advice. Worse stretches can come.
- Quotes change by the minute; the signed swap can get a different price. Cash-out bank fees are not counted; stablecoin issuers can freeze tokens.
- When CoinGecko is slow, a token whose prices do not load counts as zero; when Solana is slow, freeze and fee checks are skipped and the answer says so.
- The samples are made-up holdings priced live; busy-pool traders are not all Solana users.

Data provided by CoinGecko. On-chain data provided by GeckoTerminal.

## License

MIT License. See [LICENSE](LICENSE).
