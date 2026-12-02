// Input parsing & validation for /check and /api/check (shared between pages and API).
import { currency as lookupCurrency } from '../currencies.mjs';
import { isPublicKey } from './base58.mjs';
import { addUtcDays, toUtcDateString } from './format.mjs';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_BILL = 1e12;

/** Use only an explicit locale region; a language alone does not identify a currency. */
export function currencyForLocale(locale) {
  const regions = {
    AR: 'ARS', PH: 'PHP', TR: 'TRY', ID: 'IDR', BR: 'BRL', MX: 'MXN',
    TH: 'THB', NG: 'NGN', IN: 'INR',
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

  const cur = lookupCurrency(cRaw);
  if (!cur) {
    errors.currency = 'Choose a currency from the list.';
  }

  let bill = NaN;
  if (!bRaw) {
    errors.bill = 'Enter your bill amount.';
  } else if (!/^\d+(?:\.\d{1,2})?$/.test(bRaw)) {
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

/** Build the canonical check-in relative URL: /check?c=ARS&b=450000&d=2026-12-23&w=... */
export function buildCheckPath({ currency, bill, dueDate, wallet }) {
  const params = new URLSearchParams();
  if (currency) params.set('c', String(currency).toUpperCase());
  if (bill != null && bill !== '') params.set('b', String(bill));
  if (dueDate) params.set('d', String(dueDate));
  if (wallet) params.set('w', String(wallet));
  const qs = params.toString();
  return qs ? `/check?${qs}` : '/check';
}
