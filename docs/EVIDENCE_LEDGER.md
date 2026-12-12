# Evidence ledger

Every claim Covered makes about its own track record, where the evidence is, the commit that pins it, and the command
that checks it. Each commit below is the last one that changed that piece of evidence, so `git show <commit>:<path>`
gives the exact file the claim rests on. All checks were rerun on 7 Dec 2026 on top of commit `438c70c`.

| # | Claim | Evidence | Pinned at | Check it |
|---|---|---|---|---|
| 1 | One real Protect swap ran on Solana mainnet: 0.25 SOL became 0.0745 SOL + 9.95 EURC, and the wallet went from EUR 4.26 short to covered | [SWAP-PROOF.md](SWAP-PROOF.md), `data/swap-proof/` | `498cd01` (proof and chain-built answers), app code `9d821ed`, swap script `19f5a11` | `node scripts/swap-proof.mjs <signature>` (reads Solana), `node scripts/recheck.mjs --data data/swap-proof --sample before --sample after` (offline) |
| 2 | A 35.5-second-old quote is refused before signing (the limit is 30 s) | [SWAP-PROOF.md](SWAP-PROOF.md#a-quote-that-was-too-old-refused), `lib/client/protect.mjs` (`QUOTE_MAX_AGE_MS`), `lib/server/swap-proof.mjs` (`STALE_QUOTE`) | `498cd01` (the run), `56fc29a` (the rule in the client) | `npm test` |
| 3 | Holding 1.5 times the bill, 40 of 79 real wallets would have come up short in January 2026; the SOL-only rule marks all 79 | `data/headline.json`, `data/recheck.json` | `bda59af` (headline), `e6f41ba` (recheck file) | `node scripts/recheck.mjs --cohort` (offline) |
| 3b | Holding 1.5 times the bill, 3,722 of 4,778 real wallets would have come up short if the past year's worst 21 days came back (measured 9 Dec 2026; the run asked for 5,000 wallets and ran out of candidates after 50,563 of its 65,000 data requests) | `data/cohort.json` | the commit that brings in the 4,778-wallet cohort | `node -e "const c=require('./data/cohort.json');console.log(c._meta,c.USD)"`, `npm test` (README, home page and /method read it) |
| 4 | The share card never carries a wallet address | `app/card/route.js`, `lib/ui/card-query.mjs`, `test/ui-ical-card-security.test.mjs` | the commit that adds this ledger | `npm test` |
| 5 | The app builds and its whole offline suite passes | `test/*.test.mjs` | the commit that adds this ledger | `npm test`, `npm run build` |

## 1. The mainnet swap

| | |
|---|---|
| Transaction | [`3PPYKW3ZyA2kG6XVTnXnSdCk27ZEXPbV24UvCSwLNCHGZAsM4mVm74vD4hSQHg7sGHiqr2i84RZihfqF6Y1GC7Uk`](https://solscan.io/tx/3PPYKW3ZyA2kG6XVTnXnSdCk27ZEXPbV24UvCSwLNCHGZAsM4mVm74vD4hSQHg7sGHiqr2i84RZihfqF6Y1GC7Uk) |
| Finalized | slot 478,283,730, 6 Dec 2026, routed by Jupiter |
| Balance delta, read back from Solana | 0.25 SOL → 0.074529664 SOL + 9.95 EURC. The SOL drop (0.175470336) is the 0.173973057 SOL swapped, plus the 0.000008839 SOL network fee and the 0.00148844 SOL deposit for the new EURC account |
| Answer before | EUR 4.26 short of a EUR 12 bill due 27 Dec 2026; short in 66 of the past year's 344 stretches of 21 days |
| Answer after | Covered, EUR 0.21 to spare; short in none of the 344 |

The two answers in `data/swap-proof/` were built from the balances Solana recorded just before and just after the
transaction, not from the app's own report. `node scripts/swap-proof.mjs` reads the transaction from a public Solana RPC
and prints the slot, the tokens sold and received, the fee and the deposit; it sends nothing. The proof card on the
answer page re-reads the same transaction through `/api/swap-proof` and switches its replay to "after" only when both
balance sets equal the ones the answers were built from (`test/swap-proof-route.test.mjs`).

Rerun offline on 7 Dec 2026, with no key:

```text
$ node scripts/recheck.mjs --data data/swap-proof --sample before --sample after
Summary: 32 checks passed, 0 failed, 2 skipped; published arithmetic only (no key); OK
```

The 2 skips are the "after the swap" replay, which for this proof is the "after" answer itself.

## 2. The stale quote, refused

On the same wallet, a second swap was quoted at 18:36:25 UTC (about 0.0406 SOL for 2.32 EURC), held for 35.5 seconds,
and refused: a quote older than 30 seconds is never sent. The wallet's history still shows only the funding transfer
and the swap above. The rule is deterministic and runs with no wallet and no network in the test suite:

- `test/ui-usability.test.mjs`: "swap proof card: the stale-quote button runs the app own 30-second rule and is refused
  before signing" (the 35.5-second quote is refused, nothing is signed or sent).
- `test/ui-protect-flow.test.mjs`: "changed output or a failed stale-quote refresh never sends a swap" and "a worse
  refreshed quote stops for review and the second approval sends the new transaction".

## 3. The 365-day backtest headline

From `data/headline.json` (read on 5 Dec 2026, Jupiter quotes at full size) and `data/recheck.json` (each anonymous
wallet's token mix and January result, no addresses):

| Holding, times the bill | Every token falls like SOL (−44.9%) | Covered: each token replayed on the same dates |
|---|---|---|
| 2 | 0 of 79 | 2 of 79 |
| 1.5 | 79 of 79 | 40 of 79 |
| 1.25 | 79 of 79 | 54 of 79 |

The SOL-only column is arithmetic: at 1.5 times the bill, a 44.9% fall leaves 1.5 × 0.551 ≈ 0.83 of the bill, so every
wallet is marked short. Replaying each token on the same dates finds 40, because the other 39 held enough tokens that
fell less than SOL. SOL's own fall was 89.9% of the 40 wallets' loss. Counted with stand-in prices, all 108 wallets give
11, 61 and 80. The README's first section has the selection rules.

Rerun offline on 7 Dec 2026, with no key:

```text
$ node scripts/recheck.mjs --cohort
cohort: headline set (real prices in January) short at 2 times the bill: OK (2 of 79; 2 published)
cohort: headline set (real prices in January) short at 1.5 times the bill: OK (40 of 79; 40 published)
cohort: headline set (real prices in January) short at 1.25 times the bill: OK (54 of 79; 54 published)
Summary: 61 checks passed, 0 failed, 0 skipped; published arithmetic only (no key); OK
```

With `COINGECKO_PRO_API_KEY` or `COINGECKO_DEMO_API_KEY` set, the same command refetches every price series and
recomputes all of it.

## 4. The share card holds no wallet address

`/card` draws a 1200×630 PNG from the bill, the due date, the amounts and the stretch counts only.
`parseCardQuery` drops every other parameter, and `buildCardPath` never adds one. The test "/card uses the sky
palette and bill-card frame, credits CoinGecko, and leaks no wallet address" (`test/ui-ical-card-security.test.mjs`) sends three
real-looking addresses as `w`, `wallet`, `address`, `owner` and `pubkey` and checks that:

- the parsed card is identical with and without them;
- the card's markup contains none of them, and nothing address-shaped;
- the PNG bytes are identical with and without them.

`test/ui-usability.test.mjs` checks that the answer's "Share card" and "Download card" links carry no wallet either.

## 5. Build and test

```text
$ npm test
# tests 544
# pass 544
# fail 0
# skipped 0

$ npm run build
(exit 0, no errors)
```

History, not a forecast. Not financial advice.
