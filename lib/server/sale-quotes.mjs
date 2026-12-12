import 'node:buffer';
import { TARGETS } from '../currencies.mjs';
import { decimalToAtomic } from '../engine/value.mjs';
import { JUPITER_BASE, jupiterHeaders } from './jupiter.mjs';

/** One quote per movable holding at its full size. Failures never expose upstream text. Each quote waits at most what is
 * left before `deadline` (on the `now` clock); once it has passed, the rest count as unanswered without a call. */
export async function loadSaleQuotes(holdings, { fetchImpl = globalThis.fetch, timeoutMs = 4000, concurrency = 4, deadline = Infinity, now = Date.now } = {}) {
  const quotes = new Map();
  if (!Array.isArray(holdings)) return quotes;
  const usdc = TARGETS.USDC;
  const usdcPrice = holdings.find(h => h?.mint === usdc.mint)?.priceUsd;
  const usdcPriceUsd = usdcPrice > 0 && Number.isFinite(usdcPrice) ? usdcPrice : 1;
  const pending = holdings.filter(h => h && !h.unvalued && h.mint !== usdc.mint && h.priceUsd > 0 && Number.isFinite(h.priceUsd)
    && Number.isInteger(h.decimals) && h.decimals >= 0 && h.decimals <= 30 && h.amount > (h.lockedAmount || 0));
  let next = 0;
  async function worker() {
    while (next < pending.length) {
      const h = pending[next++];
      let timer;
      try {
        const total = decimalToAtomic(h.amountString ?? h.amount, h.decimals);
        const locked = decimalToAtomic(h.lockedAmount || 0, h.decimals);
        if (total === null || locked === null || total <= locked) continue;
        const left = deadline - Number(now());
        if (!(left > 0)) { quotes.set(h.mint, { status: 'unanswered' }); continue; }
        const amount = String(total - locked);
        const params = new URLSearchParams({ inputMint: h.mint, outputMint: usdc.mint, amount,
          swapMode: 'ExactIn', slippageBps: '50', restrictIntermediateTokens: 'true' });
        const controller = new AbortController();
        const request = (async () => {
          const res = await fetchImpl(`${JUPITER_BASE}/quote?${params}`, { cache: 'no-store', signal: controller.signal, headers: jupiterHeaders() });
          const body = await res.json();
          if (res.status === 400 && typeof body?.errorCode === 'string' && body.errorCode) return { status: 'no_route' };
          if (!res.ok || body?.inputMint !== h.mint || body?.outputMint !== usdc.mint || body?.inAmount !== amount
            || body?.swapMode !== 'ExactIn' || body?.slippageBps !== 50 || body?.platformFee != null
            || typeof body?.outAmount !== 'string' || !/^\d+$/.test(body.outAmount)
            || !Array.isArray(body.routePlan) || !body.routePlan.length
            || body.priceImpactPct == null || body.priceImpactPct === '' || !Number.isFinite(Number(body.priceImpactPct))) return { status: 'unanswered' };
          const couldSellUsd = Number(body.outAmount) / 1e6 * usdcPriceUsd;
          const impactPct = Number(body.priceImpactPct) * 100;
          return Number.isFinite(couldSellUsd) && Number.isFinite(impactPct) ? { status: 'quoted', couldSellUsd, impactPct } : { status: 'unanswered' };
        })();
        const late = new Promise(resolve => { timer = setTimeout(() => { controller.abort(); resolve({ status: 'unanswered' }); }, Math.max(1, Math.min(timeoutMs, left))); });
        quotes.set(h.mint, await Promise.race([request, late]));
      } catch { quotes.set(h.mint, { status: 'unanswered' }); }
      finally { clearTimeout(timer); }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, Math.max(1, Math.floor(concurrency) || 1), pending.length) }, worker));
  return quotes;
}
