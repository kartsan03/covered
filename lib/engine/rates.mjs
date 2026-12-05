import { currency } from '../currencies.mjs';
import { CheckError, unavailable } from './errors.mjs';

export function median(values) {
  const a = [...values].sort((a, b) => a - b);
  return a.length ? (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2 : null;
}

export function selectRate(code, tickers, prices, now) {
  const c = currency(code);
  if (!c) throw new CheckError('invalid_currency', 'Choose one of the listed currencies.');
  const usd = Number(prices?.['usd-coin']?.usd);
  const local = Number(prices?.['usd-coin']?.[c.vs]);
  if (!(usd > 0 && local > 0) || !Number.isFinite(usd) || !Number.isFinite(local) || !Number.isFinite(local / usd) || local / usd <= 0) throw unavailable();
  const reference = local / usd;
  // Local per USD = ticker price / its base coin's own USD price. (converted_last.usd is CoinGecko's conversion at the
  // reference rate, so dividing by it would always return the reference and hide a local premium.)
  const baseUsd = { USDT: Number(prices?.tether?.usd), USDC: usd };
  const exchanges = [], dropped = [], spreads = [];
  for (const t of tickers) {
    if (t.target !== c.code || !['USDT', 'USDC'].includes(t.base) || !c.exchanges.includes(t.market?.identifier)) continue;
    const row = { id: t.market.identifier, name: String(t.market.name || t.market.identifier), pair: `${t.base}/${t.target}` };
    const time = Date.parse(t.last_traded_at);
    const last = Number(t.last), base = baseUsd[t.base];
    let reason = null;
    if (t.is_anomaly === true) reason = 'flagged as an outlier by CoinGecko';
    else if (t.is_stale === true) reason = 'marked stale';
    else if (!Number.isFinite(time) || time > now || now - time > 6 * 3_600_000) reason = 'no trade in the last 6 hours';
    else if (t.is_anomaly !== false || t.is_stale !== false || !(last > 0 && base > 0) || !Number.isFinite(last / base)) reason = 'no usable price';
    if (reason) dropped.push({ ...row, reason });
    else {
      exchanges.push({ ...row, price: last / base, at: t.last_traded_at });
      const spread = Number(t.bid_ask_spread_percentage);
      if (Number.isFinite(spread) && spread >= 0 && spread < 20) spreads.push(spread);
    }
  }
  // Selling stablecoins for local money fills at the bid: about half the buy-sell gap below the last price.
  const sellCostPct = spreads.length ? median(spreads) / 2 : 0;
  const usdToLocal = median(exchanges.map(t => t.price)) ?? reference;
  return { currency: c.code, usdToLocal, source: exchanges.length ? 'local' : 'reference', reference,
    gapPct: (usdToLocal / reference - 1) * 100, exchanges, dropped, sellCostPct, spreadsUsed: spreads.length };
}

export async function loadRate(code, client, now) {
  const c = currency(code);
  if (!c) throw new CheckError('invalid_currency', 'Choose one of the listed currencies.');
  const prices = await client.get('/simple/price', { ids: 'tether,usd-coin', vs_currencies: `usd,${c.vs}`, include_last_updated_at: true });
  const tickers = [];
  if (c.exchanges.length) {
    for (const id of ['tether', 'usd-coin']) {
      // Local exchange filters keep this bounded; refuse a truncated result.
      for (let page = 1; page <= 20; page++) {
        const data = await client.get(`/coins/${id}/tickers`, { exchange_ids: c.exchanges.join(','), page });
        if (!Array.isArray(data.tickers)) throw unavailable();
        tickers.push(...data.tickers);
        if (data.tickers.length < 100) break;
        if (page === 20) throw unavailable();
      }
    }
  }
  return selectRate(c.code, tickers, prices, Number(now));
}
