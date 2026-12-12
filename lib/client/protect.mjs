// Client-side protect swap flow: quote fetch, freshness check, signing, tx polling, fresh balance check.
import { base64ToBytes, encodeBase58 } from '../ui/base58.mjs';
import {
  formatPriceImpact,
  formatProtectAfterLine,
  formatSol,
  formatTargetExplain,
  formatTokenAmount,
  formatHoldingAmount,
  atomicToDecimal,
} from '../ui/format.mjs';
import { SIGN_AND_SEND_FEATURE, SOLANA_MAINNET } from './wallet.mjs';
import { NETWORK_FEE_SOL } from '../engine/protect.mjs';
import { decimalToAtomic } from '../engine/value.mjs';
import { SOL } from '../currencies.mjs';

export const QUOTE_MAX_AGE_MS = 30_000;
export const TX_POLL_INTERVAL_MS = 2_000;
export const TX_POLL_TIMEOUT_MS = 60_000;
export const CHECK_POLL_INTERVAL_MS = 5_000;
export const CHECK_POLL_TIMEOUT_MS = 90_000;
// End-to-end deadlines: the browser waits longer than the server can take, so an answer the server finished is never
// cancelled on its way back. /api/protect fits its Jupiter quote and swap build inside 16 s
// (PROTECT_SERVER_BUDGET_MS in lib/server/protect-swap.mjs); /api/check fits every page of balances and each call after
// them inside 24 s (CHECK_SERVER_BUDGET_MS), leaving 8 s for the replay and the trip back; /api/tx asks Solana for up to
// 10 s.
export const PROTECT_REQUEST_TIMEOUT_MS = 22_000;
export const CHECK_REQUEST_TIMEOUT_MS = 32_000;
export const TX_REQUEST_TIMEOUT_MS = 14_000;

function requestSignal(signal, timeoutMs) {
  const ms = Math.max(1, Math.ceil(timeoutMs));
  // AbortSignal.any needs iOS 17.4+; older in-wallet browsers get the same deadline by hand.
  if (typeof AbortSignal.any === 'function' && typeof AbortSignal.timeout === 'function') {
    const timeout = AbortSignal.timeout(ms);
    return signal ? AbortSignal.any([signal, timeout]) : timeout;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); controller.abort(); }, { once: true });
  return controller.signal;
}

const defaultSleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) {
    reject(new Error('Aborted'));
    return;
  }
  const timer = setTimeout(resolve, ms);
  if (signal) {
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new Error('Aborted'));
    }, { once: true });
  }
});

/** Plain-word quote description shown before wallet signing. */
export function formatQuoteSummary(quote, targetSymbol, answer = null) {
  const symbol = answer?.protect?.fromSymbol || 'SOL';
  const isSol = answer?.protect?.fromMint ? answer.protect.fromMint === SOL.mint : symbol === 'SOL';
  const solIn = isSol ? formatSol(quote.solIn) : formatHoldingAmount(quote.inputIn);
  const solMax = isSol ? formatSol(quote.solMax) : formatHoldingAmount(quote.inputMax);
  const out = formatTokenAmount(Number(quote.outAmount), targetSymbol);
  const impact = formatPriceImpact(quote.priceImpactPct);
  const base = `Swaps about ${solIn} ${symbol} (at most ${solMax}) for ${out} ${targetSymbol}, ${formatTargetExplain(targetSymbol)}. Price moves ${impact} because of your swap. Network fee: a few cents, plus about 0.002 SOL the first time this wallet holds ${targetSymbol}.`;
  const afterLine = answer ? formatProtectAfterLine(answer) : '';
  return afterLine ? `${base} ${afterLine}` : base;
}

/** True when a fetched quote is older than 30 seconds and must be refreshed before signing. */
export function isQuoteStale(quotedAt, nowMs = Date.now()) {
  return !Number.isFinite(quotedAt) || nowMs - quotedAt > QUOTE_MAX_AGE_MS;
}

