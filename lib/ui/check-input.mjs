// Input parsing & validation for /check and /api/check (shared between pages and API).
import { currency as lookupCurrency, currencyDecimals } from '../currencies.mjs';
import { isPublicKey } from './base58.mjs';
import { addUtcDays, toUtcDateString } from './format.mjs';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_BILL = 1e12;

/** Use only an explicit locale region; a language alone does not identify a currency. */
export function currencyForLocale(locale) {
  const regions = {
    AR: 'ARS', PH: 'PHP', TR: 'TRY', ID: 'IDR', BR: 'BRL', MX: 'MXN',
    TH: 'THB', NG: 'NGN', IN: 'INR',
    AE: 'AED', AU: 'AUD', BD: 'BDT', BH: 'BHD', BM: 'BMD', CA: 'CAD', CH: 'CHF',
    CL: 'CLP', CN: 'CNY', CZ: 'CZK', DK: 'DKK', GB: 'GBP', GE: 'GEL', HK: 'HKD',
    HU: 'HUF', IL: 'ILS', JP: 'JPY', KR: 'KRW', KW: 'KWD', LK: 'LKR', MM: 'MMK',
    MY: 'MYR', NO: 'NOK', NZ: 'NZD', PK: 'PKR', PL: 'PLN', RU: 'RUB', SA: 'SAR',
    SE: 'SEK', SG: 'SGD', TW: 'TWD', UA: 'UAH', VN: 'VND', ZA: 'ZAR',
  };
  const euroArea = ['AT', 'BE', 'BG', 'HR', 'CY', 'EE', 'FI', 'FR', 'DE', 'GR', 'IE',
    'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PT', 'SK', 'SI', 'ES'];
  try {
    const region = new Intl.Locale(locale).region;
    return regions[region] || (euroArea.includes(region) ? 'EUR' : 'ARS');
  } catch {
    return 'ARS';
  }
}

/** Plain decimal amounts with the bill currency's minor units (no exponent notation). */
export function isBillAmount(raw, code) {
  const decimals = currencyDecimals(code);
  return (decimals === 0 ? /^\d+$/ : new RegExp(`^\\d+(?:\\.\\d{1,${decimals}})?$`)).test(raw);
}

