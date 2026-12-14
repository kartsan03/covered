# One real protect swap, end to end

On 6 Dec 2026 I ran Covered's Protect swap once with real money on Solana mainnet, on a new wallet made only for this
proof. The bill was EUR 12, due in 21 days. Before the swap the wallet came up EUR 4.26 short if the past year's worst
21 days came back. Then it swapped about 0.174 SOL for 9.95 EURC through Jupiter. After that, the same 21 days leave
EUR 12.21, and the bill is covered.

| | |
|---|---|
| Wallet (made for this proof, used for nothing else) | [`BiwemDUkLiieHqqyKJDsmsRyt8x4JeLs1TDNf9JEDFfh`](https://solscan.io/account/BiwemDUkLiieHqqyKJDsmsRyt8x4JeLs1TDNf9JEDFfh), funded with 0.25 SOL at 18:30 UTC ([`5nwcr45v…`](https://solscan.io/tx/5nwcr45v7MfwWmfcLDktSUZ3dEswGVskuwXwcDmcMptpCBZCZiUHLfsCB1c5vomECcJA7Ui3moyJtYwBzRVNUQAv)) |
| Bill | EUR 12, due 27 Dec 2026 (21 days) |
| Before (check at 18:31:47 UTC) | **EUR 4.26 short**: the worst 21 days of the past year (16 Jan to 6 Feb 2026) would leave EUR 7.74 of this wallet |
| What the answer offered | Swap about 0.1752 SOL (at most 0.1769) for 9.95 EURC, keeping at least 0.02 SOL for fees |
| Quote | 18:31:48.829 UTC: about 0.173973 SOL (at most 0.174843) for 9.95 EURC, exact output, price moved 0.0261% |
| Sent | 18:31:49.283 UTC, 0.45 s after the quote, on the first try (no retry) |
| Transaction | [`3PPYKW3ZyA2kG6XVTnXnSdCk27ZEXPbV24UvCSwLNCHGZAsM4mVm74vD4hSQHg7sGHiqr2i84RZihfqF6Y1GC7Uk`](https://solscan.io/tx/3PPYKW3ZyA2kG6XVTnXnSdCk27ZEXPbV24UvCSwLNCHGZAsM4mVm74vD4hSQHg7sGHiqr2i84RZihfqF6Y1GC7Uk), finalized in slot 478283730 |
| Balances | Before: 0.25 SOL. After: 0.074529664 SOL and 9.95 EURC |
| Cost | 0.000008839 SOL network fee, plus a 0.00148844 SOL deposit for the wallet's new EURC account (returned if that account is closed). Covered takes no fee |
| After (fresh check at 18:32:13 UTC) | **Covered**: the same worst 21 days would leave EUR 12.21, EUR 0.21 above the bill (the answer had estimated EUR 12.24 before the swap) |

The chain adds up: the wallet's SOL fell by 0.175470336, which is the 0.173973057 SOL the quote swapped plus the
network fee and the deposit, and 9.95 EURC arrived.

## How it was signed

A throwaway key held by the build script signed this swap, through the app's own route.
[scripts/swap-run.mjs](../scripts/swap-run.mjs) reads the key from a file in place of a browser wallet. It runs the same
client code as the Protect button ([lib/client/protect.mjs](../lib/client/protect.mjs)) against the app's own server
routes: a fresh `/api/check`, then `/api/protect` for the unsigned Jupiter transaction (with the same SOL ceiling),
then `/api/tx` until Solana confirmed, then fresh checks until the EURC showed. The server was a production build
(`next build`, `next start`) of this repo's app as of commit 9d821ed, on my machine (the app is unchanged in 19f5a11,
where the swap script came in). Nobody clicked the button in a browser for
this swap. The key never left that machine and is not in the repo. Before sending, the script signed the swap and had
Solana simulate it. Nothing was sent until that dry run passed.

The answer after the swap comes from a fresh check of the balances Solana confirmed, never from the quote.

## A quote that was too old, refused

The app never signs a quote older than 30 seconds. The Protect button fetches a fresh one first and asks again if the
price moved. To show this on the same wallet, I asked for a second swap at 18:36:25 UTC with the bill at EUR 13 (EUR
0.78 short after the first swap). The app quoted about 0.0406 SOL for 2.32 EURC, and Solana's simulation of the signed
transaction passed. I held it for 35.5 seconds. The script then refused to send it: "a quote older than 30 seconds is
never sent". The wallet's history still shows two transactions: the funding and the swap above.

The tests run the same rule in the app's own Protect flow with no wallet and no network
([test/ui-protect-flow.test.mjs](../test/ui-protect-flow.test.mjs)). "changed output or a failed stale-quote refresh
never sends a swap" checks that nothing is sent when the fresh quote buys a different amount or cannot be fetched. "a worse refreshed
quote stops for review and the second approval sends the new transaction" checks that a higher price is shown before
anything is signed.

## Check it yourself

Both checks below need no key and nothing to install. The first reads the swap from Solana. The second reruns both
answers in the second implementation of the method:

```sh
node scripts/swap-proof.mjs 3PPYKW3ZyA2kG6XVTnXnSdCk27ZEXPbV24UvCSwLNCHGZAsM4mVm74vD4hSQHg7sGHiqr2i84RZihfqF6Y1GC7Uk
node scripts/recheck.mjs --data data/swap-proof --sample before --sample after
```

`data/swap-proof/` was built from the chain, not from the app's report.
[scripts/build-swap-recheck.mjs](../scripts/build-swap-recheck.mjs) reads the finalized transaction and takes the
wallet's balances just before and just after it. It runs the check on each set with the same bill and due date, and
writes the answers in the published format (no wallet address). Built at 18:33:48 UTC, a minute and a half after the
swap, the answers were:
- Before: 0.25 SOL, EUR 4.28 short, short in 66 of the past year's 344 stretches of 21 days (overlapping 21-day windows spanning 4 separate calendar-disjoint stress episodes: Jan–Feb, Mar, May–Jun, Oct–Dec; at most 6 non-overlapping 21-day windows; historical replay counts, not forward odds).
- After: 0.074529664 SOL and 9.95 EURC, covered with EUR 12.22, short in none of the 344.

These differ from the app's own checks only by the price moves between those minutes.

`recheck.mjs` was written from a description of the method, without the app's code. Run without a key on 6 Dec 2026,
it passed 32 checks with 0 failures. The 2 skips are the "after the swap" replay, which here is its own answer. With a
CoinGecko key in front of the same command it refetches every price. With a Pro key (`COINGECKO_PRO_API_KEY`) it passed
44 checks with 0 failures, and all 344 stretches of both answers matched (largest gap 0.0000%). A free Demo key
(`COINGECKO_DEMO_API_KEY`) reaches back only 365 days, so it skips the oldest stretches and says how many.

History, not a forecast. Not financial advice.