/** A refresh can use the current approval only when it buys the same amount for no more source tokens. */
export function canApproveRefreshedQuote(previous, next) {
  const out = Number(previous?.outAmount);
  if (previous?.inputMint || next?.inputMint) {
    return previous?.inputMint === next?.inputMint && Number.isFinite(out) && out > 0 && out === Number(next?.outAmount)
      && typeof previous?.inputMaxAtomic === 'string' && /^[1-9]\d*$/.test(previous.inputMaxAtomic)
      && typeof next?.inputMaxAtomic === 'string' && /^[1-9]\d*$/.test(next.inputMaxAtomic)
      && BigInt(next.inputMaxAtomic) <= BigInt(previous.inputMaxAtomic);
  }
  return Number.isFinite(out) && out > 0 && out === Number(next?.outAmount)
    && Number.isFinite(previous?.solMax) && previous.solMax > 0
    && Number.isFinite(next?.solMax) && next.solMax > 0 && next.solMax <= previous.solMax;
}

/** Request an ExactOut swap quote and unsigned transaction from /api/protect. */
export async function fetchProtectQuote(
  { account, currency, outAmountAtomic, maxSol, inputMint, inputLimit, inputDecimals },
  { fetchImpl = (...args) => fetch(...args), now = () => Date.now(), signal, timeoutMs = PROTECT_REQUEST_TIMEOUT_MS } = {},
) {
  const res = await fetchImpl('/api/protect', {
    method: 'POST',
    signal: requestSignal(signal, timeoutMs),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account, currency, outAmountAtomic, ...(inputMint ? { inputMint, inputLimit: String(decimalToAtomic(inputLimit, inputDecimals)) } : {}) }),
  });
  let body;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    throw new Error(body?.message || 'Could not build this swap right now. Please try again.');
  }
  if (!body?.transaction) {
    throw new Error('Could not build this swap right now. Please try again.');
  }
  if (inputMint && inputMint !== SOL.mint) {
    const limit = decimalToAtomic(inputLimit, inputDecimals);
    if (body.inputMint !== inputMint || typeof body.inputMaxAtomic !== 'string' || typeof body.inputAmountAtomic !== 'string'
      || !/^[1-9]\d*$/.test(body.inputMaxAtomic) || !/^[1-9]\d*$/.test(body.inputAmountAtomic)
      || limit === null || BigInt(body.inputMaxAtomic) > limit || BigInt(body.inputAmountAtomic) > BigInt(body.inputMaxAtomic)) {
      throw new Error('The price moved; check again.');
    }
    body.inputIn = Number(atomicToDecimal(body.inputAmountAtomic, inputDecimals));
    body.inputMax = Number(atomicToDecimal(body.inputMaxAtomic, inputDecimals));
  }
  if (maxSol !== undefined && (!Number.isFinite(maxSol) || !Number.isFinite(body.solMax) || body.solMax <= 0 || body.solMax + NETWORK_FEE_SOL > maxSol + 1e-12)) {
    throw new Error('The live swap needs more SOL than this check allowed. Re-check your wallet before swapping.');
  }
  return { quote: body, quotedAt: now() };
}

/** Send unsigned base64 transaction bytes to the wallet and return base58 signature. */
export async function signAndSendSwap({ wallet, account, transactionBase64 }) {
  const feature = wallet?.features?.[SIGN_AND_SEND_FEATURE];
  if (typeof feature?.signAndSendTransaction !== 'function') {
    throw new Error('This wallet cannot sign Solana transactions.');
  }
  const txBytes = base64ToBytes(transactionBase64);
  const outputs = await feature.signAndSendTransaction({
    account,
    transaction: txBytes,
    chain: SOLANA_MAINNET,
  });
  const sigBytes = outputs?.[0]?.signature;
  if (!(sigBytes instanceof Uint8Array) || sigBytes.length === 0) {
    throw new Error('Wallet did not return a transaction signature.');
  }
  return encodeBase58(sigBytes);
}

