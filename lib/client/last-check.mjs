// Local-only "Since your last check" history stored in localStorage keyed by check-in URL.
// No server storage, no accounts, no cookies.
import { isPublicKey } from '../ui/base58.mjs';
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
    savedAt: Date.now(),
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

function defaultStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Record the current answer in localStorage (keyed by checkPath) and return
 * the previous distinct check record, if one existed on this device.
 */
export function recordAndReadPrevious(checkPath, answer, storage = defaultStorage()) {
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

/** Read the URL of the most recently checked valid wallet from existing last-check storage. */
export function readLastCheckPath(storage = defaultStorage()) {
  if (!storage) return '';
  let keys = [];
  try {
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (typeof key === 'string' && key.startsWith(KEY_PREFIX)) keys.push(key);
      }
    }
  } catch {
    return '';
  }

  let bestPath = '';
  let bestAsOf = -Infinity;
  let bestSavedAt = -Infinity;

  for (const key of keys) {
    const path = key.slice(KEY_PREFIX.length);
    if (!path.startsWith('/check?')) continue;
    const qIndex = path.indexOf('?');
    if (qIndex === -1) continue;
    const wallet = new URLSearchParams(path.slice(qIndex + 1)).get('w')?.trim() || '';
    if (!isPublicKey(wallet)) continue;

    let latest = null;
    try {
      const raw = storage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      latest = parsed?.latest || (parsed?.verdict ? parsed : null);
    } catch {
      continue;
    }
    if (!latest) continue;

    const asOfMs = Date.parse(latest.asOf || '');
    const asOfScore = Number.isFinite(asOfMs) ? asOfMs : -Infinity;
    const savedAtScore = Number.isFinite(Number(latest.savedAt)) ? Number(latest.savedAt) : -Infinity;

    if (
      !bestPath ||
      asOfScore > bestAsOf ||
      (asOfScore === bestAsOf && savedAtScore >= bestSavedAt)
    ) {
      bestPath = path;
      bestAsOf = asOfScore;
      bestSavedAt = savedAtScore;
    }
  }

  return bestPath;
}

/** Read the most recently checked valid Solana wallet from existing last-check storage. */
export function readLastCheckedWallet(storage = defaultStorage()) {
  const path = readLastCheckPath(storage);
  return new URLSearchParams(path.slice(path.indexOf('?') + 1)).get('w')?.trim() || '';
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
