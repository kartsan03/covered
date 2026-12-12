import { DAY, midnight, utcDay } from './time.mjs';
import { saleCap } from './value.mjs';
import { unavailable } from './errors.mjs';
import { TARGETS } from '../currencies.mjs';

export function replay(holdings, fx, window, now) {
  const first = midnight(now) - 364 * DAY;
  const dates = Array.from({ length: 365 - window }, (_, i) => ({ start: utcDay(first + i * DAY), end: utcDay(first + (i + window) * DAY) }));
  const assets = holdings.filter(h => h.counted && h.couldSellUsd > 0).map(h => {
    const ratios = dates.map(({ start, end }) => {
      const a = h.prices.get(start) * fx.get(start), b = h.prices.get(end) * fx.get(end);
      return a > 0 && b > 0 && Number.isFinite(b / a) ? b / a : null;
    });
    const known = ratios.filter(r => r !== null);
    return { h, ratios, worst: known.length ? Math.min(...known) : 0 };
  });
  const total = holdings.reduce((s, h) => s + h.couldSellUsd, 0);
  const ratios = [];
  const fills = [];
  let worstRatio = 0, worstWindow = null, worstIndex = -1;
  if (total > 0) {
    worstRatio = Infinity;
    dates.forEach((date, i) => {
      const ratio = assets.reduce((s, a) => s + a.h.couldSellUsd / total * (a.ratios[i] ?? a.worst), 0);
      const filled = assets.some(a => !(a.h.prices.get(date.start) > 0) || !(a.h.prices.get(date.end) > 0));
      ratios.push(ratio);
      fills.push(filled);
      // On a tie, keep the stretch with real prices (a stand-in equals the token's own worst, so ties are common).
      if (ratio < worstRatio || (ratio === worstRatio && fills[worstIndex] && !filled)) { worstRatio = ratio; worstWindow = date; worstIndex = i; }
    });
  }
  return { worstRatio, worstWindow, worstIndex, windowsChecked: ratios.length, ratios, fills,
    firstStart: ratios.length ? dates[0].start : null, lastStart: ratios.length ? dates[ratios.length - 1].start : null,
    perHolding: new Map(assets.map(a => [a.h.mint, a.worst])),
    worstWindowRatios: new Map(assets.map(a => [a.h.mint, a.ratios[dates.indexOf(worstWindow)] ?? a.worst])) };
}

/** Overlapping short windows chain into one drop, even with a few covered starts between them. */
export function shortDrops(shortMap, firstStart, window) {
  const drops = [];
  let previous = -Infinity;
  for (let i = 0; i < shortMap.length; i++) {
    if (shortMap[i] !== '1') continue;
    const start = utcDay(Date.parse(firstStart) + i * DAY);
    if (i - previous < window) drops.at(-1).lastStart = start;
    else drops.push({ firstStart: start, lastStart: start });
    previous = i;
  }
  return drops;
}

/** Each counted holding's days in the past year without a price, as date ranges (oldest first). */
export function missingPriceDays(holdings, now) {
  const first = midnight(now) - 364 * DAY;
  return holdings.filter(h => h.counted && h.couldSellUsd > 0).flatMap(h => {
    const ranges = [];
    let days = 0;
    for (let i = 0; i < 365; i++) {
      const date = utcDay(first + i * DAY);
      if (h.prices.get(date) > 0) continue;
      days++;
      const last = ranges.at(-1);
      if (last && Date.parse(last.to) + DAY === Date.parse(date)) last.to = date;
      else ranges.push({ from: date, to: date });
    }
    return days ? [{ mint: h.mint, symbol: h.symbol, missingDays: days, ranges }] : [];
  });
}

/**
 * The replay restricted to stretches where every counted holding has a real price on both ends (no stand-in ratio).
 * worstIsObserved says whether the answer's own worst stretch is one of them.
 */
