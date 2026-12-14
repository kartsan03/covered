// Currencies a bill can be in. `target` is the coin the protect step moves the gap into.
// `exchanges` are the local exchanges whose USDT/USDC tickers in this currency count as "local rate".
export const CURRENCIES = Object.freeze([
  { code: 'AED', name: 'United Arab Emirates dirham', vs: 'aed', target: 'USDC', exchanges: [] },
  { code: 'ARS', name: 'Argentine peso', vs: 'ars', target: 'USDC', exchanges: ['binance', 'bitso'] },
  { code: 'AUD', name: 'Australian dollar', vs: 'aud', target: 'USDC', exchanges: [] },
  { code: 'BDT', name: 'Bangladeshi taka', vs: 'bdt', target: 'USDC', exchanges: [] },
  { code: 'BHD', name: 'Bahraini dinar', vs: 'bhd', target: 'USDC', exchanges: [] },
  { code: 'BMD', name: 'Bermudian dollar', vs: 'bmd', target: 'USDC', exchanges: [] },
  { code: 'BRL', name: 'Brazilian real', vs: 'brl', target: 'USDC', exchanges: ['binance', 'foxbit'] },
  { code: 'CAD', name: 'Canadian dollar', vs: 'cad', target: 'USDC', exchanges: [] },
  { code: 'CHF', name: 'Swiss franc', vs: 'chf', target: 'USDC', exchanges: [] },
  { code: 'CLP', name: 'Chilean peso', vs: 'clp', target: 'USDC', exchanges: [] },
  { code: 'CNY', name: 'Chinese yuan', vs: 'cny', target: 'USDC', exchanges: [] },
  { code: 'CZK', name: 'Czech koruna', vs: 'czk', target: 'USDC', exchanges: [] },
  { code: 'DKK', name: 'Danish krone', vs: 'dkk', target: 'USDC', exchanges: [] },
  { code: 'EUR', name: 'Euro', vs: 'eur', target: 'EURC', exchanges: [] },
  { code: 'GBP', name: 'Pound sterling', vs: 'gbp', target: 'USDC', exchanges: [] },
  { code: 'GEL', name: 'Georgian lari', vs: 'gel', target: 'USDC', exchanges: [] },
  { code: 'HKD', name: 'Hong Kong dollar', vs: 'hkd', target: 'USDC', exchanges: [] },
  { code: 'HUF', name: 'Hungarian forint', vs: 'huf', target: 'USDC', exchanges: [] },
  { code: 'IDR', name: 'Indonesian rupiah', vs: 'idr', target: 'USDC', exchanges: ['indodax', 'toko_crypto', 'binance'] },
  { code: 'ILS', name: 'Israeli new shekel', vs: 'ils', target: 'USDC', exchanges: [] },
  { code: 'INR', name: 'Indian rupee', vs: 'inr', target: 'USDC', exchanges: ['coindcx', 'wazirx'] },
  { code: 'JPY', name: 'Japanese yen', vs: 'jpy', target: 'USDC', exchanges: [] },
  { code: 'KRW', name: 'South Korean won', vs: 'krw', target: 'USDC', exchanges: ['upbit', 'korbit', 'coinone'] },
  { code: 'KWD', name: 'Kuwaiti dinar', vs: 'kwd', target: 'USDC', exchanges: [] },
  { code: 'LKR', name: 'Sri Lankan rupee', vs: 'lkr', target: 'USDC', exchanges: [] },
  { code: 'MMK', name: 'Myanmar kyat', vs: 'mmk', target: 'USDC', exchanges: [] },
  { code: 'MXN', name: 'Mexican peso', vs: 'mxn', target: 'USDC', exchanges: ['bitso', 'binance'] },
  { code: 'MYR', name: 'Malaysian ringgit', vs: 'myr', target: 'USDC', exchanges: [] },
  { code: 'NGN', name: 'Nigerian naira', vs: 'ngn', target: 'USDC', exchanges: ['luno'] },
  { code: 'NOK', name: 'Norwegian krone', vs: 'nok', target: 'USDC', exchanges: [] },
  { code: 'NZD', name: 'New Zealand dollar', vs: 'nzd', target: 'USDC', exchanges: [] },
  { code: 'PHP', name: 'Philippine peso', vs: 'php', target: 'USDC', exchanges: ['coinspro'] },
  { code: 'PKR', name: 'Pakistani rupee', vs: 'pkr', target: 'USDC', exchanges: [] },
  { code: 'PLN', name: 'Polish zloty', vs: 'pln', target: 'USDC', exchanges: [] },
  { code: 'RUB', name: 'Russian ruble', vs: 'rub', target: 'USDC', exchanges: [] },
  { code: 'SAR', name: 'Saudi riyal', vs: 'sar', target: 'USDC', exchanges: [] },
  { code: 'SEK', name: 'Swedish krona', vs: 'sek', target: 'USDC', exchanges: [] },
  { code: 'SGD', name: 'Singapore dollar', vs: 'sgd', target: 'USDC', exchanges: [] },
  { code: 'THB', name: 'Thai baht', vs: 'thb', target: 'USDC', exchanges: ['bitkub', 'binance'] },
  { code: 'TRY', name: 'Turkish lira', vs: 'try', target: 'USDC', exchanges: ['btcturk', 'paribu', 'binance', 'icrypex'] },
  { code: 'TWD', name: 'New Taiwan dollar', vs: 'twd', target: 'USDC', exchanges: [] },
  { code: 'UAH', name: 'Ukrainian hryvnia', vs: 'uah', target: 'USDC', exchanges: ['whitebit'] },
  { code: 'USD', name: 'US dollar', vs: 'usd', target: 'USDC', exchanges: [] },
  { code: 'VND', name: 'Vietnamese dong', vs: 'vnd', target: 'USDC', exchanges: [] },
  { code: 'ZAR', name: 'South African rand', vs: 'zar', target: 'USDC', exchanges: [] },
]);

/** ISO minor units for the supported currencies that differ from two decimal places. */
export function currencyDecimals(code) {
  return ({ BHD: 3, KWD: 3, CLP: 0, JPY: 0, KRW: 0, VND: 0 })[String(code || '').toUpperCase()] ?? 2;
}

export const TARGETS = Object.freeze({
  USDC: { symbol: 'USDC', mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6, coinId: 'usd-coin' },
  EURC: { symbol: 'EURC', mint: 'HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr', decimals: 6, coinId: 'euro-coin' },
});

export const SOL = Object.freeze({ symbol: 'SOL', mint: 'So11111111111111111111111111111111111111112', nativeAddress: '11111111111111111111111111111111', decimals: 9, coinId: 'solana' });

export function currency(code) {
  return CURRENCIES.find(c => c.code === String(code || '').toUpperCase()) || null;
}