/** Poll GET /api/tx?sig= until confirmed, failed, or 60 s timeout. */
export async function pollTxConfirmation(
  signature,
  {
    fetchImpl = (...args) => fetch(...args),
    sleep = defaultSleep,
    now = () => Date.now(),
    intervalMs = TX_POLL_INTERVAL_MS,
    timeoutMs = TX_POLL_TIMEOUT_MS,
    signal,
  } = {},
) {
  const deadline = now() + timeoutMs;
  while (true) {
    if (signal?.aborted) return { confirmed: false, failed: false, timedOut: false, aborted: true };
    try {
      const res = await fetchImpl(`/api/tx?sig=${encodeURIComponent(signature)}`, {
        cache: 'no-store', signal: requestSignal(signal, Math.min(TX_REQUEST_TIMEOUT_MS, deadline - now())),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.failed) {
          return {
            confirmed: false,
            failed: true,
            timedOut: false,
            message: data.message || 'This swap did not go through on Solana. Nothing was swapped.',
          };
        }
        if (data?.confirmed) {
          return { confirmed: true, failed: false, timedOut: false, status: data.status };
        }
      }
    } catch {
      // Transient fetch hiccup: retry until deadline.
    }
    if (now() >= deadline) {
      return { confirmed: false, failed: false, timedOut: true };
    }
    try {
      await sleep(Math.min(intervalMs, Math.max(0, deadline - now())), signal);
    } catch {
      return { confirmed: false, failed: false, timedOut: false, aborted: true };
    }
  }
}

/** Ask GET /api/tx?sig= once: { confirmed, failed, message? }. Throws when Solana cannot be reached. */
export async function fetchTxStatus(signature, { fetchImpl = (...args) => fetch(...args), signal, timeoutMs = TX_REQUEST_TIMEOUT_MS } = {}) {
  const res = await fetchImpl(`/api/tx?sig=${encodeURIComponent(signature)}`, { cache: 'no-store', signal: requestSignal(signal, timeoutMs) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.message || 'Could not check Solana right now. Please try again.');
  if (data.failed) return { confirmed: false, failed: true, message: data.message || 'This swap did not go through on Solana. Nothing was swapped.' };
  return { confirmed: data.confirmed === true, failed: false, status: data.status };
}

/** Extract current balance of the target token (USDC or EURC) from an answer object. */
export function getTargetBalance(answer, targetMint) {
  const row = (answer?.holdings || []).find(h => h.mint === targetMint);
  const n = Number(row?.amount);
  return Number.isFinite(n) ? n : 0;
}

/** Fetch one fresh wallet check from GET /api/check?c=&b=&d=&w=&fresh=1. */
export async function fetchFreshCheck(
  { currency, bill, dueDate, wallet, exchangeFeePct },
  { fetchImpl = (...args) => fetch(...args), signal, timeoutMs = CHECK_REQUEST_TIMEOUT_MS } = {},
) {
  const params = new URLSearchParams({
    c: String(currency),
    b: String(bill),
    d: String(dueDate),
    w: String(wallet),
    fresh: '1',
  });
  if (exchangeFeePct > 0) params.set('x', String(exchangeFeePct));
  const res = await fetchImpl(`/api/check?${params.toString()}`, { cache: 'no-store', signal: requestSignal(signal, timeoutMs) });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(body?.message || 'Prices are not loading right now. Try again in a minute.');
  }
  return body;
}

/** Poll GET /api/check?...&fresh=1 every 5 s up to 90 s until target balance grows; each request ends inside the 90 s. */
export async function pollBalanceUpdate(
  { checkParams, targetMint, previousBalance },
  {
    fetchImpl = (...args) => fetch(...args),
    sleep = defaultSleep,
    now = () => Date.now(),
    intervalMs = CHECK_POLL_INTERVAL_MS,
    timeoutMs = CHECK_POLL_TIMEOUT_MS,
    signal,
  } = {},
) {
  const deadline = now() + timeoutMs;
  let lastAnswer = null;
  while (true) {
    if (signal?.aborted) return { updated: false, timedOut: false, aborted: true, lastAnswer };
    try {
      const next = await fetchFreshCheck(checkParams, { fetchImpl, signal, timeoutMs: Math.min(CHECK_REQUEST_TIMEOUT_MS, deadline - now()) });
      lastAnswer = next;
      const nextBal = getTargetBalance(next, targetMint);
      if (nextBal > previousBalance + 1e-6) {
        return { updated: true, timedOut: false, answer: next };
      }
    } catch {
      // Retry until deadline.
    }
    if (now() >= deadline) {
      return { updated: false, timedOut: true, lastAnswer };
    }
    try {
      await sleep(Math.min(intervalMs, Math.max(0, deadline - now())), signal);
    } catch {
      return { updated: false, timedOut: false, aborted: true, lastAnswer };
    }
  }
}
