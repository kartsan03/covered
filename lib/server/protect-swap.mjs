// Server-only swap builder, Solana Action (Blink), tx status, and check JSON route handlers.
// Node-only import prevents this module from entering any browser bundle.
import { Buffer } from 'node:buffer';
import { CURRENCIES, TARGETS, SOL, currency as lookupCurrency } from '../currencies.mjs';
import { CheckError, getRate, runCheck } from './check.mjs';
import { MAX_TARGET_UNITS as PROTECT_MAX_TARGET_UNITS } from '../engine/protect.mjs';
import { actionJson, actionOptions } from './action-headers.mjs';
import { isPublicKey, isSignature } from '../ui/base58.mjs';
import { atomicToDecimal, formatMoney, formatSol, formatTargetExplain, formatTokenAmount } from '../ui/format.mjs';
import { errorCodeToField, validateCheckParams } from '../ui/check-input.mjs';
import { JUPITER_BASE, jupiterHeaders } from './jupiter.mjs';

export { isPublicKey, isSignature };

export { JUPITER_BASE };
export const DEFAULT_RPC_URL = 'https://api.mainnet-beta.solana.com';
export const MAX_TARGET_UNITS = BigInt(PROTECT_MAX_TARGET_UNITS);
export const SLIPPAGE_BPS = 50;
// One deadline for building a swap: the Jupiter quote and the swap build share 16 s, each call capped at 10 s. The
// browser waits 22 s (PROTECT_REQUEST_TIMEOUT_MS in lib/client/protect.mjs), so a build that finishes reaches it.
export const PROTECT_SERVER_BUDGET_MS = 16_000;
export const JUPITER_CALL_TIMEOUT_MS = 10_000;
// One deadline for a check, fresh or not: every page of balances and each CoinGecko, Solana and Jupiter call after them
// share 24 s. The browser waits 32 s (CHECK_REQUEST_TIMEOUT_MS in lib/client/protect.mjs), so an answer the server
// finishes always reaches it; a check that runs out of budget answers 503 at once and the browser polls again.
export const CHECK_SERVER_BUDGET_MS = 24_000;

const ATOMIC_RE = /^[1-9]\d*$/;
const ACTION_AMOUNT_RE = /^(?:[1-9]\d*(?:\.\d{1,6})?|0\.\d*[1-9]\d*)$/;

/** Validate positive integer atomic string within [1, 10_000 * 10^decimals]. */
export function validateOutAmountAtomic(raw, target) {
  if (typeof raw !== 'string' || !ATOMIC_RE.test(raw)) return null;
  let value;
  try {
    value = BigInt(raw);
  } catch {
    return null;
  }
  const maxAtomic = MAX_TARGET_UNITS * (10n ** BigInt(target.decimals));
  if (value < 1n || value > maxAtomic) return null;
  return value;
}

/** Parse a local-currency amount for the Blink POST route. */
export function parseActionAmount(raw) {
  const str = typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : raw;
  if (typeof str !== 'string' || str.length > 20 || !ACTION_AMOUNT_RE.test(str)) return null;
  const num = Number(str);
  if (!Number.isFinite(num) || num <= 0 || num > 1e12) return null;
  return { raw: str, value: num };
}

/** Convert decimal string with up to `decimals` fractional digits exactly into BigInt atomic units. */
function decimalStringToAtomic(raw, decimals) {
  const [whole, frac = ''] = raw.split('.');
  const padded = frac.slice(0, decimals).padEnd(decimals, '0');
  return BigInt(whole) * (10n ** BigInt(decimals)) + BigInt(padded || '0');
}

