# Covered

Covered tells you whether the crypto in your Solana wallet would still pay a bill in your own money (rent, tuition)
if the worst stretch of the past year came back before the due date. If it would not, it moves the gap into USDC or
EURC with one swap you sign in your own wallet, then checks again.

**Live app:** _link added at publish_ · **Video (3 min):** _link added at publish_

<img src="docs/answer-phone.png" width="260" alt="The first sample on a phone: ARS 44,992 short"> <img src="docs/check-form-phone.png" width="260" alt="The check form on a phone"> <img src="docs/share-card.png" width="420" alt="The share card for a check">

## What it found on 3 Dec 2026

The landing page opens on a ready answer, no wallet needed. Its first sample holds 3.5 SOL, 250 JUP and 60 USDC and
has a bill of ARS 450,000 due in 21 days. Covered looks at every 21-day stretch of the past year and asks: if the
same thing happened to these tokens and the peso before the bill is due, what would be left?

- **ARS 44,992 short.** The worst 21 days of the past year (16 Jan to 6 Feb 2026) would leave ARS 405,008 of the
  ARS 620,460 the wallet shows today. On its own worst 21 days, in pesos, SOL fell 44.9%, JUP 31.9%, and even
  USDC lost 5.7% when the peso got stronger for a few weeks. Covered replays all of them on the same dates, because
  they can fall together.
- **How often:** 11 of the past year's 344 stretches of 21 days would have left this wallet short, all starting
  between 15 and 29 Jan 2026. The answer draws all 344 as a strip, lit where the bill would have been missed. The
  stretches start one day apart, so neighbouring ones share most of their days.
- **The local rate matters.** Bitso and Binance paid a median ARS 1,750 per dollar, 8.17% more than CoinGecko's
  reference rate. Covered uses the local exchanges' rate where fresh ones exist and says which one it used.
- **The fix:** swap about 1.02 SOL for 69.10 USDC. After that, the same worst 21 days would leave ARS 459,002,
  above the bill.

The other two samples (TRY and PHP) and every number above come from `data/samples.json`; `CLAIMS.md` says how to
check each one.

## Run it

```bash
npm ci && npm run build && npm start      # http://localhost:3000, the three samples work without a key
npm test                                   # 345 tests, no network
```

To check any wallet, add a CoinGecko API key: copy `.env.example` to `.env.local` and set `COINGECKO_API_KEY`
(server only; it never reaches the browser). `node --env-file=.env.local scripts/build-derived.mjs` refreshes the
samples and the savings table.

![The answer on a desktop: the number, the strip to scale, the funnel, the swap and the holdings](docs/answer-desktop.png)

## How it works

```mermaid
flowchart LR
  W[Wallet address] --> B[Holdings and pool reserves]
  B --> S[Could sell for now]
  H[One year of daily prices] --> R[Joint replay to the due date]
  F[Dollar in your currency, day by day] --> R
  S --> R
  T[Local exchange rate] --> A[Answer: short by X or covered]
  R --> A
  A --> P[Jupiter swap SOL to USDC/EURC, signed in your wallet]
  P --> C[Check again: now covered]
```

1. **Wallet shows:** every holding at today's price, in your currency (any of the 44 fiat currencies CoinGecko
   quotes).
2. **Could sell for now:** each holding capped by what its pools can absorb. Selling value V into a pool with total
   reserve R returns V × (R/2) / (R/2 + V). The same rule applies to every token.
3. **Worst stretch:** the whole wallet is replayed over every window of the past 365 days that is as long as the time
   to the due date (7 to 30 days), with each token's daily price times the dollar's daily price in your currency. The
   worst window's change is applied to what you could sell for now. Tokens with under 30 days of prices count as
   zero. A day with no trades is never filled in; that token enters that window at its own worst change. The answer
   also counts how many of those windows would have left you short.
4. **Protect:** the smallest USDC (or EURC) amount whose swap makes the re-run replay reach the bill plus 2%, keeping
   0.02 SOL for fees. Jupiter quotes the exact output, builds the transaction, and your wallet signs and sends it.
5. **Come back weekly:** the check-in link keeps your inputs in the URL, a `.ics` file adds a weekly reminder, and
   "since your last check" is stored only in your browser.

## How the CoinGecko API is used

