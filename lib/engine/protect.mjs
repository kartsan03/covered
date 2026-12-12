import { SOL } from '../currencies.mjs';
import { saleCap } from './value.mjs';
import { formatMoney } from '../ui/format.mjs';

export const KEEP_SOL = 0.02;
export const NETWORK_FEE_SOL = 0.0001;
export const SLIPPAGE = 0.005;
// Size to the bill plus 2%, so the re-check after a real swap (prices move between quote and signing) still reads covered.
export const MARGIN = 0.02;
export const MAX_TARGET_UNITS = 10_000;
// A live quote may need a little more SOL than the cached price implied (prices move for up to 5 minutes);
// allow 1% more, never touching the SOL kept for fees.
export const QUOTE_TOLERANCE = 0.01;
// The after-swap answer in brief, with its stretch map so the page can replay the year with the swap applied, and
// the same stand-in record as the answer itself (which stretches use stand-in prices, which tokens lack prices on
// which days, the result on real prices only), so a preview discloses its own stand-ins rather than the original's.
const AFTER_FIELDS = ['fillMap', 'filledStretches', 'estimated', 'observed', 'shortDrops', 'stretchValues'];
const summary = answer => ({ worstStretch: answer.funnel.worstStretch, verdict: answer.verdict, shortBy: answer.shortBy, spare: answer.spare,
  shortStretches: answer.funnel.shortStretches, shortMap: answer.funnel.shortMap,
  ...Object.fromEntries(AFTER_FIELDS.filter(key => answer.funnel[key] !== undefined).map(key => [key, answer.funnel[key]])) });

export function inputForOutput(out, source, target) {
  if (!(out > 0)) return 0;
  if (!(source.priceUsd > 0 && target.priceUsd > 0)) return Infinity;
  const needed = out * target.priceUsd / (1 - SLIPPAGE);
  const fee = source.mint === SOL.mint ? NETWORK_FEE_SOL : 0;
  if (source.saleSource === 'jupiter') {
    const value = (source.amount - (source.lockedAmount || 0)) * source.priceUsd;
    const ratio = value > 0 ? source.couldSellUsd / value : 0;
    return ratio > 0 ? needed / ratio / source.priceUsd + fee : Infinity;
  }
  if (!(source.reserveUsd > 0)) return Infinity;
  const q = source.reserveUsd / 2;
  if (needed >= q) return Infinity;
  return needed * q / (q - needed) / source.priceUsd + fee;
}

// Compatibility for callers that size SOL directly.
export const solForOutput = inputForOutput;

export function maxOutput(source, target) {
  if (!(target.priceUsd > 0)) return 0;
  const keep = source.mint === SOL.mint ? KEEP_SOL + NETWORK_FEE_SOL : 0;
  const movable = Math.max(0, source.amount - (source.lockedAmount || 0));
  const sellable = Math.max(0, movable - keep);
  const sale = source.saleSource === 'jupiter'
    ? (movable > 0 ? source.couldSellUsd * sellable / movable : 0)
    : saleCap(sellable, source.priceUsd, source.reserveUsd).couldSellUsd;
  return sale * (1 - SLIPPAGE) / target.priceUsd;
}

/**
 * Every token Protect could sell, most exposed first: counted, sellable, not the target, not locked. SOL qualifies only
 * above the 0.02 SOL kept for fees plus the network fee (what maxOutput keeps back); any other token needs that SOL.
 */
export function rankSources(holdings, target, before, worstWindowRatios) {
  const sol = holdings.find(h => h.mint === SOL.mint);
  const losses = holdings.map(h => {
    const row = before.holdings?.find(row => row.mint === h.mint);
    const counted = h.counted ?? row?.counted ?? h.mint === SOL.mint;
    const sale = h.couldSellUsd ?? saleCap(h.amount, h.priceUsd, h.reserveUsd).couldSellUsd;
    const ratio = worstWindowRatios?.get(h.mint) ?? row?.worstRatio ?? 0;
    return { h, counted, sale, loss: sale * (1 - (counted ? ratio : 0)) };
  });
  const totalLoss = losses.reduce((sum, row) => sum + row.loss, 0);
  return losses.filter(({h,counted,sale}) => counted && sale > 0 && h.mint !== target.mint
    && !(h.lockedAmount > 0) && (h.mint === SOL.mint ? h.amount > KEEP_SOL + NETWORK_FEE_SOL
      : sol?.amount - (sol?.lockedAmount || 0) >= KEEP_SOL && Number.isInteger(h.decimals) && h.decimals >= 0 && h.decimals <= 30))
    .sort((a,b) => b.loss - a.loss)
    .map(row => ({ source: row.h, riskShare: totalLoss > 0 ? Math.max(0, Math.min(1, row.loss / totalLoss)) : 0 }));
}