export function isValidUtcDate(str) {
  if (typeof str !== 'string') return false;
  const m = DATE_RE.exec(str.trim());
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** Allowed date range for bill due dates: today through +365 days (UTC). */
export function dueDateBounds(nowMs = Date.now()) {
  const today = toUtcDateString(new Date(nowMs));
  return {
    today,
    min: today,
    max: addUtcDays(today, 365),
  };
}

/**
 * Validate raw query/form values { c, b, d, w }.
 * Returns { ok: true, input } or { ok: false, field, code, message, errors }.
 */
export function validateCheckParams(raw, { now = () => Date.now(), requireWallet = true } = {}) {
  const errors = {};
  const cRaw = String(raw?.c ?? raw?.currency ?? '').trim().toUpperCase();
  const bRaw = String(raw?.b ?? raw?.bill ?? '').trim().replace(/,/g, '');
  const dRaw = String(raw?.d ?? raw?.dueDate ?? '').trim();
  const wRaw = String(raw?.w ?? raw?.wallet ?? '').trim();
  const xRaw = String(raw?.x ?? raw?.exchangeFeePct ?? '').trim().replace(',', '.');

  const cur = lookupCurrency(cRaw);
  if (!cur) {
    errors.currency = 'Choose a currency from the list.';
  }

  let bill = NaN;
  if (!bRaw) {
    errors.bill = 'Enter your bill amount.';
  } else if (!isBillAmount(bRaw, cur?.code)) {
    errors.bill = 'Enter a positive bill amount.';
  } else {
    bill = Number(bRaw);
    if (!Number.isFinite(bill) || bill <= 0 || bill > MAX_BILL) {
      errors.bill = 'Enter a positive bill amount.';
    }
  }

  const bounds = dueDateBounds(now());
  if (!dRaw) {
    errors.dueDate = 'Choose when the bill is due.';
  } else if (!isValidUtcDate(dRaw)) {
    errors.dueDate = 'Enter a valid due date.';
  } else if (dRaw < bounds.min || dRaw > bounds.max) {
    errors.dueDate = `Choose a date between today and one year from today.`;
  }

  if (requireWallet) {
    if (!wRaw) {
      errors.wallet = 'Connect a wallet or paste a Solana address.';
    } else if (!isPublicKey(wRaw)) {
      errors.wallet = 'Enter a valid Solana wallet address.';
    }
  } else if (wRaw && !isPublicKey(wRaw)) {
    errors.wallet = 'Enter a valid Solana wallet address.';
  }

  // Optional exchange fee in percent (the cost to turn crypto into local money), 0 to 10.
  let exchangeFeePct = 0;
  if (xRaw) {
    exchangeFeePct = /^\d{1,2}(\.\d{1,2})?$/.test(xRaw) ? Number(xRaw) : NaN;
    if (!(exchangeFeePct >= 0 && exchangeFeePct <= 10)) errors.fee = 'Enter an exchange fee from 0 to 10%.';
  }

  const firstField = Object.keys(errors)[0];
  if (firstField) {
    return {
      ok: false,
      field: firstField,
      code: `INVALID_${firstField.toUpperCase()}`,
      message: errors[firstField],
      errors,
    };
  }

  return {
    ok: true,
    input: {
      currency: cur.code,
      bill,
      dueDate: dRaw,
      wallet: wRaw || null,
      ...(exchangeFeePct > 0 ? { exchangeFeePct } : {}),
    },
  };
}

/** Map a CheckError.code (from engine or validator) to a form field name, or 'form'. */
export function errorCodeToField(code) {
  const upper = String(code || '').toUpperCase();
  if (upper.includes('CURRENCY')) return 'currency';
  if (upper.includes('BILL') || upper.includes('AMOUNT')) return 'bill';
  if (upper.includes('DATE') || upper.includes('DUE')) return 'dueDate';
  if (upper.includes('WALLET') || upper.includes('ADDRESS') || upper.includes('ACCOUNT')) return 'wallet';
  return 'form';
}

/** Strip thousands separators and surrounding whitespace from a typed bill amount. */
export function stripBillFormatting(raw) {
  return String(raw ?? '').trim().replace(/,/g, '');
}

/**
 * Add thousands separators to a typed bill amount while preserving trailing decimals
 * and leaving invalid text untouched so existing validation still reports errors.
 */
export function formatBillInput(raw) {
  const str = String(raw ?? '');
  const trimmed = str.trim();
  if (!trimmed) return '';
  const plain = trimmed.replace(/,/g, '');
  if (!/^\d+(?:\.\d*)?$/.test(plain)) return str;
  const dot = plain.indexOf('.');
  const intPart = dot === -1 ? plain : plain.slice(0, dot);
  const fracPart = dot === -1 ? '' : plain.slice(dot);
  return `${intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fracPart}`;
}

/** Build the submitted /check URL with plain numeric bill amount. */
export function buildCheckSubmission({ currency, bill, dueDate, wallet, exchangeFeePct }) {
  const params = new URLSearchParams();
  params.set('c', String(currency || '').trim().toUpperCase());
  params.set('b', stripBillFormatting(bill));
  params.set('d', String(dueDate || '').trim());
  params.set('w', String(wallet || '').trim());
  if (Number(exchangeFeePct) > 0) params.set('x', String(Number(exchangeFeePct)));
  return `/check?${params.toString()}`;
}

/** Choose refresh when submitting unchanged inputs on the same URL, push otherwise. */
export function resolveCheckNavigation(targetPath, currentLocation) {
  if (typeof currentLocation === 'string' && currentLocation === targetPath) {
    return { action: 'refresh', path: targetPath };
  }
  return { action: 'push', path: targetPath };
}

/** Build the canonical check-in relative URL: /check?c=ARS&b=450000&d=2026-12-23&w=... */
export function buildCheckPath({ currency, bill, dueDate, wallet, exchangeFeePct }) {
  const params = new URLSearchParams();
  if (currency) params.set('c', String(currency).toUpperCase());
  const cleanBill = bill == null || bill === '' ? '' : stripBillFormatting(bill);
  if (cleanBill !== '') params.set('b', cleanBill);
  if (dueDate) params.set('d', String(dueDate));
  if (wallet) params.set('w', String(wallet));
  if (Number(exchangeFeePct) > 0) params.set('x', String(Number(exchangeFeePct)));
  const qs = params.toString();
  return qs ? `/check?${qs}` : '/check';
}
