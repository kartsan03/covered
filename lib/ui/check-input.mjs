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
    SE: 'SEK', SG: 'SGD', TW: 'TWD', UA: 'UAH', US: 'USD', VN: 'VND', ZA: 'ZAR',
  };
  const euroArea = ['AT', 'BE', 'BG', 'HR', 'CY', 'EE', 'FI', 'FR', 'DE', 'GR', 'IE',
    'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PT', 'SK', 'SI', 'ES'];
  try {
    const region = new Intl.Locale(locale).region;
    return regions[region] || (euroArea.includes(region) ? 'EUR' : 'USD');
  } catch {
    return 'USD';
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
  const bInput = String(raw?.b ?? raw?.bill ?? '').trim();
  const bRaw = bInput ? normalizeBillAmount(bInput, cRaw) : '';
  const dRaw = String(raw?.d ?? raw?.dueDate ?? '').trim();
  const wRaw = String(raw?.w ?? raw?.wallet ?? '').trim();
  const xRaw = String(raw?.x ?? raw?.exchangeFeePct ?? '').trim().replace(',', '.');

  const cur = lookupCurrency(cRaw);
  if (!cur) {
    errors.currency = 'Choose a currency from the list.';
  }

  let bill = NaN;
  if (!bInput) {
    errors.bill = 'Enter your bill amount.';
  } else if (!bRaw || !isBillAmount(bRaw, cur?.code)) {
    errors.bill = ambiguousBillMessage(bInput, cur?.code) || 'Enter a positive bill amount.';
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

// Thousands groups: one to three digits with no leading zero, then groups of exactly three.
const isGrouped = (text, sep) => text.split(sep).every((part, i) => (i === 0 ? /^[1-9]\d{0,2}$/ : /^\d{3}$/).test(part));
const countOf = (text, char) => text.split(char).length - 1;
// Dinars (KWD, BHD) have three decimals, so the field never adds a thousands comma of its own to them: any comma in
// such an amount was typed and can be a decimal comma.
const threeDecimals = code => currencyDecimals(code) === 3;

/**
 * A three-decimal bill whose one comma could be either mark: BHD 2,500 is 2500 dinars with a thousands comma, or 2.500
 * with a decimal comma, 1,000 times apart. Returns both readings ({ thousands: '2500', decimal: '2.500' }) so the form
 * can ask, or null for any other text. 0,125 is never ambiguous (always 0.125), nor is 2,50 or 1234,567.
 */
export function ambiguousBillAmount(raw, currency) {
  const m = threeDecimals(currency) ? /^([1-9]\d{0,2}),(\d{3})$/.exec(String(raw ?? '').trim()) : null;
  return m ? { thousands: `${m[1]}${m[2]}`, decimal: `${m[1]}.${m[2]}` } : null;
}

/** The question the bill field asks about an ambiguous three-decimal amount, or '' when there is nothing to ask. */
export function ambiguousBillMessage(raw, currency) {
  const both = ambiguousBillAmount(raw, currency);
  return both ? `Did you mean ${both.thousands} or ${both.decimal}? Use a period for decimals or remove the comma.` : '';
}

/**
 * A typed or pasted bill amount as a plain dot-decimal string ("1250.50"), or null when it is malformed or ambiguous.
 * `currency` is the selected bill currency (its decimals decide one comma).
 * 12,50 and 12,5 -> 12.50 and 12.5 (decimal comma); 1.250,50 -> 1250.50; 1,250.50, 1,250 and 12,000 -> 1250.50,
 * 1250 and 12000; 1.250.000 -> 1250000. The field groups thousands with commas as it is typed, so a last comma
 * followed by one or two digits after such groups is a decimal comma too (1,250,50 -> 1250.50).
 * A comma after a lone zero is always decimal (0,125 -> 0.125), and so is one comma in a three-decimal currency that
 * cannot group thousands (KWD 12,5 -> 12.5, KWD 1234,567 -> 1234.567). BHD 2,500 could be 2500 or 2.500, so it is
 * null and the form asks (ambiguousBillAmount): a dinar amount is never silently read 1,000 times smaller or larger.
 * 12,50,10, 1,2,3 and 1.2.3 -> null.
 */
export function normalizeBillAmount(raw, currency) {
  const s = String(raw ?? '').trim();
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const commas = countOf(s, ','), dots = countOf(s, '.');
  if (!commas && dots <= 1) return /^\d+(?:\.\d+)?$/.test(s) ? s : null;
  if (!commas) return isGrouped(s, '.') ? s.replace(/\./g, '') : null;
  if (!dots) {
    if (ambiguousBillAmount(s, currency)) return null;
    const parts = s.split(',');
    const last = parts.at(-1);
    const whole = parts.slice(0, -1).join(',');
    if (parts.length === 2 && /^\d+$/.test(last) && (/^0+$/.test(whole) || (threeDecimals(currency) && last.length <= 3))) return `${whole}.${last}`;
    if (/^\d{1,2}$/.test(last) && (parts.length === 2 || isGrouped(whole, ','))) return `${whole.replace(/,/g, '')}.${last}`;
    return isGrouped(s, ',') ? s.replace(/,/g, '') : null;
  }
  // Both separators: the last one is the decimal mark and appears once; the other one only groups thousands before it.
  const decimal = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
  const group = decimal === ',' ? '.' : ',';
  if (countOf(s, decimal) !== 1) return null;
  const [whole, frac] = s.split(decimal);
  return /^\d+$/.test(frac) && isGrouped(whole, group) ? `${whole.split(group).join('')}.${frac}` : null;
}

/** A bill amount without thousands separators, or the trimmed text when it is not an amount (validation reports it). */
export function stripBillFormatting(raw, currency) {
  return normalizeBillAmount(raw, currency) ?? String(raw ?? '').trim();
}

// Thousands commas for the field; none for a three-decimal currency, where a comma would read as decimals.
function groupThousands(plain, currency) {
  if (threeDecimals(currency)) return plain;
  const dot = plain.indexOf('.');
  const intPart = dot === -1 ? plain : plain.slice(0, dot);
  const fracPart = dot === -1 ? '' : plain.slice(dot);
  return `${intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fracPart}`;
}

/**
 * A complete bill amount (on load, paste or leaving the field) shown with thousands separators and a decimal point.
 * Malformed or ambiguous text stays as typed so validation reports it.
 */
export function formatBillInput(raw, currency) {
  const str = String(raw ?? '');
  const trimmed = str.trim();
  if (!trimmed) return '';
  // A trailing decimal point is still being typed: "1250." shows as "1,250.".
  const open = /^[\d,]+\.$/.test(trimmed);
  const plain = normalizeBillAmount(open ? trimmed.slice(0, -1) : trimmed, currency);
  if (plain == null || (open && plain.includes('.'))) return str;
  return `${groupThousands(plain, currency)}${open ? '.' : ''}`;
}

/**
 * One keystroke in the bill field. Commas the field added itself are regrouped (an edit inside "1,250" gives "12,350"
 * or "120"), but a comma the reader types stays as typed until the amount is complete, because "1,2" can still become
 * "1,25" (a decimal comma) or "1,250" (a thousands group).
 */
export function editBillInput(raw, previous = '', currency) {
  const str = String(raw ?? '');
  const trimmed = str.trim();
  if (!trimmed) return '';
  const before = String(previous ?? '').trim();
  const ours = !threeDecimals(currency) && /^\d{1,3}(?:,\d{3})+(?:\.\d*)?$/.test(before) && countOf(trimmed, ',') <= countOf(before, ',');
  const plain = ours || !trimmed.includes(',') ? trimmed.replace(/,/g, '') : null;
  return plain != null && /^\d+(?:\.\d*)?$/.test(plain) ? groupThousands(plain, currency) : str;
}

/** Build the submitted /check URL with a plain dot-decimal bill amount (b=12.50), read in the bill's own currency. */
export function buildCheckSubmission({ currency, bill, dueDate, wallet, exchangeFeePct }) {
  const params = new URLSearchParams();
  params.set('c', String(currency || '').trim().toUpperCase());
  params.set('b', stripBillFormatting(bill, currency));
  params.set('d', String(dueDate || '').trim());
  params.set('w', String(wallet || '').trim());
  const fee = String(exchangeFeePct ?? '').trim().replace(',', '.');
  if (fee && !/^0+(?:\.0{1,2})?$/.test(fee)) params.set('x', fee);
  return `/check?${params.toString()}`;
}

/** Choose refresh when submitting unchanged inputs on the same URL, push otherwise. */
export function resolveCheckNavigation(targetPath, currentLocation) {
  if (typeof currentLocation === 'string' && currentLocation === targetPath) {
    return { action: 'refresh', path: targetPath };
  }
  return { action: 'push', path: targetPath };
}

/**
 * Build the canonical check-in relative URL: /check?c=ARS&b=450000&d=2026-12-23&w=... An example's check-in names its
 * preset first (/check?s=try&c=TRY&...), so the checker opens that example's replay beside the copied form.
 */
export function buildCheckPath({ currency, bill, dueDate, wallet, exchangeFeePct, preset }) {
  const params = new URLSearchParams();
  if (preset) params.set('s', String(preset).toLowerCase());
  if (currency) params.set('c', String(currency).toUpperCase());
  const cleanBill = bill == null || bill === '' ? '' : stripBillFormatting(bill, currency);
  if (cleanBill !== '') params.set('b', cleanBill);
  if (dueDate) params.set('d', String(dueDate));
  if (wallet) params.set('w', String(wallet));
  if (Number(exchangeFeePct) > 0) params.set('x', String(Number(exchangeFeePct)));
  const qs = params.toString();
  return qs ? `/check?${qs}` : '/check';
}
