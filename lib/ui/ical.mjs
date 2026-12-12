// RFC 5545 iCalendar generator for weekly bill check-in reminders.
import { currency as lookupCurrency } from '../currencies.mjs';
import { isPublicKey } from './base58.mjs';
import { isBillAmount, isValidUtcDate } from './check-input.mjs';
import { addUtcDays, formatDate, formatMoney, toUtcDateString } from './format.mjs';

const encoder = new TextEncoder();

/** Escape text for RFC 5545 TEXT properties (SUMMARY, DESCRIPTION). */
export function escapeIcalText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * Fold one iCalendar content line to at most 75 UTF-8 octets per line (RFC 5545 §3.1).
 * Continuation lines begin with CRLF + single space (counted as 1 octet on continuation lines).
 */
export function foldIcalLine(line) {
  const clean = String(line).replace(/[\r\n]/g, '');
  if (encoder.encode(clean).length <= 75) return clean;

  const chunks = [];
  let current = '';
  let currentBytes = 0;
  let limit = 75;

  for (const char of clean) {
    const charBytes = encoder.encode(char).length;
    if (currentBytes + charBytes > limit && current.length > 0) {
      chunks.push(current);
      current = char;
      currentBytes = charBytes;
      limit = 74; // Reserve 1 octet for the leading space on continuation lines.
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks.join('\r\n ');
}

// FNV-1a over the UTF-8 bytes, 64 bits: a stable id from text, the same in the browser and on the server.
function hash64(text) {
  let h = 0xcbf29ce484222325n;
  for (const byte of encoder.encode(text)) h = ((h ^ BigInt(byte)) * 0x100000001b3n) & 0xffffffffffffffffn;
  return h.toString(16).padStart(16, '0');
}

function compactDate(isoDate) {
  return isoDate.replace(/-/g, '');
}

function formatDtstamp(nowMs) {
  const d = new Date(nowMs);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/** Calendar dates are all-day dates; their weekday must not shift with the reader's zone. */
export function formatReminderMessage(startDate, dueDate) {
  if (!isValidUtcDate(startDate) || !isValidUtcDate(dueDate)) return '';
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' })
    .format(new Date(`${startDate}T00:00:00Z`));
  return `Saved covered-reminder.ics. Open it to add a reminder every ${weekday} until ${formatDate(dueDate)}. It includes a link back to this check.`;
}

/** Validate query params and build the check-in URL + RFC 5545 calendar body. */
export function buildReminderIcs({ currency, bill, dueDate, wallet, exchangeFeePct, preset, origin, now = () => Date.now() }) {
  const cur = lookupCurrency(currency);
  if (!cur) return { ok: false, status: 400, message: 'Choose a supported currency.' };

  const billStr = String(bill ?? '').trim();
  const billNum = Number(billStr);
  if (!isBillAmount(billStr, cur.code) || !Number.isFinite(billNum) || billNum <= 0 || billNum > 1e12) {
    return { ok: false, status: 400, message: 'Enter a positive bill amount.' };
  }

  const due = String(dueDate ?? '').trim();
  if (!isValidUtcDate(due)) {
    return { ok: false, status: 400, message: 'Enter a valid due date.' };
  }

  const walletStr = String(wallet ?? '').trim();
  if (walletStr && !isPublicKey(walletStr)) {
    return { ok: false, status: 400, message: 'Enter a valid Solana wallet address.' };
  }

  // An example's reminder names its preset (s=try), so the link opens that example's replay, not the default one.
  const presetStr = String(preset ?? '').trim().toLowerCase();
  if (presetStr && !/^[a-z0-9-]{1,24}$/.test(presetStr)) {
    return { ok: false, status: 400, message: 'Choose a valid example.' };
  }

  // The optional exchange fee, as the check validates it: 0 to 10% with up to two decimals.
  const feeStr = String(exchangeFeePct ?? '').trim().replace(',', '.');
  const fee = feeStr ? (/^\d{1,2}(\.\d{1,2})?$/.test(feeStr) ? Number(feeStr) : NaN) : 0;
  if (!(fee >= 0 && fee <= 10)) {
    return { ok: false, status: 400, message: 'Enter an exchange fee from 0 to 10%.' };
  }

  let parsedOrigin;
  try {
    parsedOrigin = new URL(origin);
    if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
      return { ok: false, status: 400, message: 'Invalid origin.' };
    }
  } catch {
    return { ok: false, status: 400, message: 'Invalid origin.' };
  }

  const nowMs = now();
  const today = toUtcDateString(new Date(nowMs));
  if (due < today) {
    return { ok: false, status: 400, message: 'Due date has already passed.' };
  }

  const nextWeek = addUtcDays(today, 7);
  const startDate = nextWeek <= due ? nextWeek : due;
  const endDate = addUtcDays(startDate, 1);

  const checkParams = new URLSearchParams({
    ...(presetStr ? { s: presetStr } : {}),
    c: cur.code,
    b: billStr,
    d: due,
  });
  if (walletStr) checkParams.set('w', walletStr);
  if (fee > 0) checkParams.set('x', String(fee));
  const checkUrl = `${parsedOrigin.origin}/check?${checkParams.toString()}`;

  // One event per bill: the id changes with any check parameter (currency, amount, due date, fee, full address, example) and
  // stays the same when the same check is saved again, so a calendar updates it instead of adding a copy.
  const uidHost = parsedOrigin.hostname || 'covered.local';
  const uidKey = [cur.code, String(billNum), due, String(fee), walletStr, ...(presetStr ? [presetStr] : [])].join('|');
  const uid = `covered-${cur.code.toLowerCase()}-${compactDate(due)}-${hash64(uidKey)}@${uidHost}`;

  const desc = `Check if your ${formatMoney(billNum, cur.code)} bill (due ${formatDate(due)}) is still covered.\n${checkUrl}`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Covered//Weekly Bill Check//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatDtstamp(nowMs)}`,
    `DTSTART;VALUE=DATE:${compactDate(startDate)}`,
    `DTEND;VALUE=DATE:${compactDate(endDate)}`,
    `RRULE:FREQ=WEEKLY;UNTIL=${compactDate(due)}`,
    `SUMMARY:${escapeIcalText('Check my bill is still covered')}`,
    `DESCRIPTION:${escapeIcalText(desc)}`,
    `URL:${checkUrl}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const body = lines.map(foldIcalLine).join('\r\n') + '\r\n';
  return { ok: true, body, startDate, dueDate: due, checkUrl };
}
