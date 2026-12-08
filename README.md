# Covered

![Covered: will your crypto pay the bill if the worst weeks come back? The home page with the example bill card, ARS 20,068 short](docs/header.png)

Will the crypto in your Solana wallet pay your next bill if the past year's worst weeks come back? Covered replays every stretch of the past year on the wallet before the bill is due. If one would leave it short, it sizes the gap and closes it with one Jupiter swap into USDC or EURC, signed in your own wallet.

**Live app:** _link added at publish_ · **Video:** _link added at publish_

## Quickstart

Node 20.9 or later. No key and no wallet: the three example wallets are built in.

```sh
npm ci && npm test                       # the offline test suite
npm run build && npm start               # http://localhost:3000
node scripts/recheck.mjs --cohort        # recounts 40 of 79 from data/, with a second implementation
```

To check any wallet, copy `.env.example` to `.env.local` and set `COINGECKO_API_KEY` (server only, never sent to the browser). Each claim, the commit that pins it and the command that checks it: [docs/EVIDENCE_LEDGER.md](docs/EVIDENCE_LEDGER.md).

<img src="docs/loop.gif" width="640" alt="The example wallet in 14 seconds: ARS 20,068 short on the bill card; Preview after swap turns it to ARS 9,004 to spare in green; the year as a stress wave; the swap already run on Solana mainnet; the check form">

<img src="docs/answer-phone.png" width="260" alt="The home page on a phone: the question, the check button for this bill, and the example bill card at ARS 20,068 short"> <img src="docs/check-form-phone.png" width="260" alt="The live check form on a phone: currency, amount, due date and the wallet to read">

## 79 trading wallets, one bill

Holding 1.5 times the bill, about half of the wallets trading on Solana's busiest pools would have come up short if January 2026 came back, mostly from SOL's own fall. Counting every token as if it fell like SOL marks all 79 short; replaying each token finds 40.

- **1.5 times the bill:** 40 of 79 wallets would have missed a bill due in 21 days, in a stretch starting in January 2026. SOL's own fall was 89.9% of their loss.
- **Everything falls like SOL:** SOL fell 44.9% in its worst January stretch. Applying that to every token marks all 79 wallets short; replaying each token on the same dates finds 40. The other 39 held enough tokens that fell less than SOL, such as stablecoins, to stay above the bill.
- **Other multiples:** twice the bill, 2 of 79, both mostly from long-tail tokens rather than SOL; 1.25 times, 54 of 79.
- **Which wallets:** 79 of the 108 wallets read on 5 Dec 2026 had a real CoinGecko price for every token at the start and end of at least one 21-day stretch beginning in January 2026, and only those stretches count. The other 29 hold a token with no CoinGecko price in January 2026, so their January could only be filled with stand-ins; they are left out. Counted with stand-ins, all 108 give 11 at twice the bill, 61 at 1.5 times and 80 at 1.25 times.
- **Measured on 5 Dec 2026** (04:03 to 04:16 UTC), in US dollars, with Jupiter quotes at full size for every holding worth $1 or more. Tokens CoinGecko gives no value, such as look-alike airdrops, count as zero.

What a simpler check would have said about the same 79 wallets (number short in a 21-day stretch starting in January 2026). A check at today's prices sees none of this risk.

| Check | Holding 2 times the bill | 1.5 times | 1.25 times |
|---|---|---|---|
| Every token falls like SOL (−44.9%) | 0 | 79 | 79 |
| Covered: each token replayed on the same dates | 2 | 40 | 54 |
| Covered, with the price impact of selling doubled, or left out | 2, 2 | 40, 40 | 54, 54 |

How the wallets were picked, on 4 Dec 2026: recent trades on the 20 busiest Solana pools on CoinGecko (6,000 trades), leaving out trades CoinGecko flags as anomalous and 197 addresses that traded 3 or more times in those lists (likely automated). From 1,082 remaining addresses, 922 were checked in a shuffled order to keep 150 wallets worth $100 to $25,000 with at least 90% of sale value in tokens with 30 or more days of CoinGecko prices. Of the others, 628 held under $100, 44 held over $25,000, 99 had too little price history and 1 did not load. On 5 Dec 2026 the same 150 were read again: 108 still qualified (32 now held under $100 and 10 had too little price history). Wallet addresses are never published.

Rules and filters: `/method#real-wallets`, [scripts/build-cohort.mjs](scripts/build-cohort.mjs), [scripts/headline-probe.mjs](scripts/headline-probe.mjs) and [scripts/build-recheck.mjs](scripts/build-recheck.mjs).

## One bill, checked

The home page opens on the first of three example wallets (ARS, TRY and PHP); a slider changes the bill and four buttons the due date (`data/sample-grid.json`). The first sample (priced on 6 Dec 2026) holds 1.5 SOL, 6,000,000 HUAHUA and 60 USDC and has a bill of ARS 450,000 due in 21 days.