export function observedOnly(replayed, couldSellNow, bill, window) {
  let stretches = 0, shortStretches = 0, worst = Infinity, worstAt = -1, firstAt = -1;
  replayed.fills.forEach((filled, i) => {
    if (filled) return;
    const value = couldSellNow * replayed.ratios[i];
    stretches++;
    if (firstAt < 0) firstAt = i;
    if (value < bill) shortStretches++;
    if (value < worst) { worst = value; worstAt = i; }
  });
  if (!stretches) return { stretches: 0, shortStretches: 0, worstIsObserved: false };
  const startOf = i => utcDay(Date.parse(replayed.firstStart) + i * DAY);
  return { stretches, shortStretches, firstStart: startOf(firstAt), worst,
    worstWindow: { start: startOf(worstAt), end: utcDay(Date.parse(startOf(worstAt)) + window * DAY) },
    worstIsObserved: replayed.worstIndex >= 0 && !replayed.fills[replayed.worstIndex] };
}

export const UNVALUED = 'CoinGecko gives it no value: counted as zero';

export function prepareHoldings(holdings, quotes) {
  const valued = holdings.map(h => {
    // Frozen or non-transferable tokens stay in "Wallet shows" but cannot be sold, so only the movable amount counts.
    const locked = Math.min(h.amount, Math.max(0, Number(h.lockedAmount) || 0));
    let cap = h.unvalued ? { valueUsd: 0, couldSellUsd: 0, impactPct: null, reason: UNVALUED } : saleCap(h.amount - locked, h.priceUsd, h.reserveUsd);
    if (quotes && h.mint === TARGETS.USDC.mint && cap.valueUsd > 0) cap = { ...cap, couldSellUsd: cap.valueUsd, impactPct: 0, reason: null };
    const quote = quotes?.get?.(h.mint) ?? quotes?.[h.mint];
    if (cap.valueUsd > 0 && quote?.status === 'quoted' && Number.isFinite(quote.couldSellUsd) && quote.couldSellUsd >= 0) {
      cap = { ...cap, couldSellUsd: Math.min(cap.valueUsd, quote.couldSellUsd), impactPct: quote.impactPct, reason: null };
    } else if (cap.valueUsd > 0 && quote?.status === 'no_route') {
      cap = { ...cap, couldSellUsd: 0, impactPct: null, reason: 'no route to sell on Jupiter: counted as zero' };
    }
    // A Token-2022 transfer fee comes off every sale (cautious: a quote may already include it).
    if (h.transferFeeBps > 0 && cap.couldSellUsd > 0) cap = { ...cap, couldSellUsd: cap.couldSellUsd * (1 - Math.min(10_000, h.transferFeeBps) / 10_000) };
    const shown = locked > 0 && !h.unvalued ? saleCap(h.amount, h.priceUsd, h.reserveUsd).valueUsd : cap.valueUsd;
    const reason = cap.reason ?? (locked > 0 && locked >= h.amount ? h.lockReason || 'cannot be moved: counted as zero' : null);
    return { ...h, ...cap, ...(cap.couldSellUsd > 0 ? { saleSource: quote?.status === 'quoted' ? 'jupiter' : 'pool' } : { saleSource: undefined }), valueUsd: shown, reason, historyDays: 0, historyFrom: null, counted: false,
      historySource: h.coinId ? 'coingecko' : 'geckoterminal', prices: h.prices || new Map() };
  });
  const total = valued.reduce((s, h) => s + h.couldSellUsd, 0);
  let selected = 0;
  for (const h of [...valued].sort((a, b) => b.couldSellUsd - a.couldSellUsd)) {
    if (h.reason) continue;
    if (h.couldSellUsd <= 0 || selected >= total * 0.99) h.reason = 'small: counted as zero';
    else { h.counted = true; selected += h.couldSellUsd; }
  }
  return valued;
}

export function applyHistory(h, prices) {
  if (!prices) {
    h.prices = new Map(); h.historyDays = 0; h.historyFrom = null; h.counted = false; h.reason = 'prices did not load just now: counted as zero';
    return h;
  }
  h.prices = prices;
  h.historyDays = prices.size;
  h.historyFrom = [...prices.keys()].sort()[0] ?? null;
  if (prices.size < 30) { h.counted = false; h.reason = prices.size === 0 ? 'no price on CoinGecko: counted as zero' : 'new: under 30 days of prices, counted as zero'; }
  return h;
}

