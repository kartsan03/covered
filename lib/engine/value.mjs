import { unavailable } from './errors.mjs';

export function nonnegative(value) {
  const n = value == null || value === '' ? NaN : Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Decimal text to atomic units without multiplying through a floating-point number. */
export function decimalToAtomic(raw, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 30) return null;
  const m = /^(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(String(raw));
  if (!m) return null;
  const shift = decimals + Number(m[3] || 0) - (m[2] || '').length;
  if (!Number.isSafeInteger(shift) || Math.abs(shift) > 400) return null;
  const digits = BigInt(m[1] + (m[2] || ''));
  return shift >= 0 ? digits * 10n ** BigInt(shift) : digits / 10n ** BigInt(-shift);
}

export function saleCap(amount, priceUsd, reserveUsd) {
  if (!(priceUsd > 0) || !Number.isFinite(priceUsd)) return { valueUsd: 0, couldSellUsd: 0, impactPct: null, reason: 'no price on CoinGecko: counted as zero' };
  const valueUsd = amount * priceUsd;
  if (!Number.isFinite(valueUsd) || amount < 0) throw unavailable();
  if (!(reserveUsd > 0) || !Number.isFinite(reserveUsd)) return { valueUsd, couldSellUsd: 0, impactPct: null, reason: 'no market to sell into: counted as zero' };
  const q = reserveUsd / 2;
  return { valueUsd, couldSellUsd: valueUsd * (q / (q + valueUsd)), impactPct: valueUsd / (q + valueUsd) * 100, reason: null };
}
