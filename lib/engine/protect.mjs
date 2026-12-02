import { SOL } from '../currencies.mjs';
import { saleCap } from './value.mjs';

export const KEEP_SOL = 0.02;
export const NETWORK_FEE_SOL = 0.0001;
export const SLIPPAGE = 0.005;
// Size to the bill plus 2%, so the re-check after a real swap (prices move between quote and signing) still reads covered.
export const MARGIN = 0.02;
export const MAX_TARGET_UNITS = 10_000;
// A live quote may need a little more SOL than the cached price implied (prices move for up to 5 minutes);
// allow 1% more, never touching the SOL kept for fees.
export const QUOTE_TOLERANCE = 0.01;
const summary = answer => ({ worstStretch: answer.funnel.worstStretch, verdict: answer.verdict, shortBy: answer.shortBy, spare: answer.spare });

export function solForOutput(out, sol, target) {
  if (!(out > 0)) return 0;
  if (!(sol.priceUsd > 0 && sol.reserveUsd > 0 && target.priceUsd > 0)) return Infinity;
  const needed = out * target.priceUsd / (1 - SLIPPAGE);
  const q = sol.reserveUsd / 2;
  if (needed >= q) return Infinity;
  // Invert the sale cap rather than applying the impact twice to the output.
  return needed * q / (q - needed) / sol.priceUsd + NETWORK_FEE_SOL;
}

export function maxOutput(sol, target) {
  if (!(target.priceUsd > 0)) return 0;
  const sellable = Math.max(0, sol.amount - KEEP_SOL - NETWORK_FEE_SOL);
  return saleCap(sellable, sol.priceUsd, sol.reserveUsd).couldSellUsd * (1 - SLIPPAGE) / target.priceUsd;
}

export async function sizeProtect({ holdings, target, bill, code, rate, before, evaluateAfter }) {
  const sol = holdings.find(h => h.mint === SOL.mint);
  const base = { possible: false, from: 'SOL', target: target.symbol, targetMint: target.mint, targetDecimals: target.decimals,
    outAmount: (0).toFixed(target.decimals), outAmountAtomic: '0', localAmount: 0, solEstimate: 0, solLimit: 0, keepSol: KEEP_SOL,
    after: summary(before), limitReason: null };
  if (!sol || sol.amount <= KEEP_SOL) return { ...base, limitReason: 'There is no SOL available to swap after keeping 0.02 for fees. You can sell some of your other tokens yourself.' };
  if (!(target.priceUsd > 0) || !target.historyUsable) return { ...base, limitReason: 'There is not enough price history to check the target coin. You can sell some of your tokens yourself.' };
  const available = maxOutput(sol, target);
  const maximum = Math.floor(Math.min(available, MAX_TARGET_UNITS) * 100);
  if (!Number.isSafeInteger(maximum) || maximum < 1) return { ...base, limitReason: 'There is not enough SOL available to swap while keeping 0.02 for fees.' };
  async function candidate(cents) {
    const out = cents / 100;
    const solEstimate = solForOutput(out, sol, target);
    const afterHoldings = holdings.map(h => ({ ...h, amount: h.mint === SOL.mint ? h.amount - solEstimate : h.amount }));
    const existing = afterHoldings.find(h => h.mint === target.mint);
    if (existing) existing.amount += out;
    else afterHoldings.push({ ...target, amount: out });
    return { out, solEstimate, answer: await evaluateAfter(afterHoldings) };
  }
  const goal = bill * (1 + MARGIN);
  let selected = await candidate(maximum);
  const enough = selected.answer.funnel.worstStretch >= goal;
  if (enough) {
    let lo = 1, hi = maximum;
    while (lo < hi) {
      const middle = Math.floor((lo + hi) / 2);
      const current = await candidate(middle);
      if (current.answer.funnel.worstStretch >= goal) hi = middle;
      else lo = middle + 1;
    }
    selected = await candidate(lo);
  }
  if (selected.answer.funnel.worstStretch <= before.funnel.worstStretch) {
    return { ...base, limitReason: 'This swap would not improve the worst stretch. You can sell some of your other tokens yourself.' };
  }
  const outAmount = selected.out.toFixed(target.decimals);
  // The target has six decimals today; integer cents avoid float-to-atomic drift.
  const cents = BigInt(Math.round(selected.out * 100));
  const outAmountAtomic = String(cents * 10n ** BigInt(target.decimals - 2));
  // Worst-stretch figures, not a cost: the swap itself loses only the quoted price movement.
  const reached = Math.round(selected.answer.funnel.worstStretch).toLocaleString('en-US');
  const left = Math.max(0, Math.round(bill - selected.answer.funnel.worstStretch)).toLocaleString('en-US');
  const limitReason = enough ? null : available > MAX_TARGET_UNITS
    ? `In the same worst stretch, the 10,000 ${target.symbol} per-swap limit gets you to ${code} ${reached}. That leaves ${code} ${left} to cover; you can sell some of your tokens yourself.`
    : `In the same worst stretch, all your SOL (keeping 0.02 for fees) gets you to ${code} ${reached}. That leaves ${code} ${left} to cover; the rest sits in other tokens you can sell yourself.`;
  return { ...base, possible: true, outAmount, outAmountAtomic, localAmount: selected.out * target.priceUsd * rate,
    solEstimate: selected.solEstimate, solLimit: Math.min(selected.solEstimate * (1 + QUOTE_TOLERANCE), sol.amount - KEEP_SOL),
    after: summary(selected.answer), limitReason };
}
