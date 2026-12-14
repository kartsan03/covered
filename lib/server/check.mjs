import 'node:buffer'; // Node-only import keeps this module (and the key it reads) out of browser bundles.
import samplesData from '../../data/samples.json' with { type: 'json' };
import savingsData from '../../data/savings.json' with { type: 'json' };
import cohortData from '../../data/cohort.json' with { type: 'json' };
import headlineData from '../../data/headline.json' with { type: 'json' };
import sampleGridData from '../../data/sample-grid.json' with { type: 'json' };
import recheckData from '../../data/recheck.json' with { type: 'json' };
import { currency, SOL, TARGETS } from '../currencies.mjs';
import { validateCohort } from '../ui/cohort.mjs';
import { validateHeadline } from '../ui/headline.mjs';
import { CheckError, unavailable } from '../engine/errors.mjs';
import { validateInput } from '../engine/time.mjs';
import { loadRate } from '../engine/rates.mjs';
import { loadBalances, loadStatedHoldings, loadTokenPrices } from '../engine/holdings.mjs';
import { loadFx, loadHistory } from '../engine/history.mjs';
import { prepareHoldings, applyHistory, evaluate, replay } from '../engine/replay.mjs';
import { sizeProtect, KEEP_SOL } from '../engine/protect.mjs';
import { createClient } from './coingecko.mjs';
import { loadSaleQuotes } from './sale-quotes.mjs';
import { loadLockedMints, loadMintRules, LOCK_CHECK_NOTE, PAUSED_REASON, RULES_CHECK_NOTE } from './token-accounts.mjs';

export { CheckError };
// Static imports: the bundler ships the derived files with the server code (no file-system paths at run time).
const DERIVED = { samples: samplesData, savings: savingsData, cohort: cohortData, headline: headlineData, sampleGrid: sampleGridData };
const readDerived = name => structuredClone(DERIVED[name]);

export function getSamples() { return readDerived('samples').map(withAfterMap); }

/** Published examples built before the answer carried the after-swap stretch map: take it from the rerun data, which
 * replays the same swap on the same prices, only when its worst stretch is the answer's own after-swap figure. */
function withAfterMap(answer) {
  const after = answer?.protect?.after;
  if (!after || typeof after.shortMap === 'string') return answer;
  const rerun = recheckData?.samples?.[answer.inputs?.sampleId]?.afterSwap;
  const map = rerun?.shortMap;
  if (typeof map !== 'string' || map.length !== answer.funnel?.windowsChecked) return answer;
  if (!(Math.abs(rerun.worst - after.worstStretch) <= 1e-6 * Math.max(1, Math.abs(after.worstStretch)))) return answer;
  answer.protect.after = { ...after, shortMap: map, shortStretches: map.split('1').length - 1 };
  return answer;
}
/** One example wallet's answers at other bills and due dates (data/sample-grid.json), or null. */
export function getSampleGrid(id) { return structuredClone(DERIVED.sampleGrid?.samples?.[id] ?? null); }

/** The value of every stretch of the past year for one example as built (its own bill and window), before and after
 * its swap, from data/recheck.json: what the home page's wave draws. Null when the series is missing or does not
 * match the published answer's worst stretch. */
export function getStretchWave(id) {
  const r = recheckData?.samples?.[id];
  const answer = samplesData.find(s => s?.inputs?.sampleId === id);
  if (!r || !answer || !Array.isArray(r.stretchValues) || r.stretchValues.length !== answer.funnel?.windowsChecked) return null;
  const close = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
  if (!close(Math.min(...r.stretchValues), answer.funnel.worstStretch)) return null;
  const round = v => Math.round(v * 100) / 100;
  const a = r.afterSwap;
  const after = a && Array.isArray(a.stretchValues) && a.stretchValues.length === r.stretchValues.length
    && close(a.worst, answer.protect?.after?.worstStretch) ? a.stretchValues.map(round) : null;
  return { window: r.window, bill: r.bill, currency: r.currency, yearStart: r.yearStart, couldSellNow: r.couldSellNow,
    afterCouldSellNow: after ? a.couldSellNow : null,
    fillMap: typeof r.fillMap === 'string' && r.fillMap.length === r.stretchValues.length ? r.fillMap : null,
    afterFillMap: after && typeof a.fillMap === 'string' && a.fillMap.length === r.stretchValues.length ? a.fillMap : null,
    values: r.stretchValues.map(round), after };
}
export function getCohort(...args) {
  try {
    const source = args.length === 0 ? DERIVED.cohort : args[0];
    const valid = validateCohort(source);
    return valid ? structuredClone(valid) : null;
  } catch {
    return null;
  }
}
export function getHeadline(...args) {
  try {
    const valid = validateHeadline(args.length === 0 ? DERIVED.headline : args[0]);
    return valid ? structuredClone(valid) : null;
  } catch {
    return null;
  }
}
export function getSavings(code) {
  const c = currency(code);
  if (!c) throw new CheckError('invalid_currency', 'Choose one of the listed currencies.');
  return readDerived('savings')[c.code] ?? null;
}