function isCanonicalBase64(value) {
  if (typeof value !== 'string' || value.length === 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  try {
    return Buffer.from(value, 'base64').toString('base64') === value;
  } catch {
    return false;
  }
}

function parsePriceImpactPct(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  // Jupiter returns priceImpactPct as a decimal fraction (e.g. "0.0001" = 0.01%).
  return Number((Math.abs(n) * 100).toFixed(4));
}

function noStoreJson(payload, status = 200) {
  return Response.json(payload, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * Quote and build an ExactOut source -> target (USDC or EURC) swap on Jupiter.
 * Fetch is injectable; every error message is authored here and never echoes upstream text.
 */
export async function buildProtectSwap(
  { account, currency: currencyCode, outAmountAtomic, inputMint = SOL.mint, inputLimit },
  { fetchImpl = (...args) => fetch(...args), now = () => Date.now(), budgetMs = PROTECT_SERVER_BUDGET_MS } = {},
) {
  // Each Jupiter call gets what is left of the shared budget, at most JUPITER_CALL_TIMEOUT_MS.
  const deadline = now() + budgetMs;
  const callSignal = () => AbortSignal.timeout(Math.max(1, Math.min(JUPITER_CALL_TIMEOUT_MS, deadline - now())));
  if (!isPublicKey(account)) {
    return { ok: false, status: 400, message: 'Enter a valid Solana wallet public key.' };
  }
  const cur = lookupCurrency(currencyCode);
  if (!cur) {
    return { ok: false, status: 400, message: 'Choose a supported currency.' };
  }
  const target = TARGETS[cur.target];
  if (!target) {
    return { ok: false, status: 400, message: 'This currency does not have a swap target.' };
  }
  const atomic = validateOutAmountAtomic(outAmountAtomic, target);
  if (!isPublicKey(inputMint) || inputMint === target.mint) return { ok: false, status: 400, message: 'Choose a valid source token different from the target.' };
  if (inputLimit !== undefined && (typeof inputLimit !== 'string' || inputLimit.length > 100 || !ATOMIC_RE.test(inputLimit))) {
    return { ok: false, status: 400, message: 'Enter a valid maximum input amount.' };
  }
  if (atomic == null) {
    return { ok: false, status: 400, message: `Enter an amount up to 10,000 ${target.symbol}.` };
  }

  try {
    const params = new URLSearchParams({
      inputMint,
      outputMint: target.mint,
      amount: outAmountAtomic,
      swapMode: 'ExactOut',
      slippageBps: String(SLIPPAGE_BPS),
      restrictIntermediateTokens: 'true',
    });
    const quoteRes = await fetchImpl(`${JUPITER_BASE}/quote?${params.toString()}`, {
      cache: 'no-store',
      signal: callSignal(),
      headers: jupiterHeaders(),
    });
    if (!quoteRes.ok) {
      return { ok: false, status: 502, message: 'Jupiter could not quote this swap. Please try again.' };
    }
    const quote = await quoteRes.json();
    const validQuote = (
      quote && typeof quote === 'object' &&
      quote.inputMint === inputMint &&
      quote.outputMint === target.mint &&
      quote.swapMode === 'ExactOut' &&
      quote.outAmount === outAmountAtomic &&
      quote.slippageBps === SLIPPAGE_BPS &&
      quote.platformFee == null &&
      typeof quote.inAmount === 'string' && /^\d+$/.test(quote.inAmount) && BigInt(quote.inAmount) > 0n &&
      typeof quote.otherAmountThreshold === 'string' && /^\d+$/.test(quote.otherAmountThreshold) &&
      BigInt(quote.otherAmountThreshold) >= BigInt(quote.inAmount) &&
      BigInt(quote.otherAmountThreshold) <= (BigInt(quote.inAmount) * BigInt(10_000 + SLIPPAGE_BPS) + 9_999n) / 10_000n &&
      Array.isArray(quote.routePlan) && quote.routePlan.length > 0
    );
    if (!validQuote) {
      return { ok: false, status: 502, message: `Jupiter has no valid ${inputMint === SOL.mint ? 'SOL' : 'token'} to ${target.symbol} route right now. Please try again.` };
    }

    if (inputLimit !== undefined && BigInt(quote.otherAmountThreshold) > BigInt(inputLimit)) {
      return { ok: false, status: 409, message: 'The price moved; check again.' };
    }

    const solIn = Number(atomicToDecimal(quote.inAmount, SOL.decimals));
    const solMax = Number(atomicToDecimal(quote.otherAmountThreshold, SOL.decimals));
    const outAmount = atomicToDecimal(quote.outAmount, target.decimals);
    const priceImpactPct = parsePriceImpactPct(quote.priceImpactPct);

    if (deadline - now() <= 0) {
      return { ok: false, status: 504, message: 'Jupiter is slow right now. Please try again.' };
    }
    const swapRes = await fetchImpl(`${JUPITER_BASE}/swap`, {
      method: 'POST',
      cache: 'no-store',
      signal: callSignal(),
      headers: jupiterHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        quoteResponse: quote,
        userPublicKey: account,
        dynamicComputeUnitLimit: true,
        prioritizationFeeLamports: 'auto',
      }),
    });
    if (!swapRes.ok) {
      return { ok: false, status: 502, message: 'Jupiter could not build this swap. Please try again.' };
    }
    const swap = await swapRes.json();
    if (swap?.simulationError) {
      return {
        ok: false,
        status: 422,
        message: inputMint === SOL.mint ? `This wallet needs about ${formatSol(solMax)} SOL plus a little for fees.` : 'This wallet needs more source tokens or SOL for fees.',
      };
    }
    if (!isCanonicalBase64(swap?.swapTransaction)) {
      return { ok: false, status: 502, message: 'Jupiter did not return a valid transaction. Please try again.' };
    }

    return {
      ok: true,
      status: 200,
      currency: cur,
      target,
      data: {
        transaction: swap.swapTransaction,
        ...(inputMint === SOL.mint ? { solIn, solMax } : { inputMint, inputAmountAtomic: quote.inAmount, inputMaxAtomic: quote.otherAmountThreshold }),
        outAmount,
        priceImpactPct,
      },
    };
  } catch {
    return { ok: false, status: 502, message: 'The swap service is unavailable. Please try again.' };
  }
}

/** Route handler factory for POST /api/protect. */
export function createProtectRouteHandler({ fetchImpl = (...args) => fetch(...args) } = {}) {
  return {
    async POST(request) {
      let body;
      try {
        body = await request.json();
      } catch {
        return noStoreJson({ message: 'Send a JSON body with account, currency and outAmountAtomic.' }, 400);
      }
      if (!body || typeof body !== 'object') {
        return noStoreJson({ message: 'Send a JSON body with account, currency and outAmountAtomic.' }, 400);
      }
      const result = await buildProtectSwap(
        { account: body.account, currency: body.currency, outAmountAtomic: body.outAmountAtomic, inputMint: body.inputMint, inputLimit: body.inputLimit },
        { fetchImpl },
      );
      if (!result.ok) {
        return noStoreJson({ message: result.message }, result.status);
      }
      return noStoreJson(result.data, 200);
    },
  };
}

/** Route handler factory for Solana Action (Blink) /api/actions/protect. */
export function createProtectActionHandlers({
  fetchImpl = (...args) => fetch(...args),
  getRateImpl = (code, deps) => getRate(code, deps),
  getOrigin,
} = {}) {
  return {
    OPTIONS: actionOptions,
    async GET(request) {
      const origin = getOrigin ? getOrigin(request) : new URL(request.url).origin;
      const href = `${origin}/api/actions/protect`;
      return actionJson({
        type: 'action',
        icon: `${origin}/card`,
        title: 'Protect a bill in your currency',
        description: [
          'Swap SOL into USDC (a coin that tracks the US dollar) or EURC for EUR (a coin that tracks the euro) through Jupiter. Review and sign in your own wallet. No platform fee. Slippage tolerance: 0.5%.',
          'History, not a forecast. Not financial advice.',
          'Data provided by CoinGecko \u00b7 On-chain data provided by GeckoTerminal',
        ].join('\n'),
        label: 'Protect bill',
        links: {
          actions: [
            {
              type: 'transaction',
              label: 'Protect bill',
              href: `${href}?currency={currency}&amount={amount}`,
              parameters: [
                {
                  type: 'select',
                  name: 'currency',
                  label: 'Currency',
                  required: true,
                  options: CURRENCIES.map(c => ({
                    label: `${c.code} \u2014 ${c.name}`,
                    value: c.code,
                    ...(c.code === 'ARS' ? { selected: true } : {}),
                  })),
                },
                {
                  type: 'number',
                  name: 'amount',
                  label: 'Amount in your currency',
                  required: true,
                  min: 1,
                },
              ],
            },
          ],
        },
      });
    },
    async POST(request) {
      const url = new URL(request.url);
      if (url.searchParams.getAll('currency').length > 1 || url.searchParams.getAll('amount').length > 1) {
        return actionJson({ message: 'Provide one currency and one amount.' }, 400);
      }
      let body;
      try {
        body = await request.json();
      } catch {
        return actionJson({ message: 'Send a JSON body with your wallet account.' }, 400);
      }
      if (!isPublicKey(body?.account)) {
        return actionJson({ message: 'Enter a valid Solana wallet public key.' }, 400);
      }

      const rawCurrency = url.searchParams.get('currency') ?? body?.data?.currency;
      const cur = lookupCurrency(rawCurrency);
      if (!cur) {
        return actionJson({ message: 'Choose a supported currency.' }, 400);
      }
      const target = TARGETS[cur.target];

      const rawAmount = url.searchParams.get('amount') ?? body?.data?.amount;
      const amount = parseActionAmount(rawAmount);
      if (!amount) {
        return actionJson({ message: 'Enter an amount above 0 in your currency.' }, 400);
      }

      let outAtomic;
      if (target.symbol === 'EURC') {
        // EURC tracks the euro (~1 EUR = 1 EURC).
        outAtomic = decimalStringToAtomic(amount.raw, target.decimals);
      } else {
        let rate;
        try {
          rate = await getRateImpl(cur.code, { fetchImpl });
        } catch {
          return actionJson({ message: 'Prices are not loading right now. Try again in a minute.' }, 502);
        }
        const usdToLocal = Number(rate?.usdToLocal);
        if (!Number.isFinite(usdToLocal) || usdToLocal <= 0) {
          return actionJson({ message: 'Prices are not loading right now. Try again in a minute.' }, 502);
        }
        const targetUnits = amount.value / usdToLocal;
        const scaled = Math.round(targetUnits * (10 ** target.decimals));
        if (!Number.isFinite(scaled) || scaled < 1) {
          return actionJson({ message: 'Enter a larger amount to swap.' }, 400);
        }
        outAtomic = BigInt(scaled);
      }

      const maxAtomic = MAX_TARGET_UNITS * (10n ** BigInt(target.decimals));
      if (outAtomic < 1n) {
        return actionJson({ message: 'Enter a larger amount to swap.' }, 400);
      }
      if (outAtomic > maxAtomic) {
        return actionJson({ message: `That amount is above the 10,000 ${target.symbol} limit per swap.` }, 400);
      }

      const result = await buildProtectSwap(
        { account: body.account, currency: cur.code, outAmountAtomic: outAtomic.toString() },
        { fetchImpl },
      );
      if (!result.ok) {
        return actionJson({ message: result.message }, result.status);
      }

      const outDisplay = formatTokenAmount(Number(result.data.outAmount), target.symbol);
      const localDisplay = formatMoney(amount.value, cur.code);
      return actionJson({
        type: 'transaction',
        transaction: result.data.transaction,
        message: `Swap about ${formatSol(result.data.solIn)} SOL for about ${localDisplay} (${outDisplay} ${target.symbol}, ${formatTargetExplain(target.symbol)}). Review and sign in your wallet.`,
      });
    },
  };
}

/** Route handler factory for GET /api/tx?sig= (Solana getSignatureStatuses). */
export function createTxStatusHandler({
  fetchImpl = (...args) => fetch(...args),
  getRpcUrl = () => process.env.SOLANA_RPC_URL?.trim() || DEFAULT_RPC_URL,
} = {}) {
  return {
    async GET(request) {
      const url = new URL(request.url);
      if (url.searchParams.getAll('sig').length > 1) {
        return noStoreJson({ message: 'Invalid transaction signature.' }, 400);
      }
      const sig = url.searchParams.get('sig') || '';
      if (!isSignature(sig)) {
        return noStoreJson({ message: 'Invalid transaction signature.' }, 400);
      }
      try {
        const rpcUrl = getRpcUrl() || DEFAULT_RPC_URL;
        const res = await fetchImpl(rpcUrl, {
          method: 'POST',
          cache: 'no-store',
          signal: AbortSignal.timeout(10_000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'getSignatureStatuses',
            params: [[sig], { searchTransactionHistory: true }],
          }),
        });
        if (!res.ok) {
          return noStoreJson({ message: 'Could not check Solana right now. Please try again.' }, 502);
        }
        const json = await res.json();
        if (json?.error || !Array.isArray(json?.result?.value)) {
          return noStoreJson({ message: 'Could not check Solana right now. Please try again.' }, 502);
        }
        const info = json.result.value[0];
        if (!info) {
          return noStoreJson({ status: 'pending', confirmed: false, failed: false });
        }
        if (info.err != null) {
          return noStoreJson({
            status: 'failed',
            confirmed: false,
            failed: true,
            message: 'This swap did not go through on Solana. Nothing was swapped.',
          });
        }
        const status = info.confirmationStatus || 'processed';
        const confirmed = status === 'confirmed' || status === 'finalized';
        return noStoreJson({ status, confirmed, failed: false });
      } catch {
        return noStoreJson({ message: 'Could not check Solana right now. Please try again.' }, 502);
      }
    },
  };
}

