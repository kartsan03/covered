import { DAY, midnight, utcDay } from './time.mjs';
import { unavailable } from './errors.mjs';

export function parseChart(body, now, days = 365) {
  if (!Array.isArray(body?.prices)) throw unavailable();
  const end = midnight(now), start = end - (days - 1) * DAY;
  const prices = new Map();
  for (const row of body.prices) {
    if (!Array.isArray(row)) continue;
    const [ts, value] = row;
    if (Number.isFinite(ts) && ts % DAY === 0 && ts >= start && ts <= end && Number.isFinite(value) && value > 0) prices.set(utcDay(ts), value);
  }
  return prices;
}

export function parseOhlcv(body, now, days = 365) {
  const rows = body?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(rows)) throw unavailable();
  const end = midnight(now), start = end - (days - 1) * DAY;
  const prices = new Map();
  for (const row of rows) {
    const ts = row?.[0] * 1000, close = row?.[4];
    if (Number.isFinite(ts) && ts % DAY === 0 && ts >= start && ts <= end && Number.isFinite(close) && close > 0) prices.set(utcDay(ts), close);
  }
  return prices;
}

export async function loadChart(coinId, vs, client, now, days = 365) {
  return parseChart(await client.get(`/coins/${encodeURIComponent(coinId)}/market_chart`, { vs_currency: vs, days, interval: 'daily' }), now, days);
}

export async function loadHistory(holding, client, now) {
  if (holding.coinId) return loadChart(holding.coinId, 'usd', client, now);
  const path = `/onchain/networks/solana/tokens/${encodeURIComponent(holding.mint)}/ohlcv/day`;
  const prices = new Map();
  let before;
  for (let page = 0; page < 2; page++) {
    const body = await client.get(path, { limit: 1000, currency: 'usd', ...(before === undefined ? {} : { before_timestamp: before }) });
    for (const [date, value] of parseOhlcv(body, now)) prices.set(date, value);
    const rows = body.data.attributes.ohlcv_list;
    if (!rows.length) break;
    const oldest = Math.min(...rows.map(r => Number(r[0])).filter(Number.isFinite));
    if (!Number.isFinite(oldest) || oldest * 1000 <= midnight(now) - 364 * DAY) break;
    before = oldest - 1;
  }
  return prices;
}

export function divideSeries(numerator, denominator) {
  const result = new Map();
  for (const [date, price] of numerator) {
    const usd = denominator.get(date);
    if (usd > 0) result.set(date, price / usd);
  }
  return result;
}

export async function loadFx(vs, client, now) {
  const [local, usd] = await Promise.all([loadChart('usd-coin', vs, client, now), loadChart('usd-coin', 'usd', client, now)]);
  const fx = divideSeries(local, usd);
  if (fx.size < 30) throw unavailable();
  return fx;
}
