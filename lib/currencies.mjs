// Currencies a bill can be in. `target` is the coin the protect step moves the gap into.
// `exchanges` are the local exchanges whose USDT/USDC tickers in this currency count as "local rate".
export const CURRENCIES = Object.freeze([
  { code: 'ARS', name: 'Argentine peso', vs: 'ars', target: 'USDC', exchanges: ['binance', 'bitso'] },
  { code: 'BRL', name: 'Brazilian real', vs: 'brl', target: 'USDC', exchanges: ['binance', 'foxbit'] },
  { code: 'EUR', name: 'Euro', vs: 'eur', target: 'EURC', exchanges: [] },
  { code: 'IDR', name: 'Indonesian rupiah', vs: 'idr', target: 'USDC', exchanges: ['indodax', 'toko_crypto', 'binance'] },
  { code: 'INR', name: 'Indian rupee', vs: 'inr', target: 'USDC', exchanges: ['coindcx', 'wazirx'] },
  { code: 'MXN', name: 'Mexican peso', vs: 'mxn', target: 'USDC', exchanges: ['bitso', 'binance'] },
  { code: 'NGN', name: 'Nigerian naira', vs: 'ngn', target: 'USDC', exchanges: [] },
  { code: 'PHP', name: 'Philippine peso', vs: 'php', target: 'USDC', exchanges: ['coinspro'] },
  { code: 'THB', name: 'Thai baht', vs: 'thb', target: 'USDC', exchanges: ['bitkub', 'binance'] },
  { code: 'TRY', name: 'Turkish lira', vs: 'try', target: 'USDC', exchanges: ['btcturk', 'paribu', 'binance', 'icrypex'] },
]);

export const TARGETS = Object.freeze({
  USDC: { symbol: 'USDC', mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6, coinId: 'usd-coin' },
  EURC: { symbol: 'EURC', mint: 'HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr', decimals: 6, coinId: 'euro-coin' },
});

export const SOL = Object.freeze({ symbol: 'SOL', mint: 'So11111111111111111111111111111111111111112', nativeAddress: '11111111111111111111111111111111', decimals: 9, coinId: 'solana' });

export function currency(code) {
  return CURRENCIES.find(c => c.code === String(code || '').toUpperCase()) || null;
}