/** Route handler factory for GET /api/check?c=&b=&d=&w=&fresh=1. */
export function createCheckRouteHandler({
  runCheckImpl = (input, options) => runCheck(input, { includeStretchValues: true, ...options }),
  now = () => Date.now(),
  budgetMs = CHECK_SERVER_BUDGET_MS,
} = {}) {
  return {
    async GET(request) {
      const url = new URL(request.url);
      const sp = url.searchParams;
      for (const k of ['c', 'b', 'd', 'w', 'x', 'fresh']) {
        if (sp.getAll(k).length > 1) {
          return noStoreJson({ code: 'DUPLICATE_PARAM', field: 'form', message: 'Invalid check parameters.' }, 400);
        }
      }
      const checked = validateCheckParams(
        { c: sp.get('c'), b: sp.get('b'), d: sp.get('d'), w: sp.get('w'), x: sp.get('x') },
        { now, requireWallet: true },
      );
      if (!checked.ok) {
        return noStoreJson({ code: checked.code, field: checked.field, message: checked.message }, 400);
      }
      const freshParam = sp.get('fresh');
      const fresh = freshParam === '1' || freshParam === 'true';
      try {
        const answer = await runCheckImpl({ ...checked.input, fresh }, { budgetMs });
        return noStoreJson(answer, 200);
      } catch (err) {
        if (err instanceof CheckError || err?.name === 'CheckError') {
          const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 400;
          return noStoreJson({
            code: err.code || 'CHECK_ERROR',
            field: errorCodeToField(err.code),
            message: err.message || 'Check your inputs and try again.',
          }, status);
        }
        return noStoreJson({ message: 'Prices are not loading right now. Try again in a minute.' }, 502);
      }
    },
  };
}
