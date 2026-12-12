// Records live API responses into data/raw/ (gitignored: CoinGecko terms allow publishing derived results only).
// Run: node --env-file=<path to a file with COINGECKO_API_KEY> scripts/record-fixtures.mjs [wallet ...]
// The key travels only in the request header; this script never prints it, the URL carries no key.
import { mkdir, writeFile } from 'node:fs/promises';
import { JUPITER_BASE as JUP, jupiterHeaders } from '../lib/server/jupiter.mjs';

const KEY = process.env.COINGECKO_API_KEY;
if (!KEY) { console.error('COINGECKO_API_KEY is not set'); process.exit(1); }
const CG = 'https://pro-api.coingecko.com/api/v3';
const OUT = new URL('../data/raw/', import.meta.url);

export const MINTS = {
  SOL: 'So11111111111111111111111111111111111111112',
  USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  EURC: 'HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr',
  PAXG: '5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW',
  JUP: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  BONK: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
};
const COINS = ['solana', 'jupiter-exchange-solana', 'bonk', 'usd-coin', 'euro-coin', 'pax-gold', 'tether'];
const FIAT = ['ars', 'try', 'php', 'ngn', 'idr', 'brl', 'mxn', 'thb', 'inr', 'eur'];
const EXCHANGES = ['bitso', 'binance', 'btcturk', 'paribu', 'coinspro', 'indodax', 'toko_crypto', 'foxbit', 'bitkub',
  'luno', 'yellow', 'wazirx', 'coindcx', 'icrypex'];

let calls = 0;
async function save(name, url, { cg = true, init = {} } = {}) {
  const headers = { accept: 'application/json', ...(cg ? { 'x-cg-pro-api-key': KEY } : {}), ...(init.headers || {}) };
  let status = 0; let body = null;
  try {
    const response = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(20_000) });
    status = response.status; if (cg) calls++;
    const text = await response.text();
    try { body = JSON.parse(text); } catch { body = { non_json: text.slice(0, 500) }; }
  } catch (error) { body = { fetch_error: error.name }; }
  const record = { fetched_at: new Date().toISOString(), url: url.replace(CG, 'CG').replace(JUP, 'JUP'), status, body };
  await writeFile(new URL(`${name}.json`, OUT), JSON.stringify(record, null, 1));
  console.log(`${String(status).padEnd(4)} ${name}`);
  return body;
}

await mkdir(OUT, { recursive: true });
await save('key_usage_before', `${CG}/key`);
await save('simple_price', `${CG}/simple/price?ids=${COINS.join(',')}&vs_currencies=usd,${FIAT.join(',')}&include_last_updated_at=true`);
await save('exchange_rates', `${CG}/exchange_rates`);
for (const coin of ['tether', 'usd-coin']) {
  for (let page = 1; page <= 2; page++) {
    await save(`tickers_${coin}_p${page}`, `${CG}/coins/${coin}/tickers?exchange_ids=${EXCHANGES.join(',')}&page=${page}`);
  }
}
for (const coin of COINS) {
  await save(`chart_${coin}_usd_365d`, `${CG}/coins/${coin}/market_chart?vs_currency=usd&days=365&interval=daily`);
}
for (const fiat of FIAT) {
  await save(`chart_usd-coin_${fiat}_365d`, `${CG}/coins/usd-coin/market_chart?vs_currency=${fiat}&days=365&interval=daily`);
}
await save('chart_euro-coin_ars_365d', `${CG}/coins/euro-coin/market_chart?vs_currency=ars&days=365&interval=daily`);
// Savings note: 3 years of the dollar in each currency, gold and the euro coin.
for (const fiat of FIAT) {
  await save(`chart_usd-coin_${fiat}_1095d`, `${CG}/coins/usd-coin/market_chart?vs_currency=${fiat}&days=1095&interval=daily`);
}
for (const coin of ['pax-gold', 'euro-coin']) {
  await save(`chart_${coin}_usd_1095d`, `${CG}/coins/${coin}/market_chart?vs_currency=usd&days=1095&interval=daily`);
}
// Onchain OHLCV: max 6 months per call, so two pages for a year.
const first = await save('ohlcv_JUP_day_p1', `${CG}/onchain/networks/solana/tokens/${MINTS.JUP}/ohlcv/day?limit=1000&currency=usd`);
const list = first?.data?.attributes?.ohlcv_list;
if (Array.isArray(list) && list.length) {
  const oldest = Math.min(...list.map(row => row[0]));
  await save('ohlcv_JUP_day_p2', `${CG}/onchain/networks/solana/tokens/${MINTS.JUP}/ohlcv/day?limit=1000&currency=usd&before_timestamp=${oldest - 1}`);
}
await save('onchain_token_price_samples', `${CG}/onchain/simple/networks/solana/token_price/${Object.values(MINTS).join(',')}?include_total_reserve_in_usd=true`);
await save('top_holders_JUP', `${CG}/onchain/networks/solana/tokens/${MINTS.JUP}/top_holders`);
for (const [i, wallet] of process.argv.slice(2).entries()) {
  await save(`balances_${i}`, `${CG}/onchain/wallets/${wallet}/balances?networks=solana&per_page=100`);
}
const q = (input, output, amount, mode) => `${JUP}/quote?inputMint=${input}&outputMint=${output}&amount=${amount}&swapMode=${mode}&slippageBps=50&restrictIntermediateTokens=true`;
await save('jup_quote_sol_usdc_exactout_100', q(MINTS.SOL, MINTS.USDC, '100000000', 'ExactOut'), { cg: false, init: { headers: jupiterHeaders() } });
await save('jup_quote_sol_eurc_exactout_100', q(MINTS.SOL, MINTS.EURC, '100000000', 'ExactOut'), { cg: false, init: { headers: jupiterHeaders() } });
await save('jup_quote_sol_paxg_exactout_005', q(MINTS.SOL, MINTS.PAXG, '50000', 'ExactOut'), { cg: false, init: { headers: jupiterHeaders() } });
await save('jup_quote_usdc_paxg_exactin_100', q(MINTS.USDC, MINTS.PAXG, '100000000', 'ExactIn'), { cg: false, init: { headers: jupiterHeaders() } });
await save('key_usage_after', `${CG}/key`);
console.log(`CoinGecko calls: ${calls}`);
