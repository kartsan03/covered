// Node-only dependency prevents this module from entering a browser bundle.
import { Buffer } from 'node:buffer';
import { actionJson, actionOptions } from './action-headers.mjs';

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const SOL_MINT = 'So11111111111111111111111111111111111111112';
export const AMOUNT_PATTERN = String.raw`^(?:(?:[1-9]\d?|[1-4]\d{2})(?:\.\d{1,6})?|500(?:\.0{1,6})?)$`;
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const JUPITER = 'https://lite-api.jup.ag/swap/v1';
const PRICE_TTL = 5 * 60_000;

/** Validate decoded byte length as well as alphabet (no Solana SDK required). */
export function isPublicKey(account) {
  if (typeof account !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(account)) return false;
  let number = 0n;
  for (const char of account) number = number * 58n + BigInt(BASE58.indexOf(char));
  const leadingZeros = account.match(/^1*/)[0].length;
  const byteLength = number === 0n ? 0 : Math.ceil(number.toString(16).length / 2);
  return byteLength + leadingZeros === 32;
}

/** Parse decimal USDC exactly into integer micro-USDC. */
export function parseAmount(raw) {
  if (typeof raw !== 'string' || !new RegExp(AMOUNT_PATTERN).test(raw)) return null;
  const [whole, fraction = ''] = raw.split('.');
  return { usd: Number(raw), micro: String(Number(whole) * 1_000_000 + Number(fraction.padEnd(6, '0'))) };
}

/**
 * Fetch, clock and request-time key lookup are injectable; tests never use the network.
 * Errors are deliberately authored here, never copied from upstream or logged.
 */
export function createBuySolHandlers({
  fetchImpl = (...args) => fetch(...args),
  getApiKey = () => process.env.COINGECKO_API_KEY,
  now = () => Date.now(),
} = {}) {
  let cachedPrice;

  async function currentPrice() {
    const key = getApiKey();
    if (!key) return null;
    if (cachedPrice?.key === key && cachedPrice.expires > now()) return cachedPrice.value;
    try {
      const response = await fetchImpl('https://pro-api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd', {
        headers: { 'x-cg-pro-api-key': key, accept: 'application/json' },
        cache: 'no-store', signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) return null;
      const value = (await response.json())?.solana?.usd;
      if (!Number.isFinite(value) || value <= 0) return null;
      cachedPrice = { key, value, expires: now() + PRICE_TTL };
      return value;
    } catch { return null; }
  }

  return {
    OPTIONS: actionOptions,
    async GET(request) {
      const origin = new URL(request.url).origin;
      const href = `${origin}/api/actions/buy-sol`;
      const price = await currentPrice();
      return actionJson({
        type: 'action',
        icon: `${origin}/card?w=10&m=12`,
        title: 'Buy SOL with USDC',
        description: [
          'Swap 1–500 USDC for SOL through Jupiter. Review and sign in your own wallet. You need USDC and a little SOL for network fees. No platform fee. Slippage tolerance: 0.5%.',
          price ? `SOL now: $${price.toFixed(2)}. Indicative price; your wallet shows the swap quote.` : '',
          'Data provided by CoinGecko',
        ].filter(Boolean).join('\n'),
        label: 'Buy SOL with USDC',
        links: { actions: [
          { type: 'transaction', label: 'Buy $10 of SOL', href: `${href}?amount=10` },
          { type: 'transaction', label: 'Buy $25 of SOL', href: `${href}?amount=25` },
          {
            type: 'transaction', label: 'Buy SOL', href: `${href}?amount={amount}`,
            parameters: [{
              name: 'amount', label: 'USDC amount (1–500)', type: 'number', required: true,
              pattern: AMOUNT_PATTERN, patternDescription: 'Enter 1–500 USDC, with up to 6 decimal places.',
              min: 1, max: 500,
            }],
          },
        ] },
      });
    },
    async POST(request) {
      const url = new URL(request.url);
      const amount = parseAmount(url.searchParams.get('amount') ?? '10');
      if (!amount || url.searchParams.getAll('amount').length > 1) {
        return actionJson({ message: 'Enter an amount from 1 to 500 USDC, with up to 6 decimal places.' }, 400);
      }
      let body;
      try { body = await request.json(); } catch {
        return actionJson({ message: 'Send a JSON body with your wallet account.' }, 400);
      }
      if (!isPublicKey(body?.account)) {
        return actionJson({ message: 'Enter a valid Solana wallet public key.' }, 400);
      }
      try {
        const params = new URLSearchParams({
          inputMint: USDC_MINT, outputMint: SOL_MINT, amount: amount.micro,
          swapMode: 'ExactIn', slippageBps: '50', restrictIntermediateTokens: 'true',
        });
        const response = await fetchImpl(`${JUPITER}/quote?${params}`, {
          cache: 'no-store', signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) return actionJson({ message: 'Jupiter could not quote this swap. Please try again.' }, 502);
        const quote = await response.json();
        if (quote.inputMint !== USDC_MINT || quote.outputMint !== SOL_MINT || quote.inAmount !== amount.micro ||
            quote.swapMode !== 'ExactIn' || quote.slippageBps !== 50 || quote.platformFee != null ||
            !/^\d+$/.test(quote.outAmount) || BigInt(quote.outAmount) <= 0n || !quote.routePlan?.length) {
          return actionJson({ message: 'Jupiter has no valid USDC to SOL route right now. Please try again.' }, 502);
        }
        const swapResponse = await fetchImpl(`${JUPITER}/swap`, {
          method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(10_000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            quoteResponse: quote, userPublicKey: body.account,
            dynamicComputeUnitLimit: true, prioritizationFeeLamports: 'auto',
          }),
        });
        if (!swapResponse.ok) return actionJson({ message: 'Jupiter could not build this swap. Please try again.' }, 502);
        const swap = await swapResponse.json();
        if (swap.simulationError) {
          return actionJson({ message: `This wallet needs at least $${amount.usd} of USDC and a little SOL for fees.` }, 422);
        }
        if (typeof swap.swapTransaction !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(swap.swapTransaction) ||
            Buffer.from(swap.swapTransaction, 'base64').toString('base64') !== swap.swapTransaction) {
          return actionJson({ message: 'Jupiter did not return a valid transaction. Please try again.' }, 502);
        }
        return actionJson({
          type: 'transaction', transaction: swap.swapTransaction,
          message: `Swap ${amount.usd} USDC for SOL through Jupiter. Review the quote and network fee in your wallet.`,
        });
      } catch {
        return actionJson({ message: 'The swap service is unavailable. Please try again.' }, 502);
      }
    },
  };
}