- **ARS 20,068 short.** The worst 21 days of the past year (16 Jan to 6 Feb 2026) would leave ARS 429,932. Of the ARS 779,442 the wallet shows today, it could sell for ARS 777,679: Jupiter would pay 0.1% less than HUAHUA's price for 6 million of them, and turning dollars into pesos costs about 0.06%. On its own worst 21 days, in pesos, HUAHUA fell 54.0%, SOL 44.9%, and even USDC lost 5.7% when the peso got stronger for a few weeks. Covered replays them all on the same dates, because they can fall together.
- **Real prices or a stand-in.** HUAHUA has no CoinGecko price on 10 days of the year, so in 16 of the 344 stretches its own worst 21 days stand in. Every price in the worst stretch is real.
- **How often:** one drop. 1 of the past year's 344 stretches of 21 days would have left this wallet short: the one starting 16 Jan 2026, and it shows in real prices.
- **The local rate matters.** Binance and Bitso paid a median ARS 1,774 per dollar, 9.33% more than CoinGecko's reference rate.
- **The fix:** swap about 643,119 HUAHUA for 30.59 USDC (HUAHUA caused 79% of the drop in the worst stretch). After that, the same worst 21 days would leave ARS 459,004, above the bill. "Preview after swap" on the bill card shows that year without sending anything.

![The example bill card on a desktop with the swap previewed: ARS 9,004 to spare in green, the bill and due date unchanged](docs/answer-desktop.png)

## How Coingecko API is used

Every number on an answer comes from CoinGecko, and every card that shows one credits CoinGecko and GeckoTerminal beside it: the bill card, the answer, the real-wallet card, the holdings and the share card. Every page footer uses the official wording.

| Endpoint | What it drives |
|---|---|
| `/onchain/wallets/{address}/balances` | Holdings, prices and pool reserves of the checked wallet |
| `/onchain/simple/networks/solana/token_price/{mints}` | Live prices and reserves of the sample holdings |
| `/coins/{id}/market_chart` (365 days, daily) | Price history of listed tokens |
| `/onchain/networks/solana/tokens/{mint}/ohlcv/day` | History of tokens CoinGecko does not list (GeckoTerminal) |
| `/coins/usd-coin/market_chart?vs_currency={fiat}` | The dollar's daily path in the bill's currency |
| `/coins/tether/tickers`, `/coins/usd-coin/tickers` | Local exchange rates and their buy-sell gap |
| `/onchain/networks/solana/pools` and `/pools/{address}/trades` | Real-wallet candidates from recent trades |
| `/simple/price` | The reference rate the local rate is compared with |

Wallet balances and token OHLCV by address are Analyst-plan endpoints: one call returns every holding with its price and pool reserve, and unlisted long-tail tokens get a history from their GeckoTerminal pools. The bill's currency is CoinGecko's too (USDC's daily price in 44 fiat currencies), so tokens and currency move on the same dates. Where Jupiter gives no quote, the sale value uses the pool reserve: selling value V into reserve R returns V × (R/2) / (R/2 + V). Histories are cached per coin per day, prices every 5 minutes and balances every 60 seconds; one server never sends more than 120 calls a minute.

## How Solana is used

- **Read-only check:** connect any wallet-standard wallet (Phantom, Solflare) or paste an address. The server reads token accounts from Solana (`getTokenAccountsByOwner`, both token programs). A frozen account, a paused or non-transferable Token-2022 token counts as zero, and a transfer fee comes off the sale value.
- **One swap:** Protect asks Jupiter for an exact-output quote into USDC or EURC, checks mints, amount, 0.5% slippage and no platform fee, and returns the unsigned transaction. The wallet signs and sends it (`solana:signAndSendTransaction`); the app follows the signature (`getSignatureStatuses`), re-reads the balances and checks again.
- **Blink:** `/api/actions/protect` is a Solana Action (with `actions.json`) that builds the same swap.
- **On mainnet:** on 6 Dec 2026 the Protect swap ran once from a new wallet through the app's own routes: EUR 4.26 short of a EUR 12 bill, it swapped about 0.174 SOL for 9.95 EURC and came out covered. [docs/SWAP-PROOF.md](docs/SWAP-PROOF.md) has the signature, both balance sets and both answers rerun; `node scripts/swap-proof.mjs <signature>` reads it back from Solana.

## Check it yourself

[scripts/recheck.mjs](scripts/recheck.mjs) is a second implementation of the method, written from its description without the app's code, reading only `data/recheck.json` and `data/samples.json` (no addresses). Without a key it rebuilds each example's worst stretch and drops and recounts 40 of 79 (and 11, 61, 80 of 108). With `COINGECKO_DEMO_API_KEY` it refetches every price series; on 6 Dec 2026 it passed 281 checks with 0 failures.

<img src="docs/share-card.png" width="420" alt="The share card for the first sample: ARS 20,068 short on a white bill card, with both data credits and no wallet address">

## Where it can be wrong

- History, not a forecast. Not financial advice. The past year's worst stretch can be beaten.
- Quotes and pool reserves change by the minute; the signed swap can get a different price. Bank fees for cashing out are not counted, and stablecoin issuers can freeze tokens.
- When CoinGecko is slow, a token whose prices do not load counts as zero; when Solana is slow, freeze and fee checks are skipped and the answer says so.
- The three samples are made-up holdings priced live. Wallets that traded today on busy pools are not all Solana users.

Data provided by CoinGecko. On-chain data provided by GeckoTerminal.
