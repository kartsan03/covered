// Strict query validation and URL builder for /card share images (never includes wallet addresses).
import { currency as lookupCurrency, currencyDecimals } from '../currencies.mjs';
import { isBillAmount, isValidUtcDate } from './check-input.mjs';
import { partialCheckParts } from './format.mjs';
import { decodeDrawdown, encodeDrawdown } from './drawdown.mjs';

const MAX_PARAM_LEN = 20;
const MAX_AMOUNT = 1e12;

function stretchCounts(n, m) {
  return Number.isInteger(n) && Number.isInteger(m) && n >= 0 && n <= m && m <= 365
    ? { shortStretches: n, windowsChecked: m } : {};
}

function parseStretchCounts(sp) {
  if (['n', 'm'].some(key => sp.getAll(key).length !== 1 || sp.get(key).length > MAX_PARAM_LEN || !/^\d+$/.test(sp.get(key)))) return {};
  return stretchCounts(Number(sp.get('n')), Number(sp.get('m')));
}

function parseDropCount(sp) {
  const raw = sp.get('drops');
  if (!(sp.getAll('drops').length === 1 && /^\d{1,3}$/.test(raw) && Number(raw) <= 365)) return {};
  const drops = Number(raw), od = sp.get('od');
  // od: how many of those drops show in real prices (no stand-in); only kept when it is a valid count.
  const observed = sp.getAll('od').length === 1 && /^\d{1,3}$/.test(od) && Number(od) <= drops ? { observedDrops: Number(od) } : {};
  return { drops, ...observed };
}

function parseBoundedAmount(raw, code, { allowZero = false } = {}) {
  if (raw == null || raw === '') return null;
  if (typeof raw !== 'string' || raw.length > MAX_PARAM_LEN || !isBillAmount(raw, code)) return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n > MAX_AMOUNT) return undefined;
  if (allowZero ? n < 0 : n <= 0) return undefined;
  return n;
}

/**
 * Parse and validate /card query parameters.
 * Supported params: c (currency), b (bill), d (due YYYY-MM-DD), short, spare, before,
 * optional n (short stretches), m (all stretches), drops (separate drops) and ex=1 (an example wallet, labelled on the
 * card). Optional v contains plot coordinates with the same stretch count. Invalid optional values are ignored.
 * Any wallet param is explicitly ignored and never returned.
 * Empty query returns a default summary card state (for Blink icon / direct hit).
 */
export function parseCardQuery(searchParams) {
  const sp = searchParams instanceof URLSearchParams ? searchParams : new URLSearchParams(searchParams || '');
  const hasAny = ['c', 'b', 'd', 'short', 'spare', 'before'].some(k => sp.has(k));

  if (!hasAny) {
    return {
      ok: true,
      card: {
        mode: 'default',
        currency: 'ARS',
        bill: null,
        dueDate: null,
        verdict: 'default',
        shortBy: 0,
        spare: 0,
        beforeShort: null,
      },
    };
  }

  for (const key of ['c', 'b', 'd', 'short', 'spare', 'before']) {
    if (sp.getAll(key).length > 1) {
      return { ok: false, message: `Duplicate parameter: ${key}` };
    }
    const v = sp.get(key);
    if (v != null && v.length > MAX_PARAM_LEN) {
      return { ok: false, message: `Parameter too long: ${key}` };
    }
  }

  const cRaw = (sp.get('c') || '').trim().toUpperCase();
  const cur = lookupCurrency(cRaw);
  if (!cur) return { ok: false, message: 'Invalid currency.' };

  const bill = parseBoundedAmount(sp.get('b'), cur.code, { allowZero: false });
  if (bill === null || bill === undefined) return { ok: false, message: 'Invalid bill amount.' };

  const dueDate = (sp.get('d') || '').trim();
  if (!isValidUtcDate(dueDate)) return { ok: false, message: 'Invalid due date.' };

  const shortBy = parseBoundedAmount(sp.get('short'), cur.code, { allowZero: false });
  if (shortBy === undefined) return { ok: false, message: 'Invalid shortfall amount.' };

  const spare = parseBoundedAmount(sp.get('spare'), cur.code, { allowZero: true });
  if (spare === undefined) return { ok: false, message: 'Invalid spare amount.' };

  if (shortBy != null && spare != null) {
    return { ok: false, message: 'Provide either short or spare, not both.' };
  }
  if (shortBy == null && spare == null) {
    return { ok: false, message: 'Provide short or spare.' };
  }

  const beforeShort = parseBoundedAmount(sp.get('before'), cur.code, { allowZero: false });
  if (beforeShort === undefined) return { ok: false, message: 'Invalid before amount.' };

  const counts = parseStretchCounts(sp);
  const chart = sp.getAll('v').length === 1 ? decodeDrawdown(sp.get('v'), counts.windowsChecked) : null;
  return {
    ok: true,
    card: {
      mode: 'answer',
      currency: cur.code,
      bill,
      dueDate,
      verdict: shortBy != null ? 'short' : 'covered',
      shortBy: shortBy ?? 0,
      spare: spare ?? 0,
      beforeShort: beforeShort ?? null,
      ...counts,
      ...(chart ? { chart } : {}),
      ...parseDropCount(sp),
      ...(sp.getAll('ex').length === 1 && sp.get('ex') === '1' ? { sample: true } : {}),
      // pc=1: a covered answer from a partial check (a Solana read, a Jupiter price or the rate was missing).
      ...(shortBy == null && sp.getAll('pc').length === 1 && sp.get('pc') === '1' ? { partial: true } : {}),
    },
  };
}

/** Build a relative /card URL from an answer (and optional before shortfall). Never adds wallet. */
export function buildCardPath(answer, { beforeShort, wave } = {}) {
  const params = new URLSearchParams();
  const decimals = currencyDecimals(answer.inputs.currency);
  const rounded = value => String(Number(Number(value).toFixed(decimals)));
  params.set('c', String(answer.inputs.currency).toUpperCase());
  params.set('b', String(answer.inputs.bill));
  params.set('d', String(answer.inputs.dueDate));
  if (answer.verdict === 'short') {
    params.set('short', rounded(Math.max(10 ** -decimals, answer.shortBy)));
  } else {
    params.set('spare', rounded(answer.spare || 0));
  }
  if (beforeShort != null && Number.isFinite(Number(beforeShort)) && Number(beforeShort) > 0) {
    params.set('before', rounded(Math.max(10 ** -decimals, Number(beforeShort))));
  }
  const counts = stretchCounts(answer.funnel?.shortStretches, answer.funnel?.windowsChecked);
  if (Array.isArray(answer.funnel?.shortDrops)) {
    params.set('drops', String(answer.funnel.shortDrops.length));
    const drops = answer.funnel.shortDrops;
    if (drops.length && drops.every(d => typeof d?.observed === 'boolean')) params.set('od', String(drops.filter(d => d.observed).length));
  }
  if (counts.windowsChecked > 0) {
    params.set('n', String(counts.shortStretches));
    params.set('m', String(counts.windowsChecked));
    const series = wave?.values || answer.funnel?.stretchValues;
    if (series?.length === counts.windowsChecked) {
      const encoded = encodeDrawdown(series, wave?.after || answer.protect?.after?.stretchValues, Number(answer.inputs.bill));
      if (encoded) params.set('v', encoded);
    }
  }
  if (answer.inputs.kind === 'sample') params.set('ex', '1');
  if (answer.verdict !== 'short' && partialCheckParts(answer).length) params.set('pc', '1');
  return `/card?${params.toString()}`;
}