export async function getRate(code, deps = {}) {
  return loadRate(code, deps.client || createClient(deps), Number((deps.now || Date.now)()));
}

export async function runCheck(input, deps = {}) {
  // An /api/check request brings one budget (`budgetMs`): a single deadline for both passes, every page of balances and
  // each call after them, so a check the server finishes is one the browser still waits for.
  const shared = deps.budgetMs > 0 && deps.deadline == null
    ? { ...deps, deadline: Number((deps.now || Date.now)()) + deps.budgetMs } : deps;
  try {
    return await checkOnce(input, shared);
  } catch (error) {
    // CoinGecko's on-chain endpoints are sometimes slow; a second pass reuses every call that already loaded. A fresh
    // balance check (after a swap) gets no second pass: the browser polls again, and one pass fits its deadline.
    if (!(error instanceof CheckError) || error.code !== 'data_unavailable' || input?.fresh === true) throw error;
    return checkOnce(input, shared);
  }
}

const formatBps = bps => `${Number((bps / 100).toFixed(2))}%`;

async function checkOnce(input, deps) {
  const time = Number((deps.now || Date.now)());
  const inputs = validateInput(input, time);
  const c = currency(inputs.currency);
  const client = deps.client || createClient(deps);
  // Solana and Jupiter calls wait at most what is left of the request's deadline (createClient bounds CoinGecko's).
  const deadline = deps.deadline ?? Infinity;
  const clock = deps.now || Date.now;
  const within = ms => Math.max(1, Math.min(ms, deadline - Number(clock())));
  try {
    const targetSpec = TARGETS[c.target];
    // Solana token accounts (frozen or non-transferable tokens). Tests that inject a fetch or client never reach
    // Solana unless they pass their own loader.
    const lockLoader = 'loadLockedMints' in deps ? deps.loadLockedMints : (deps.fetchImpl || deps.client ? null : loadLockedMints);
    const saleLoader = 'loadSaleQuotes' in deps ? deps.loadSaleQuotes : (deps.fetchImpl || deps.client ? null : loadSaleQuotes);
    const loadedPromise = inputs.kind === 'wallet' ? loadBalances(input.wallet, client, input.fresh === true)
      : loadStatedHoldings(input.holdings, client, [targetSpec.mint]);
    const locksPromise = inputs.kind === 'wallet' && lockLoader ? lockLoader(input.wallet, { timeoutMs: within(4000) }) : Promise.resolve(null);
    // Token-2022 mint rules (paused, transfer fee, permanent delegate, transfer hook), for wallets and stated holdings.
    const ruleLoader = 'loadMintRules' in deps ? deps.loadMintRules : (deps.fetchImpl || deps.client ? null : loadMintRules);
    const rulesPromise = ruleLoader ? loadedPromise.then(loaded => ruleLoader(loaded.holdings.map(h => h.mint), { timeoutMs: within(4000) })) : Promise.resolve(null);
    const holdingsPromise = Promise.all([loadedPromise, locksPromise, rulesPromise]).then(([loaded, locks, mintRules]) => loaded.holdings.map(h => {
      const lock = locks?.locked?.get(h.mint);
      const rule = mintRules?.rules?.get(h.mint);
      let held = lock ? { ...h, lockedAmount: lock.amount, lockReason: lock.reason } : h;
      if (rule?.paused) held = { ...held, lockedAmount: h.amount, lockReason: PAUSED_REASON };
      if (rule?.feeBps > 0) held = { ...held, transferFeeBps: rule.feeBps };
      return held;
    }));
    const [rate, loaded, fx, locks, holdings, saleQuotes, mintRules] = await Promise.all([
      loadRate(c.code, client, time), loadedPromise, loadFx(c.vs, client, time), locksPromise, holdingsPromise,
      saleLoader ? holdingsPromise.then(h => saleLoader(h, { deadline, now: clock })) : null, rulesPromise,
    ]);
    const histories = new Map();
    const historyFor = h => {
      if (!histories.has(h.mint)) {
        const loading = loadHistory(h, client, time);
        // One token's slow or failed history counts that token as zero; SOL and the swap target must load.
        histories.set(h.mint, h.mint === SOL.mint || h.mint === targetSpec.mint ? loading : loading.catch(() => null));
      }
      return histories.get(h.mint);
    };
    const prepare = async holdings => {
      // Keep each initial quote's sale/value ratio as sizing changes the remaining amount.
      const scaled = saleQuotes ? new Map(holdings.map(h => {
        const quote = saleQuotes.get?.(h.mint) ?? saleQuotes[h.mint];
        const original = loaded.holdings.find(original => original.mint === h.mint);
        const locked = locks?.locked?.get(h.mint)?.amount || 0;
        const amount = Math.max(0, (original?.amount || 0) - locked);
        return [h.mint, quote?.status === 'quoted' && amount > 0
          ? { ...quote, couldSellUsd: Math.min(quote.couldSellUsd, amount * h.priceUsd) * Math.max(0, h.amount - locked) / amount } : quote];
      })) : undefined;
      const prepared = prepareHoldings(holdings, scaled);
      await Promise.all(prepared.filter(h => h.counted).map(async h => applyHistory(h, await historyFor(h))));
      return prepared;
    };
    // A3 (switch NEXT_PUBLIC_COVERED_EXTRAS, on by default): count what the wallet turns into in local money, after half
    // the exchanges' buy-sell gap and the user's own exchange fee.
    const offrampPct = process.env.NEXT_PUBLIC_COVERED_EXTRAS === 'off' ? 0 : (rate.sellCostPct || 0) + (inputs.exchangeFeePct || 0);
    const saleRate = rate.usdToLocal * (1 - offrampPct / 100);
    const replayOptions = { includeStretchValues: deps.includeStretchValues };
    const assessPrepared = prepared => {
      const result = evaluate(prepared, fx, inputs, rate.usdToLocal, time, saleRate, replayOptions);
      result.funnel.walletShows += loaded.notChecked.valueUsd * rate.usdToLocal;
      if (!Number.isFinite(result.funnel.walletShows)) throw unavailable();
      return result;
    };
    const assess = async holdings => assessPrepared(await prepare(holdings));
    const prepared = await prepare(holdings);
    const answer = assessPrepared(prepared);
    // Build scripts read the replay's inputs to publish rerun data (stretch values and sale weights).
    deps.onReplay?.({ prepared, fx, inputs, time, answer });
    let protect = null;
    // A swap into a frozen USDC/EURC account would fail, so none is offered.
    const targetLocked = Boolean(locks?.locked?.has(targetSpec.mint));
    if (answer.verdict === 'short' && !targetLocked) {
      let target = { ...targetSpec, name: targetSpec.symbol, priceUsd: null, reserveUsd: null, historyUsable: false };
      const sol = holdings.find(h => h.mint === SOL.mint);
      if (sol?.amount - (sol?.lockedAmount || 0) >= KEEP_SOL) {
        const existing = holdings.find(h => h.mint === target.mint);
        const prices = existing || loaded.prices?.get(target.mint) || (await loadTokenPrices([target.mint], client)).get(target.mint);
        target = { ...target, ...prices };
        target.historyUsable = (await historyFor(target)).size >= 30;
      }
      protect = await sizeProtect({ holdings: prepared, target, worstWindowRatios: replay(prepared, fx, inputs.window, time).worstWindowRatios, bill: inputs.bill, code: c.code,
        rate: rate.usdToLocal, before: answer, evaluateAfter: assess });
    }
    // Method details (pool rule, gap days) live on the method page; answers carry only what this answer needs.
    const notes = ['History, not a forecast. Not financial advice.'];
    if (rate.source === 'reference' && c.code !== 'USD') notes.push(`No fresh local exchange rate was available for ${c.code}; this check uses CoinGecko’s reference rate.`);
    if (answer.holdings.some(h => !h.counted) || loaded.notChecked.count) notes.push('Unchecked tokens count as zero in the worst stretch.');
    const unanswered = saleQuotes ? [...(saleQuotes instanceof Map ? saleQuotes.values() : Object.values(saleQuotes))].filter(q => q?.status === 'unanswered').length : 0;
    if (unanswered) notes.push(`Jupiter did not answer for ${unanswered} ${unanswered === 1 ? 'token' : 'tokens'}; their sale value uses CoinGecko's pool-reserve estimate.`);
    if (locks && !locks.checked) notes.push(LOCK_CHECK_NOTE);
    if (mintRules && !mintRules.checked) notes.push(RULES_CHECK_NOTE);
    for (const h of answer.holdings) {
      const rule = mintRules?.rules?.get(h.mint);
      if (!rule || !(h.valueLocal > 0)) continue;
      if (rule.feeBps > 0) notes.push(`${h.symbol} takes up to ${formatBps(rule.feeBps)} of every transfer; its sale value has that taken off.`);
      if (rule.delegate) notes.push(`${h.symbol}'s issuer can move it out of any wallet (a permanent delegate).`);
      if (rule.hook) notes.push(`${h.symbol} runs its issuer's program on every transfer, which can stop a sale.`);
    }
    if (targetLocked && answer.verdict === 'short') notes.push(`Your ${targetSpec.symbol} in this wallet is frozen, so Covered does not offer a swap into it.`);
    const savings = getSavings(c.code);
    if (savings?.rows?.length && readDerived('savings')._meta?.goldUsdProxy) notes.push('The gold savings table uses USDC as a USD proxy for currency conversion.');
    return { source: 'Derived from CoinGecko and GeckoTerminal data', version: 1, asOf: new Date(time).toISOString(), inputs,
      verdict: answer.verdict, shortBy: answer.shortBy, spare: answer.spare, funnel: answer.funnel, rate: { ...rate, offrampPct },
      holdings: answer.holdings, notChecked: { count: loaded.notChecked.count, valueLocal: loaded.notChecked.valueUsd * rate.usdToLocal },
      protect, savings, notes };
  } catch (error) {
    if (error instanceof CheckError) throw error;
    throw unavailable();
  }
}
