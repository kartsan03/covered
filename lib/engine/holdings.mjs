import { SOL, TARGETS } from '../currencies.mjs';
import { nonnegative, decimalToAtomic } from './value.mjs';
import { unavailable } from './errors.mjs';

export const TOKENS = Object.freeze([
  { ...SOL, name: 'Solana' },
  { ...TARGETS.USDC, name: 'USDC' },
  { ...TARGETS.EURC, name: 'EURC' },
  { mint: '5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW', symbol: 'PAXG', name: 'PAX Gold', coinId: 'pax-gold', decimals: 6 },
  { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', symbol: 'JUP', name: 'Jupiter', coinId: 'jupiter-exchange-solana', decimals: 6 },
  { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', name: 'Bonk', coinId: 'bonk', decimals: 5 },
  { mint: '77RBCP95AFT9XRsx4xuGUHjBQsjcatGYCZ2VXx8Epump', symbol: 'HUAHUA', name: 'Hua Hua', coinId: 'hua-hua', decimals: 6 },
]);

function reportedTotal(rows) {
  let sum = 0, correction = 0;
  for (const h of rows.values()) {
    const next = h.reportedValueUsd - correction;
    const total = sum + next;
    correction = (total - sum) - next;
    sum = total;
  }
  return sum;
}

export function normalizeBalance(b) {
  const native = b.token_type === 'native' && b.address === SOL.nativeAddress;
  const decimals = Number(b.decimals ?? (native ? SOL.decimals : undefined));
  const amount = nonnegative(b.balance) ?? (Number.isInteger(decimals) && decimals >= 0 && decimals <= 30
    ? nonnegative(Number(b.balance_raw) / 10 ** decimals) : null);
  if (amount === null || typeof b.address !== 'string') throw unavailable();
  // CoinGecko leaves value_usd empty for tokens it does not value (airdropped look-alikes with no market behind their last price).
  const unvalued = Object.hasOwn(b, 'value_usd') && b.value_usd == null;
  return { mint: native ? SOL.mint : b.address, symbol: native ? 'SOL' : String(b.symbol || 'Token'),
    name: native ? 'Solana' : String(b.name || 'Token'), coinId: native ? SOL.coinId : (b.coingecko_coin_id || null),
    amount, amountString: String(b.balance ?? (b.balance_raw != null && Number.isInteger(decimals) ? `${b.balance_raw}e-${decimals}` : amount)), decimals: Number.isInteger(decimals) && decimals >= 0 && decimals <= 30 ? decimals : undefined,
    priceUsd: nonnegative(b.price_usd), reserveUsd: nonnegative(b.total_reserve_in_usd),
    reportedValueUsd: unvalued ? 0 : nonnegative(b.value_usd) ?? amount * (nonnegative(b.price_usd) || 0), ...(unvalued ? { unvalued: true } : {}) };
}

export async function loadBalances(wallet, client, fresh = false) {
  const rows = new Map();
  let totalValue = 0, totalHoldings = 0;
  for (let page = 1; page <= 5; page++) {
    const body = await client.get(`/onchain/wallets/${wallet}/balances`, { networks: 'solana', per_page: 100, page }, { balances: true, fresh });
    const a = body?.data?.attributes;
    if (!Array.isArray(a?.balances) || nonnegative(a.total_value_usd) === null || nonnegative(a.total_holdings) === null) throw unavailable();
    totalValue = Number(a.total_value_usd);
    totalHoldings = Number(a.total_holdings);
    for (const b of a.balances) {
      if (b.network !== 'solana') continue;
      // A repeated page must not double a wallet's value.
      rows.set(b.address, normalizeBalance(b));
    }
    const covered = reportedTotal(rows);
    if (covered >= totalValue * 0.99 || a.balances.length < 100) break;
  }
  const holdings = new Map();
  for (const h of rows.values()) {
    const previous = holdings.get(h.mint);
    if (previous) {
      const a = decimalToAtomic(previous.amountString, previous.decimals), b = decimalToAtomic(h.amountString, h.decimals);
      previous.amount += h.amount; previous.reportedValueUsd += h.reportedValueUsd;
      previous.amountString = a !== null && b !== null && previous.decimals === h.decimals
        ? `${a + b}e-${h.decimals}` : String(previous.amount);
    }
    else holdings.set(h.mint, { ...h });
  }
  const fetchedValue = reportedTotal(rows);
  return { holdings: [...holdings.values()], notChecked: {
    count: Math.max(0, totalHoldings - rows.size), valueUsd: Math.max(0, totalValue - fetchedValue),
  } };
}

export async function loadTokenPrices(mints, client) {
  const unique = [...new Set(mints.map(m => m === SOL.nativeAddress ? SOL.mint : m))].sort();
  const result = new Map();
  for (let offset = 0; offset < unique.length; offset += 100) {
    const batch = unique.slice(offset, offset + 100);
    const body = await client.get(`/onchain/simple/networks/solana/token_price/${batch.join(',')}`, { include_total_reserve_in_usd: true });
    const a = body?.data?.attributes;
    if (!a?.token_prices || !a.total_reserve_in_usd) throw unavailable();
    for (const mint of batch) result.set(mint, { priceUsd: nonnegative(a.token_prices[mint]), reserveUsd: nonnegative(a.total_reserve_in_usd[mint]) });
  }
  return result;
}

export async function loadStatedHoldings(stated, client, extraMints = []) {
  const amounts = new Map();
  for (const h of stated) {
    const mint = h.mint === SOL.nativeAddress ? SOL.mint : h.mint;
    amounts.set(mint, (amounts.get(mint) || 0) + h.amount);
  }
  const prices = await loadTokenPrices([...amounts.keys(), ...extraMints], client);
  const holdings = [...amounts].map(([mint, amount]) => ({
    ...(TOKENS.find(t => t.mint === mint) || { mint, symbol: 'Token', name: 'Token', coinId: null }),
    amount, ...prices.get(mint),
  }));
  return { holdings, prices, notChecked: { count: 0, valueUsd: 0 } };
}