/** The most exposed token Protect could sell, or { source: null } when none qualifies. */
export function chooseSource(holdings, target, before, worstWindowRatios) {
  return rankSources(holdings, target, before, worstWindowRatios)[0] || { source: null, riskShare: 0 };
}

/**
 * One swap into the target that covers the bill in the past year's worst window, or the most it can do. The most
 * exposed token goes first; when it cannot fund a swap or its swap would not raise the worst window, the next one
 * is tried. With none, the answer carries the first token's reason.
 */
export async function sizeProtect({ holdings, target, bill, code, rate, before, evaluateAfter, worstWindowRatios }) {
  const ranked = rankSources(holdings, target, before, worstWindowRatios);
  const options = { holdings, target, bill, code, rate, before, evaluateAfter };
  if (!ranked.length) return { ...protectBase(null, 0, options), limitReason: 'There is no counted token available to swap while keeping 0.02 SOL for fees. You can sell some of your tokens yourself.' };
  if (!(target.priceUsd > 0) || !target.historyUsable) return { ...protectBase(ranked[0].source, ranked[0].riskShare, options), limitReason: 'There is not enough price history to check the target coin. You can sell some of your tokens yourself.' };
  let first = null;
  for (const { source, riskShare } of ranked) {
    const result = await sizeFrom(source, riskShare, options);
    if (result.possible) return result;
    first ??= result;
  }
  return first;
}

function protectBase(source, riskShare, { target, before }) {
  const symbol = source?.symbol || (source?.mint === SOL.mint ? 'SOL' : 'Token');
  return { possible: false, from: source ? symbol : 'SOL', fromMint: source?.mint ?? SOL.mint, fromDecimals: source?.decimals ?? SOL.decimals, fromSymbol: source ? symbol : 'SOL', inputEstimate: 0, inputLimit: 0, riskShare, target: target.symbol, targetMint: target.mint, targetDecimals: target.decimals,
    outAmount: (0).toFixed(target.decimals), outAmountAtomic: '0', localAmount: 0, solEstimate: 0, solLimit: 0, keepSol: KEEP_SOL,
    after: summary(before), limitReason: null };
}

async function sizeFrom(source, riskShare, { holdings, target, bill, code, rate, before, evaluateAfter }) {
  const base = protectBase(source, riskShare, { target, before });
  const symbol = base.fromSymbol;
  const isSol = source.mint === SOL.mint;
  const available = maxOutput(source, target);
  const maximum = Math.floor(Math.min(available, MAX_TARGET_UNITS) * 100);
  if (!Number.isSafeInteger(maximum) || maximum < 1) return { ...base, limitReason: `There is not enough ${symbol} available to swap while keeping 0.02 SOL for fees.` };
  async function candidate(cents) {
    const out = cents / 100;
    const inputEstimate = inputForOutput(out, source, target);
    const afterHoldings = holdings.map(h => ({ ...h, amount: h.mint === source.mint ? Math.max(0, h.amount - inputEstimate) : !isSol && h.mint === SOL.mint ? h.amount - NETWORK_FEE_SOL : h.amount }));
    const existing = afterHoldings.find(h => h.mint === target.mint);
    if (existing) existing.amount += out;
    else afterHoldings.push({ ...target, amount: out });
    return { out, inputEstimate, answer: await evaluateAfter(afterHoldings) };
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
  const reached = formatMoney(selected.answer.funnel.worstStretch, code);
  const left = formatMoney(Math.max(0, bill - selected.answer.funnel.worstStretch), code);
  const limitReason = enough ? null : available > MAX_TARGET_UNITS
    ? `In the same worst stretch, the 10,000 ${target.symbol} per-swap limit gets you to ${reached}. That leaves ${left} to cover; you can sell some of your tokens yourself.`
    : `In the same worst stretch, all your ${symbol}${isSol ? ' (keeping 0.02 for fees)' : ''} gets you to ${reached}. That leaves ${left} to cover; the rest sits in other tokens you can sell yourself.`;
  return { ...base, possible: true, outAmount, outAmountAtomic, localAmount: selected.out * target.priceUsd * rate,
    inputEstimate: selected.inputEstimate, inputLimit: Math.min(selected.inputEstimate * (1 + QUOTE_TOLERANCE), source.amount - (isSol ? KEEP_SOL : 0)),
    solEstimate: isSol ? selected.inputEstimate : 0, solLimit: isSol ? Math.min(selected.inputEstimate * (1 + QUOTE_TOLERANCE), source.amount - KEEP_SOL) : 0,
    after: summary(selected.answer), limitReason };
}
