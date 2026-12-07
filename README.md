# Covered

![Covered: Will the crypto in your Solana wallet pay your next bill if the past year's worst weeks come back?](docs/header.png)

Will the crypto in your Solana wallet pay your next bill if the past year's worst weeks come back? If not, Covered sizes the gap and moves it into USDC or EURC with one Jupiter swap signed in your own wallet, then checks again.

**Live app:** _link added at publish_ · **Video (3 min):** _link added at publish_

## 30-second quickstart

Node 20.9 or later, no key and no wallet. Only `npm ci` and the last line (it reads the swap from Solana) use the network:

```sh
npm ci && npm test                       # the offline test suite
node scripts/recheck.mjs --cohort        # recounts 40 of 79 (and 79 of 79 for the SOL-only rule) from data/
node scripts/recheck.mjs --data data/swap-proof --sample before --sample after   # the mainnet swap's two answers
npm run build && npm start               # http://localhost:3000; then, in a second terminal:
curl -o card.png "http://localhost:3000/card?c=EUR&b=12&d=2026-12-27&spare=0.21&before=4.26&n=0&m=344"
node scripts/swap-proof.mjs 3PPYKW3ZyA2kG6XVTnXnSdCk27ZEXPbV24UvCSwLNCHGZAsM4mVm74vD4hSQHg7sGHiqr2i84RZihfqF6Y1GC7Uk   # reads Solana
```

Each claim, the commit that pins it and the command that checks it: [docs/EVIDENCE_LEDGER.md](docs/EVIDENCE_LEDGER.md).

<img src="docs/loop.gif" width="640" alt="Example wallet, 14 seconds: the home screen shows ARS 20,068 short with an orange stress wave; Apply this swap turns it to ARS 9,004 to spare in teal; then the swap already run on Solana mainnet (transaction 3PPYKW3Z...) and the check form">

<img src="docs/answer-phone.png" width="260" alt="The first sample on a phone: ARS 20,068 short of an ARS 450,000 bill, with the bill slider and due-date buttons"> <img src="docs/check-form-phone.png" width="260" alt="The live check form on a phone: currency, amount, due date and the wallet to read">

## 79 trading wallets, one bill

Holding 1.5 times the bill, about half of the wallets trading on Solana's busiest pools would have come up short if January 2026 came back, mostly from SOL's own fall. Counting every token as if it fell like SOL marks all 79 short; replaying each token finds 40.

- **1.5 times the bill:** 40 of 79 wallets would have missed a bill due in 21 days, in a stretch starting in January 2026. SOL's own fall was 89.9% of their loss.
- **Everything falls like SOL:** SOL fell 44.9% in its worst January stretch. Applying that to every token marks all 79 wallets short; replaying each token on the same dates finds 40. The other 39 held enough tokens that fell less than SOL, such as stablecoins, to stay above the bill.
- **Other multiples:** twice the bill, 2 of 79, both mostly from long-tail tokens rather than SOL; 1.25 times, 54 of 79.
- **Which wallets:** 79 of the 108 wallets read on 5 Dec 2026 had a real CoinGecko price for every token at the start and end of at least one 21-day stretch beginning in January 2026, and only those stretches count. The other 29 hold a token with no CoinGecko price in January 2026, so their January could only be filled with stand-ins (that token's own worst 21 days); they are left out. Counted with stand-ins, all 108 give 11 at twice the bill, 61 at 1.5 times and 80 at 1.25 times.
- **Measured on 5 Dec 2026** (04:03 to 04:16 UTC), in US dollars, with Jupiter quotes at full size for every holding worth $1 or more. Tokens CoinGecko gives no value, such as look-alike tokens airdropped to many wallets, count as zero.

What a simpler check would have said about the same 79 wallets (number short in a 21-day stretch starting in January 2026). A check at today's prices alone sees none of this risk: each bill here is set below what the wallet holds today.

| Check | Holding 2 times the bill | 1.5 times | 1.25 times |
|---|---|---|---|
| Every token falls like SOL (−44.9%) | 0 | 79 | 79 |
| Covered: each token replayed on the same dates | 2 | 40 | 54 |
| Covered, with the price impact of selling doubled, or left out | 2, 2 | 40, 40 | 54, 54 |

How the wallets were picked, on 4 Dec 2026: recent trades on the 20 busiest Solana pools on CoinGecko (6,000 trades), leaving out trades CoinGecko flags as anomalous and 197 addresses that traded 3 or more times in those lists (likely automated). From 1,082 remaining addresses, 922 were checked in a shuffled order to keep 150 wallets worth $100 to $25,000 with at least 90% of sale value in tokens with 30 or more days of CoinGecko prices. Of the others, 628 held under $100, 44 held over $25,000, 99 had too little price history and 1 did not load. On 5 Dec 2026 the same 150 were read again: 108 still qualified (32 now held under $100 and 10 had too little price history). Wallet addresses are never published, and wallets that traded today on busy pools are not all Solana users.

Full rules and filters are in the [Real wallets section of the method page](app/method/page.jsx) (`/method#real-wallets`) and the measurement scripts are [scripts/build-cohort.mjs](scripts/build-cohort.mjs) (the 4 Dec selection) [scripts/headline-probe.mjs](scripts/headline-probe.mjs) (the 5 Dec read with Jupiter quotes) and [scripts/build-recheck.mjs](scripts/build-recheck.mjs) (which wallets have real January prices, the SOL-only contrast, and `data/recheck.json`: each anonymous wallet's token mix and January result, no addresses). History, not a forecast.

## Check it yourself

[scripts/recheck.mjs](scripts/recheck.mjs) reruns the published numbers. It is a second implementation of the method, written from a description of the method without the app's code, and it reads only `data/recheck.json` and `data/samples.json` (no wallet addresses). It needs Node 20.9 or later and nothing to install:

```sh
node scripts/recheck.mjs --cohort
```

Without a key it checks the published arithmetic. For the three example wallets it rebuilds the worst stretch, the shortfall and the drops from the published value of every stretch, and checks the worst stretch after the protecting swap against the answer. For the wallets it recounts 40 of 79 (and 11, 61, 80 of 108) from each wallet's January low. With a CoinGecko key it also refetches every price series and recomputes all of it:

```sh
COINGECKO_DEMO_API_KEY=your-key node scripts/recheck.mjs --cohort
```

A free Demo key reaches back 365 days, so stretches older than that are skipped and counted in the report. It makes about 65 calls, spaced to the Demo limit, so expect about 3 minutes. The key is sent only in the request header and never printed. Exit code 0 means every comparison agreed within 0.5%, 1 means one did not, and 2 means a file or request failed.

Run on 6 Dec 2026 with a key, it passed 281 checks with 0 failures. Every stretch of the three examples matched, with the largest gap 0.0000%. Replaying each example's holdings after its protecting swap gave the app's own worst stretch: ARS and TRY covered, PHP still PHP 409.75 short (all its SOL is not enough, as that answer says). It recomputed 96 of the 108 wallets within 0.5%, and the 79 wallets with real January prices gave the same 2, 40 and 54. It skips 12 wallets holding a token with no CoinGecko coin id, priced only from on-chain trades (none of them is in the 79). The holdings after each swap are rebuilt from the answer by [scripts/build-after-swap.mjs](scripts/build-after-swap.mjs), which stops unless its worst stretch equals the app's figure.

One real swap: on 6 Dec 2026 the Protect swap ran once on Solana mainnet, from a new wallet, through the app's own routes. The wallet was EUR 4.26 short of a EUR 12 bill; it swapped about 0.174 SOL for 9.95 EURC and came out covered. [docs/SWAP-PROOF.md](docs/SWAP-PROOF.md) has the signature, the balances before and after, a quote refused for being too old, and both answers rerun from the balances Solana recorded.

## One bill, checked

The home page opens on the first of three example wallets (ARS, TRY and PHP switch between them), no wallet needed. A slider changes the bill and four buttons the due date; every answer it shows was run ahead of time by the same engine, from the same prices as the full answer below it (`data/sample-grid.json`). The first sample (priced on 6 Dec 2026) holds 1.5 SOL, 6,000,000 HUAHUA (a long-tail token with gaps in its price history) and 60 USDC and has a bill of ARS 450,000 due in 21 days. Covered looks at every 21-day stretch of the past year and asks: if the same thing happened to these tokens and the peso before the bill is due, what would be left?

- **ARS 20,068 short.** The worst 21 days of the past year (16 Jan to 6 Feb 2026) would leave ARS 429,932. Of the ARS 779,442 the wallet shows today, it could sell for ARS 777,679: Jupiter would pay 0.1% less than HUAHUA's price for 6 million of them, and turning dollars into pesos takes off about 0.06% (half the buy-sell gap on Binance and Bitso). On its own worst 21 days, in pesos, HUAHUA fell 54.0%, SOL 44.9%, and even USDC lost 5.7% when the peso got stronger for a few weeks. Covered replays all of them on the same dates, because they can fall together.
- **Real prices or a stand-in.** HUAHUA has no CoinGecko price on 10 days of the year, so in 16 of the 344 stretches its own worst 21 days stand in. Every price in the worst stretch is real.
- **How often:** one drop. 1 of the past year's 344 stretches of 21 days would have left this wallet short: the one starting 16 Jan 2026, and it shows in real prices. Stretches that start a few days apart would count as views of the same drop. The answer draws the worst stretch as a line against the bill, and all 344 stretches as a strip below it.
- **The local rate matters.** Binance and Bitso paid a median ARS 1,774 per dollar, 9.33% more than CoinGecko's reference rate. Covered uses the local exchanges' rate where fresh ones exist and states which one was used.
- **The fix:** swap about 643,119 HUAHUA for 30.59 USDC (HUAHUA caused 79% of the drop in the worst stretch). That USDC is worth about ARS 54,170 today, more than the ARS 20,068 gap, because the HUAHUA sold would have fallen in those days too. After that, the same worst 21 days would leave ARS 459,004, above the bill.

The other two samples (TRY and PHP) and every number above come from `data/samples.json`; `CLAIMS.md` explains how to check each one.

<img src="docs/share-card.png" width="420" alt="The share card for the first sample: ARS 20,068 short, on bone paper in an ink frame, with no wallet address">

## Try it

```bash
npm ci && npm run build && npm start      # http://localhost:3000, the three samples work without a key
npm test                                   # offline test suite
```

To check any wallet, add a CoinGecko API key: copy `.env.example` to `.env.local` and set `COINGECKO_API_KEY` (server only; it never reaches the browser). `node --env-file=.env.local scripts/build-derived.mjs` refreshes the samples and the savings table. To measure real wallets, run `node --env-file=.env.local scripts/build-cohort.mjs --wallets 150 --candidates 400`. It writes aggregates to `data/cohort.json` and private wallet rows only to gitignored `data/raw/cohort-<date>.json`. This selection uses CoinGecko pool-reserve sale estimates, without Jupiter quotes; its metadata records the sampling and history limits. The headline re-read of the kept wallets with Jupiter quotes is `scripts/headline-probe.mjs`.

![The first sample on a desktop with its swap applied: ARS 9,004 to spare, and the year drawn as a stress wave, teal where the swap keeps every stretch above the bill](docs/answer-desktop.png)

## Inside a check

```mermaid
flowchart LR
  W[Wallet address] --> B[Holdings and sale quotes]
  B --> S[Could sell for now]
  H[Daily prices and marked history gaps] --> R[Joint replay to the due date]
  F[Dollar in your currency, day by day] --> R
  S --> R
  T[Local exchange rate] --> A[Answer: short by X or covered]
  R --> A
  A --> P[Jupiter swap to USDC/EURC, signed in your wallet]
  P --> C[Check again: now covered]
```

1. **Wallet shows:** every holding at today's price, in your currency (any of the 44 fiat currencies CoinGecko quotes).
2. **Could sell for now:** Jupiter's quote for selling each token's full movable amount into USDC. If Jupiter does not answer, Covered uses CoinGecko's pool-reserve estimate: selling value V into a pool with total reserve R returns V × (R/2) / (R/2 + V). A token with no Jupiter route counts as zero. USDC keeps its priced value. Then the cost of turning dollars into your currency comes off: half the median buy-sell gap of the exchange tickers behind the rate (CoinGecko's `bid_ask_spread_percentage`), plus your own exchange fee if you set one on the answer.
3. **Worst stretch:** the whole wallet is replayed over every window of the past 365 days that is as long as the time to the due date (7 to 30 days), with each token's daily price times the dollar's daily price in your currency. The worst window's change is applied to what you could sell for now. Tokens with under 30 days of prices count as zero. When an endpoint has no price, that token enters that window at its own worst change (a stand-in); the strip marks these stretches at half height, and the answer names each token's missing days, says whether the worst stretch and each drop show in real prices, and gives the worst of the real-price stretches beside the full one. The answer groups overlapping short windows into drops.
4. **Protect:** the smallest USDC (or EURC) amount whose swap makes the re-run replay reach the bill plus 2%, selling the eligible token responsible for the largest loss in the joint worst stretch and keeping 0.02 SOL for fees. Jupiter quotes the exact output, builds the transaction, and your wallet signs and sends it.
5. **Come back weekly:** the check-in link keeps your inputs in the URL, a `.ics` file adds a weekly reminder, and "since your last check" is stored only in your browser.

### CoinGecko calls

| Endpoint | What it drives |
|---|---|
| `/onchain/wallets/{address}/balances` | Holdings, prices and pool reserves of the checked wallet |
| `/onchain/simple/networks/solana/token_price/{mints}` | Live prices and reserves of the sample holdings |
| `/coins/{id}/market_chart` (365 days, daily) | Price history of listed tokens |
| `/onchain/networks/solana/tokens/{mint}/ohlcv/day` | Price history of tokens CoinGecko does not list (GeckoTerminal) |
| `/coins/usd-coin/market_chart?vs_currency={fiat}` | The dollar's daily path in your currency (1 and 3 years) |
| `/coins/tether/tickers`, `/coins/usd-coin/tickers` | Local exchange rates (Bitso, Binance, BtcTurk, Coins.ph, Indodax, ...) |
| `/onchain/networks/solana/pools?sort=h24_volume_usd_desc` and `/onchain/networks/solana/pools/{address}/trades` | Real-wallet cohort candidates from recent trades, with anomalous trades and frequent addresses excluded |
| `/simple/price` | The reference rate the local rate is compared with |
| `/coins/pax-gold/market_chart` (3 years) | The gold row of the savings table |

Two of these are only on CoinGecko's Analyst plan and above: wallet token balances (every holding with its CoinGecko id, price and pool reserve in one call) and token OHLCV by address (prices for tokens CoinGecko does not list, from their GeckoTerminal pools). CoinGecko keeps about half a year (183 days) of on-chain daily prices; older stretches use that token's own worst 21 days for a 21-day check. Without them, unlisted long-tail tokens would have no history to replay. The history in your currency is CoinGecko's too: USDC's daily price in each of the 44 fiat currencies it quotes, so the replay moves your tokens and your currency on the same dates.

Price histories are fetched once per coin per day, prices and exchange rates every 5 minutes, balances every 60 seconds, so a repeat check the same day costs only a few calls. One server instance never sends more than 120 calls a minute.

### On Solana

- **Wallet:** connects any wallet-standard wallet (Phantom, Solflare) read-only, or takes a pasted address. On a phone without a wallet, "Open in Phantom" and "Open in Solflare" reopen the page in the wallet's browser.
- **Token accounts:** the check reads the wallet's token accounts from Solana (`getTokenAccountsByOwner`, both token programs). A frozen account or a Token-2022 token marked non-transferable stays in "Wallet shows" but counts as zero, because it cannot be sold to pay the bill.
- **Swap:** the server asks Jupiter for an exact-output source-token to USDC/EURC quote, checks the mints, mode, amount, slippage (0.5%) and that there is no platform fee, and returns the unsigned transaction. The wallet signs and sends it (`solana:signAndSendTransaction`). The app follows the signature on Solana (`getSignatureStatuses`), re-reads the balances and shows "Now covered" with the Solscan link.
- **Blink:** `/api/actions/protect` is a Solana Action (with `actions.json`) that builds the same swap from a currency and an amount.

## Listing checklist

| Listing item | Where |
|---|---|
| Track and listing idea | Consumer. Closest to the listing's "weekly wallet digest": connect a wallet and come back weekly, in plain words; instead of PnL, the note answers one question: will this wallet still pay a bill |
| Usefulness: a real problem for a specific user | People paid in crypto who pay household bills or tuition in pesos, lira or naira; the measured finding and bill card open first |
| CoinGecko data at work | Every number on the answer and the real-wallet finding comes from the endpoints above |
| Runs end to end from the README | One command above; the samples need no key |
| Solana integration | Wallet connect, token accounts read on Solana (frozen tokens count as zero), Jupiter swap signed in the user's wallet, signature follow-up, Blink; one real mainnet swap in [docs/SWAP-PROOF.md](docs/SWAP-PROOF.md) |
| Design and demo | Mobile-first paper bill card, one question per screen, the number first; 3-minute video |
| New to crypto, without help | Plain words, explained where they appear; one number first, details folded below it |
| README with setup, `.env.example`, CoinGecko and Solana sections, screenshots | This file, `.env.example`, `docs/`; every number checked in `CLAIMS.md` |
| Attribution | Footer of every page, the share card and the Blink |
| Built from 1 Dec | All of it was built on or after 2 Dec 2026 |

## Where it can be wrong

- Real: every own check reads live CoinGecko data; the swap is a mainnet Jupiter transaction that your wallet signs, and the app follows it on Solana and checks again.
- History, not a forecast. Not financial advice. The past year's worst stretch can be beaten.
- Cashing out USDC to pay the bill: Covered takes off half the exchanges' buy-sell gap and the exchange fee you set; bank transfer fees are not counted.
- USDC, EURC and PAXG issuers can freeze tokens.
- Jupiter quotes and pool reserves change by the minute. "Could sell for now" uses a full-size quote when available and the pool-reserve estimate otherwise; the signed swap can still have a different price.
- The swap sells the counted, unlocked token responsible for the largest loss in the wallet's worst stretch, excluding the target USDC/EURC. Selling a token other than SOL needs at least 0.02 movable SOL for network fees and a new token account. The Blink remains SOL-only.
- The Blink turns a local amount into USDC or EURC at the dollar or euro rate, assuming each coin is worth one dollar or euro (off by under 0.1% today).
- Covered reads each token's Token-2022 rules from Solana: a paused token counts as zero, a transfer fee comes off its sale value (at its highest rate, so a quote that already includes it is counted twice), and a permanent delegate or an active transfer hook is named. If Solana does not answer within 4 seconds, frozen or paused tokens and transfer fees are not checked, and the answer card says so.
- When CoinGecko is slow, a token whose prices do not load in time counts as zero for that check; checking again a minute later usually loads it.
- The three samples are made-up holdings priced live, not someone's wallet.
- Wallets that traded today on busy Solana pools are not all Solana users. The 4 Dec selection of the 150 wallets valued holdings with CoinGecko's pool-reserve estimate, without Jupiter quotes; the 5 Dec read behind the headline used Jupiter quotes at full size for each holding worth $1 or more and the pool-reserve estimate for the rest.

Data provided by CoinGecko. On-chain data provided by GeckoTerminal.