| Endpoint | What it drives |
|---|---|
| `/onchain/wallets/{address}/balances` | Holdings, prices and pool reserves of the checked wallet |
| `/onchain/simple/networks/solana/token_price/{mints}` | Live prices and reserves of the sample holdings |
| `/coins/{id}/market_chart` (365 days, daily) | Price history of listed tokens |
| `/onchain/networks/solana/tokens/{mint}/ohlcv/day` | Price history of tokens CoinGecko does not list (GeckoTerminal) |
| `/coins/usd-coin/market_chart?vs_currency={fiat}` | The dollar's daily path in your currency (1 and 3 years) |
| `/coins/tether/tickers`, `/coins/usd-coin/tickers` | Local exchange rates (Bitso, Binance, BtcTurk, Coins.ph, Indodax, ...) |
| `/simple/price` | The reference rate the local rate is compared with |
| `/coins/pax-gold/market_chart` (3 years) | The gold row of the savings table |

Two of these are only on CoinGecko's Analyst plan and above: wallet token balances (every holding with its
CoinGecko id, price and pool reserve in one call) and token OHLCV by address (a year of daily prices for tokens
CoinGecko does not list, from their GeckoTerminal pools). Without them, unlisted long-tail tokens would have no
history to replay. The history in your currency is CoinGecko's too: USDC's daily price in each of the 44 fiat
currencies it quotes, so the replay moves your tokens and your currency on the same dates.

Price histories are fetched once per coin per day, prices and exchange rates every 5 minutes, balances every 60
seconds, so a repeat check the same day costs only a few calls. One server instance never sends more than 120 calls a
minute.

## How Solana is used

- **Wallet:** connects any wallet-standard wallet (Phantom, Solflare) read-only, or takes a pasted address.
  On a phone without a wallet, "Open in Phantom" and "Open in Solflare" reopen the page in the wallet's browser.
- **Token accounts:** the check reads the wallet's token accounts from Solana (`getTokenAccountsByOwner`, both
  token programs). A frozen account or a Token-2022 token marked non-transferable stays in "Wallet shows" but counts
  as zero, because it cannot be sold to pay the bill.
- **Swap:** the server asks Jupiter for an exact-output SOL to USDC/EURC quote, checks the mints, mode, amount,
  slippage (0.5%) and that there is no platform fee, and returns the unsigned transaction. The wallet signs and sends
  it (`solana:signAndSendTransaction`). The app follows the signature on Solana (`getSignatureStatuses`), re-reads the
  balances and shows "Now covered" with the Solscan link.
- **Blink:** `/api/actions/protect` is a Solana Action (with `actions.json`) that builds the same swap from a currency
  and an amount.

## What the listing asks for, and where it is

| Listing item | Where |
|---|---|
| Track and listing idea | Consumer. Closest to the listing's "weekly wallet digest": connect a wallet and come back weekly, in plain words; instead of PnL, the note answers one question: will this wallet still pay my bill |
| Usefulness: a real problem for a specific user | People paid in crypto who pay rent or tuition in pesos, lira or naira; the answer is the first thing on screen |
| CoinGecko data at work | Every number on the answer comes from the endpoints above |
| Runs end to end from the README | One command above; the samples need no key |
| Solana integration | Wallet connect, token accounts read on Solana (frozen tokens count as zero), Jupiter swap signed in the user's wallet, signature follow-up, Blink |
| Design and demo | One question per screen, the number first; 3-minute video |
| New to crypto, without help | Plain words, explained where they appear; one number first, details folded below it |
| README with setup, `.env.example`, CoinGecko and Solana sections, screenshots | This file, `.env.example`, `docs/`; every number checked in `CLAIMS.md` |
| Attribution | Footer of every page, the share card and the Blink |
| Built from 1 Dec | All of it was built on or after 2 Dec 2026 |

## What is real, and the limits

- Real: every own check reads live CoinGecko data; the swap is a mainnet Jupiter transaction that your wallet
  signs, and the app follows it on Solana and checks again.
- History, not a forecast. Not financial advice. The past year's worst stretch can be beaten.
- Cashing out USDC to pay the bill costs a fee at your exchange; Covered does not count it.
- USDC, EURC and PAXG issuers can freeze tokens.
- Pool reserves change by the minute, so "could sell for now" is an estimate; the swap quote is the real price.
- Only SOL is swapped. For other tokens the app says how much is left to cover and leaves selling to you.
- The Blink turns a local amount into USDC or EURC at the dollar or euro rate, assuming each coin is worth one dollar or euro (off by under 0.1% today).
- If Solana does not answer within 4 seconds, frozen tokens are not checked and the answer says so. Transfer fees
  and paused Token-2022 mints are not modelled.
- When CoinGecko is slow, a token whose prices do not load in time counts as zero for that check; checking again a minute later usually loads it.
- The three samples are made-up holdings priced live, not someone's wallet.

Data provided by CoinGecko. On-chain data provided by GeckoTerminal.
