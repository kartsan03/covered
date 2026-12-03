import { CURRENCIES } from '../currencies.mjs';
import { loadChart } from './history.mjs';
import { DAY, midnight, utcDay } from './time.mjs';
import { unavailable } from './errors.mjs';

export function changes(series, now) {
  const dates = [...series.keys()].sort();
  const last = dates.at(-1), first = dates[0];
  // GEL's three-year series has eight missing days; keep the gaps instead of filling prices.
  if (!last || dates.length < 1095 - 8) throw unavailable();
  const oneYear = utcDay(Date.parse(last) - 365 * DAY);
  if (!series.has(oneYear)) throw unavailable();
  const change1y = (series.get(last) / series.get(oneYear) - 1) * 100;
  const change3y = (series.get(last) / series.get(first) - 1) * 100;
  const start = midnight(now) - 364 * DAY;
  const ratios = dates.filter(d => Date.parse(d) >= start).flatMap(d => {
    const end = utcDay(Date.parse(d) + 30 * DAY);
    return series.has(end) ? [series.get(end) / series.get(d)] : [];
  });
  if (!ratios.length) throw unavailable();
  return { change1y, change3y, worst30d: (Math.min(...ratios) - 1) * 100 };
}

export async function buildSavings(client, now, { usdProxy = false } = {}) {
  const gold = await loadChart('pax-gold', 'usd', client, now, 1095);
  const usd = usdProxy ? null : await loadChart('usd-coin', 'usd', client, now, 1095);
  const result = { _meta: { source: 'Derived from CoinGecko daily prices', asOf: new Date(Number(now)).toISOString(), goldUsdProxy: usdProxy } };
  for (const c of CURRENCIES) {
    const usdc = await loadChart('usd-coin', c.vs, client, now, 1095);
    // Offline recordings lack 3-year USDC/USD; that build explicitly opts into the proxy.
    const goldLocal = new Map([...gold].filter(([d]) => usdc.has(d) && (usdProxy || usd.has(d)))
      .map(([d, p]) => [d, p * usdc.get(d) / (usdProxy ? 1 : usd.get(d))]));
    result[c.code] = { currency: c.code, rows: [
      { asset: 'USDC', ...changes(usdc, now) },
      { asset: 'Gold (PAXG)', ...changes(goldLocal, now) },
      { asset: `Cash in ${c.code}`, change1y: 0, change3y: 0, worst30d: 0 },
    ] };
  }
  return result;
}
