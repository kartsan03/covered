// Pure cohort validation, currency lookup, and formatting helpers (usable on server and client).

export const COHORT_CURRENCIES = Object.freeze(['ARS', 'TRY', 'PHP', 'NGN', 'USD', 'EUR']);

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidIsoDate(str) {
  if (typeof str !== 'string') return false;
  const m = DATE_RE.exec(str);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function isValidSensitivityEntry(entry) {
  return Boolean(
    entry &&
    typeof entry === 'object' &&
    Number.isFinite(entry.holdingsToBill) &&
    entry.holdingsToBill > 0 &&
    Number.isFinite(entry.pctShort) &&
    entry.pctShort >= 0 &&
    entry.pctShort <= 100 &&
    Number.isInteger(entry.walletsShort) &&
    entry.walletsShort >= 0 &&
    Number.isInteger(entry.walletsChecked) &&
    entry.walletsChecked > 0 &&
    entry.walletsShort <= entry.walletsChecked,
  );
}

function isValidCurrencyRow(row) {
  if (!row || typeof row !== 'object') return false;
  if (!Number.isInteger(row.walletsChecked) || row.walletsChecked <= 0) return false;
  if (!Number.isInteger(row.walletsShort) || row.walletsShort < 0 || row.walletsShort > row.walletsChecked) return false;
  if (!Number.isFinite(row.pctShort) || row.pctShort < 0 || row.pctShort > 100) return false;
  if (!Array.isArray(row.sensitivity) || !row.sensitivity.every(isValidSensitivityEntry)) return false;
  const has125 = row.sensitivity.some(s => s.holdingsToBill === 1.25);
  const has2 = row.sensitivity.some(s => s.holdingsToBill === 2);
  return has125 && has2;
}

function isValidDropped(dropped) {
  if (dropped === undefined) return true;
  if (!dropped || typeof dropped !== 'object' || Array.isArray(dropped)) return false;
  return ['underMinimum', 'overMaximum', 'shortHistory'].every(
    key => Number.isInteger(dropped[key]) && dropped[key] >= 0,
  );
}

/** Validate a cohort JSON object. Returns the object when valid, or null if missing/malformed. */
export function validateCohort(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const meta = data._meta;
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null;
  if (!isValidIsoDate(meta.date)) return null;
  if (!Number.isInteger(meta.walletsKept) || meta.walletsKept <= 0) return null;
  if (!Number.isFinite(meta.holdingsToBill) || meta.holdingsToBill <= 0) return null;
  if (!Number.isInteger(meta.windowDays) || meta.windowDays <= 0) return null;

  const filters = meta.filters;
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) return null;
  const showUsd = filters.walletShowsUsd;
  if (
    !showUsd ||
    typeof showUsd !== 'object' ||
    !Number.isFinite(showUsd.min) ||
    !Number.isFinite(showUsd.max) ||
    showUsd.min < 0 ||
    showUsd.max <= showUsd.min
  ) {
    return null;
  }
  if (!Number.isInteger(filters.minimumHistoryDays) || filters.minimumHistoryDays <= 0) return null;
  if (!Number.isFinite(filters.minimumHistorySaleShare) || filters.minimumHistorySaleShare <= 0 || filters.minimumHistorySaleShare > 1) {
    return null;
  }
  if (!isValidDropped(meta.dropped)) return null;

  // USD is required as the universal fallback row; any present cohort currency row must also be valid.
  if (!isValidCurrencyRow(data.USD)) return null;
  for (const code of COHORT_CURRENCIES) {
    if (code in data && !isValidCurrencyRow(data[code])) return null;
  }

  return data;
}

/** Pick the cohort row matching the selected bill currency, falling back to USD for other currencies. */
export function cohortRowForCurrency(cohort, currencyCode) {
  if (!cohort || typeof cohort !== 'object') return null;
  const code = String(currencyCode || '').trim().toUpperCase();
  if (COHORT_CURRENCIES.includes(code) && isValidCurrencyRow(cohort[code])) {
    return { code, row: cohort[code], fallbackToUsd: false };
  }
  if (isValidCurrencyRow(cohort.USD)) {
    return { code: 'USD', row: cohort.USD, fallbackToUsd: true };
  }
  return null;
}

/** Read a sensitivity entry's pctShort for a given holdingsToBill multiplier (e.g. 2 or 1.25). */
export function sensitivityPct(row, holdingsToBill) {
  const entry = row?.sensitivity?.find(s => s.holdingsToBill === holdingsToBill);
  return entry && Number.isFinite(entry.pctShort) ? entry.pctShort : null;
}

/** Format a cohort percentage cleanly as a whole percent (e.g. 67.14 -> "67%", 8.57 -> "9%"). */
export function formatCohortPct(pct) {
  const n = Number(pct);
  if (!Number.isFinite(n)) return '';
  if (n > 0 && n < 0.5) return '<1%';
  return `${Math.round(n)}%`;
}

// Runs that join CoinGecko's four pool lists read 10 pages of each (the API's last page); the published file names
// the lists but not the page count, so the command fills it in. Single-list runs record their pages.
const WIDE_PAGES = 10;

/** How the pools were found, in words: the one 24-hour-volume list, or the four lists joined. */
export function cohortPoolSource(meta) {
  const f = meta?.filters || {};
  const pools = Number.isInteger(meta?.poolsUsed) ? meta.poolsUsed.toLocaleString('en-US') : null;
  const trades = Number.isInteger(f.tradeVolumeMinUsd) && f.tradeVolumeMinUsd > 0 ? `, counting trades of $${f.tradeVolumeMinUsd} or more` : '';
  if (Array.isArray(f.poolDiscovery) && f.poolDiscovery.length > 1) {
    return `${pools ? `${pools} busy` : 'busy'} Solana pools, found through ${f.poolDiscovery.length} CoinGecko pool lists (24-hour volume, 24-hour trade count, trending pools and the top pools of the busiest tokens)${trades}`;
  }
  return `${pools ? `the ${pools}` : 'the'} busiest Solana pools on CoinGecko${trades}`;
}

/** The command that draws a fresh selection the same way as the published one. */
export function cohortRebuildCommand(meta) {
  const f = meta?.filters;
  if (!meta || !f) return null;
  const wide = Array.isArray(f.poolDiscovery) && f.poolDiscovery.length > 1;
  const pages = Array.isArray(f.poolPages) ? f.poolPages.length : wide ? WIDE_PAGES : 2;
  return ['node scripts/build-cohort.mjs', `--wallets ${f.requestedWallets}`, `--candidates ${f.maximumCandidates}`,
    `--pools ${meta.poolsUsed}`, `--pages ${pages}`,
    ...(wide ? ['--discovery wide'] : []),
    ...(Number.isInteger(f.tradeVolumeMinUsd) && f.tradeVolumeMinUsd > 0 ? [`--min-trade-usd ${f.tradeVolumeMinUsd}`] : []),
    ...(Number.isInteger(meta.callBudget) ? [`--budget ${meta.callBudget}`] : []), `--seed ${meta.seed}`].join(' ');
}
