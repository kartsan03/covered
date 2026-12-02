// Strict query validation and URL builder for /card share images (never includes wallet addresses).
import { currency as lookupCurrency } from '../currencies.mjs';
import { isValidUtcDate } from './check-input.mjs';

const MAX_PARAM_LEN = 20;
const NUM_RE = /^\d+(?:\.\d{1,2})?$/;
const MAX_AMOUNT = 1e12;

function parseBoundedAmount(raw, { allowZero = false } = {}) {
  if (raw == null || raw === '') return null;
  if (typeof raw !== 'string' || raw.length > MAX_PARAM_LEN || !NUM_RE.test(raw)) return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n > MAX_AMOUNT) return undefined;
  if (allowZero ? n < 0 : n <= 0) return undefined;
  return n;
}

/**
 * Parse and validate /card query parameters.
 * Supported params: c (currency), b (bill), d (due YYYY-MM-DD), short, spare, before.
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

  const bill = parseBoundedAmount(sp.get('b'), { allowZero: false });
  if (bill === null || bill === undefined) return { ok: false, message: 'Invalid bill amount.' };

  const dueDate = (sp.get('d') || '').trim();
  if (!isValidUtcDate(dueDate)) return { ok: false, message: 'Invalid due date.' };

  const shortBy = parseBoundedAmount(sp.get('short'), { allowZero: false });
  if (shortBy === undefined) return { ok: false, message: 'Invalid shortfall amount.' };

  const spare = parseBoundedAmount(sp.get('spare'), { allowZero: true });
  if (spare === undefined) return { ok: false, message: 'Invalid spare amount.' };

  if (shortBy != null && spare != null) {
    return { ok: false, message: 'Provide either short or spare, not both.' };
  }
  if (shortBy == null && spare == null) {
    return { ok: false, message: 'Provide short or spare.' };
  }

  const beforeShort = parseBoundedAmount(sp.get('before'), { allowZero: false });
  if (beforeShort === undefined) return { ok: false, message: 'Invalid before amount.' };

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
    },
  };
}

/** Build a relative /card URL from an answer (and optional before shortfall). Never adds wallet. */
export function buildCardPath(answer, { beforeShort } = {}) {
  const params = new URLSearchParams();
  params.set('c', String(answer.inputs.currency).toUpperCase());
  params.set('b', String(answer.inputs.bill));
  params.set('d', String(answer.inputs.dueDate));
  if (answer.verdict === 'short') {
    params.set('short', String(Math.round(answer.shortBy)));
  } else {
    params.set('spare', String(Math.round(answer.spare || 0)));
  }
  if (beforeShort != null && Number.isFinite(Number(beforeShort)) && Number(beforeShort) > 0) {
    params.set('before', String(Math.round(Number(beforeShort))));
  }
  return `/card?${params.toString()}`;
}