/** saleRate: local money per USD after the cost to turn stablecoins into local money (defaults to the rate). */
export function evaluate(holdings, fx, inputs, rate, now, saleRate = rate, { includeStretchValues = false } = {}) {
  const replayed = replay(holdings, fx, inputs.window, now);
  const walletShows = holdings.reduce((s, h) => s + h.valueUsd, 0) * rate;
  // Unchecked tokens retain their sale value but contribute zero to the replay.
  const couldSellNow = holdings.reduce((s, h) => s + h.couldSellUsd, 0) * saleRate;
  const worstStretch = couldSellNow * replayed.worstRatio;
  if (![walletShows, couldSellNow, worstStretch].every(Number.isFinite)) throw unavailable();
  // One character per stretch of the past year, oldest first: '1' where this wallet would have missed the bill.
  const stretchValues = replayed.ratios.map(ratio => couldSellNow * ratio);
  const shortMap = stretchValues.map(value => (value < inputs.bill ? '1' : '0')).join('');
  const fillMap = replayed.fills.map(filled => filled ? '1' : '0').join('');
  let worstPathFilled = false;
  const start = replayed.worstWindow?.start;
  const assets = holdings.filter(h => h.counted && h.couldSellUsd > 0);
  const worstPath = Array.from({ length: inputs.window + 1 }, (_, day) => {
    // Keep today's full sale value; unchecked holdings contribute zero in the historical replay.
    if (day === 0) return couldSellNow;
    if (!start) return 0;
    const date = utcDay(Date.parse(start) + day * DAY);
    return assets.reduce((sum, h) => {
      const a = h.prices.get(start) * fx.get(start);
      const b = h.prices.get(date) * fx.get(date);
      const measured = a > 0 && b > 0 && Number.isFinite(b / a);
      const wholeRatio = replayed.worstWindowRatios.get(h.mint);
      if (!measured) worstPathFilled = true;
      const ratio = measured ? b / a : 1 + (wholeRatio - 1) * day / inputs.window;
      return sum + h.couldSellUsd * ratio * saleRate;
    }, 0);
  });
  // Keep the replay's exact endpoint, including missing-history fallback.
  worstPath[inputs.window] = worstStretch;
  const firstShort = worstPath.findIndex(value => value < inputs.bill);
  return { verdict: worstStretch >= inputs.bill ? 'covered' : 'short', shortBy: Math.max(0, inputs.bill - worstStretch), spare: Math.max(0, worstStretch - inputs.bill),
    funnel: { walletShows, couldSellNow, worstStretch, worstRatio: replayed.worstRatio, worstWindow: replayed.worstWindow, windowsChecked: replayed.windowsChecked,
      ...(includeStretchValues ? { stretchValues } : {}), worstPath, worstPathFilled, firstShortDay: firstShort < 0 ? null : firstShort,
      shortStretches: shortMap.split('1').length - 1, shortMap,
      // A drop counts as observed when at least one of its short stretches uses real prices only.
      shortDrops: shortDrops(shortMap, replayed.firstStart, inputs.window).map(d => {
        const a = (Date.parse(d.firstStart) - Date.parse(replayed.firstStart)) / DAY, b = (Date.parse(d.lastStart) - Date.parse(replayed.firstStart)) / DAY;
        let observed = false;
        for (let i = a; i <= b; i++) if (shortMap[i] === '1' && !replayed.fills[i]) observed = true;
        return { ...d, observed };
      }),
      observed: observedOnly(replayed, couldSellNow, inputs.bill, inputs.window), estimated: missingPriceDays(assets, now),
      fillMap, filledStretches: replayed.fills.filter(Boolean).length, firstStart: replayed.firstStart, lastStart: replayed.lastStart },
    holdings: [...holdings].sort((a, b) => b.valueUsd - a.valueUsd).map(h => ({ mint: h.mint, symbol: h.symbol, name: h.name, coinId: h.coinId,
      amount: h.amount, priceUsd: h.priceUsd, valueLocal: h.valueUsd * rate, couldSellLocal: h.couldSellUsd * saleRate,
      impactPct: h.impactPct, ...(h.couldSellUsd > 0 ? { saleSource: h.saleSource || 'pool' } : {}), historyDays: h.historyDays, historyFrom: h.historyFrom ?? null, historySource: h.historySource, counted: h.counted, reason: h.reason,
      worstRatio: h.counted ? (replayed.perHolding.get(h.mint) ?? 0) : null })) };
}
