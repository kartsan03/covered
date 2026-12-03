import { DAY, midnight, utcDay } from './time.mjs';
import { saleCap } from './value.mjs';
import { unavailable } from './errors.mjs';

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
  let worstRatio = 0, worstWindow = null;
  if (total > 0) {
    worstRatio = Infinity;
    dates.forEach((date, i) => {
      const ratio = assets.reduce((s, a) => s + a.h.couldSellUsd / total * (a.ratios[i] ?? a.worst), 0);
      ratios.push(ratio);
      if (ratio < worstRatio) { worstRatio = ratio; worstWindow = date; }
    });
  }
  return { worstRatio, worstWindow, windowsChecked: ratios.length, ratios,
    firstStart: ratios.length ? dates[0].start : null, lastStart: ratios.length ? dates[ratios.length - 1].start : null,
    perHolding: new Map(assets.map(a => [a.h.mint, a.worst])) };
}

export function prepareHoldings(holdings) {
  const valued = holdings.map(h => {
    // Frozen or non-transferable tokens stay in "Wallet shows" but cannot be sold, so only the movable amount counts.
    const locked = Math.min(h.amount, Math.max(0, Number(h.lockedAmount) || 0));
    const cap = saleCap(h.amount - locked, h.priceUsd, h.reserveUsd);
    const shown = locked > 0 ? saleCap(h.amount, h.priceUsd, h.reserveUsd).valueUsd : cap.valueUsd;
    const reason = cap.reason ?? (locked > 0 && locked >= h.amount ? h.lockReason || 'cannot be moved: counted as zero' : null);
    return { ...h, ...cap, valueUsd: shown, reason, historyDays: 0, counted: false,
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
    h.prices = new Map(); h.historyDays = 0; h.counted = false; h.reason = 'prices did not load just now: counted as zero';
    return h;
  }
  h.prices = prices;
  h.historyDays = prices.size;
  if (prices.size < 30) { h.counted = false; h.reason = prices.size === 0 ? 'no price on CoinGecko: counted as zero' : 'new: under 30 days of prices, counted as zero'; }
  return h;
}

export function evaluate(holdings, fx, inputs, rate, now) {
  const replayed = replay(holdings, fx, inputs.window, now);
  const walletShows = holdings.reduce((s, h) => s + h.valueUsd, 0) * rate;
  // Unchecked tokens retain their sale value but contribute zero to the replay.
  const couldSellNow = holdings.reduce((s, h) => s + h.couldSellUsd, 0) * rate;
  const worstStretch = couldSellNow * replayed.worstRatio;
  if (![walletShows, couldSellNow, worstStretch].every(Number.isFinite)) throw unavailable();
  // One character per stretch of the past year, oldest first: '1' where this wallet would have missed the bill.
  const shortMap = replayed.ratios.map(ratio => (couldSellNow * ratio < inputs.bill ? '1' : '0')).join('');
  return { verdict: worstStretch >= inputs.bill ? 'covered' : 'short', shortBy: Math.max(0, inputs.bill - worstStretch), spare: Math.max(0, worstStretch - inputs.bill),
    funnel: { walletShows, couldSellNow, worstStretch, worstRatio: replayed.worstRatio, worstWindow: replayed.worstWindow, windowsChecked: replayed.windowsChecked,
      shortStretches: shortMap.split('1').length - 1, shortMap, firstStart: replayed.firstStart, lastStart: replayed.lastStart },
    holdings: [...holdings].sort((a, b) => b.valueUsd - a.valueUsd).map(h => ({ mint: h.mint, symbol: h.symbol, name: h.name, coinId: h.coinId,
      amount: h.amount, priceUsd: h.priceUsd, valueLocal: h.valueUsd * rate, couldSellLocal: h.couldSellUsd * rate,
      impactPct: h.impactPct, historyDays: h.historyDays, historySource: h.historySource, counted: h.counted, reason: h.reason,
      worstRatio: h.counted ? (replayed.perHolding.get(h.mint) ?? 0) : null })) };
}
