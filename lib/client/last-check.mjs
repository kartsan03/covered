// Local-only "Since your last check" history stored in localStorage keyed by check-in URL.
// No server storage, no accounts, no cookies.
import { formatDate, formatMoney } from '../ui/format.mjs';

const KEY_PREFIX = 'covered:last:';

function storageKey(checkPath) {
  return `${KEY_PREFIX}${checkPath}`;
}

export function answerToRecord(answer) {
  return {
    asOf: answer?.asOf || new Date().toISOString(),
    currency: answer?.inputs?.currency || '',
    verdict: answer?.verdict || 'short',
    shortBy: Number(answer?.shortBy || 0),
    spare: Number(answer?.spare || 0),
    worstStretch: Number(answer?.funnel?.worstStretch || 0),
  };
}

function sameSnapshot(a, b) {
  if (!a || !b) return false;
  return (
    a.asOf === b.asOf &&
    a.verdict === b.verdict &&
    a.shortBy === b.shortBy &&
    a.spare === b.spare
  );
}

/**
 * Record the current answer in localStorage (keyed by checkPath) and return
 * the previous distinct check record, if one existed on this device.
 */
export function recordAndReadPrevious(checkPath, answer, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage || !checkPath || !answer) return null;
  const current = answerToRecord(answer);
  const key = storageKey(checkPath);
  let stored = null;
  try {
    const raw = storage.getItem(key);
    if (raw) stored = JSON.parse(raw);
  } catch {
    stored = null;
  }

  // Backward-compatible with flat records or { latest, previous }.
  const prevLatest = stored?.latest || (stored?.verdict ? stored : null);
  const prevPrior = stored?.previous || null;

  let previousToShow = null;
  let nextPayload;
  if (!prevLatest) {
    previousToShow = null;
    nextPayload = { latest: current, previous: null };
  } else if (sameSnapshot(prevLatest, current)) {
    previousToShow = prevPrior;
    nextPayload = { latest: prevLatest, previous: prevPrior };
  } else {
    previousToShow = prevLatest;
    nextPayload = { latest: current, previous: prevLatest };
  }

  try {
    storage.setItem(key, JSON.stringify(nextPayload));
  } catch {
    // Ignore quota / privacy mode failures.
  }
  return previousToShow;
}

/** Format "Last check 5 Dec: ARS 62,000 short" or "Last check 5 Dec: Covered, ARS 12,000 to spare". */
export function formatLastCheckLine(record) {
  if (!record || !record.currency) return '';
  const dateStr = formatDate(record.asOf);
  const prefix = dateStr ? `Last check ${dateStr}: ` : 'Last check: ';
  if (record.verdict === 'short') {
    return `${prefix}${formatMoney(record.shortBy, record.currency)} short`;
  }
  if (record.spare > 0) {
    return `${prefix}Covered, ${formatMoney(record.spare, record.currency)} to spare`;
  }
  return `${prefix}Covered`;
}
