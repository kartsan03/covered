// Display formatters for Covered (numbers, money, tokens, dates, rate lines).
// Pure JS with Intl.NumberFormat; no Node-only imports so usable on server and client.
import { currency as lookupCurrency, currencyDecimals } from '../currencies.mjs';
import { shortHash } from './base58.mjs';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MINUS = '\u2212';
const EN_DASH = '\u2013';

const intFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const twoDecFmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const threeDecFmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const upToTwoFmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const solFmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 4 });
const sixDecFmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 6 });
const oneDecFmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const PLURAL_CURRENCY_NAMES = Object.freeze({
  ARS: 'Argentine pesos',
  BRL: 'Brazilian reais',
  EUR: 'euros',
  IDR: 'Indonesian rupiah',
  INR: 'Indian rupees',
  MXN: 'Mexican pesos',
  NGN: 'Nigerian naira',
  PHP: 'Philippine pesos',
  THB: 'Thai baht',
  TRY: 'Turkish lira',
  USD: 'US dollars',
});

/** Historical context; older saved answers and empty replays have no count to show. */
export function formatStretchCount(verdict, shortStretches, windowsChecked, window, drops) {
  const count = Array.isArray(drops) ? drops.length : drops;
  if (verdict === 'short' && Number.isInteger(count) && count > 0 && count <= 365 && (shortStretches === undefined || count <= shortStretches)) {
    const line = count === 1 ? 'One drop in the past year would have left you short' : `${count} separate drops in the past year would have left you short`;
    if (!Array.isArray(drops)) return `${line}.`;
    const dates = drops.map(d => {
      const a = parseUtcParts(d.firstStart), b = parseUtcParts(d.lastStart);
      if (!a || !b) return '';
      return d.firstStart === d.lastStart ? `${formatDate(d.firstStart)} ${a.year}`
        : a.year === b.year ? `${formatDateRange(d.firstStart, d.lastStart)} ${b.year}`
          : `${formatDate(d.firstStart)} ${a.year}–${formatDate(d.lastStart)} ${b.year}`;
    });
    if (count === 1 && dates[0]) return `${line}: the ${window}-day ${drops[0].firstStart === drops[0].lastStart ? 'stretch' : 'stretches'} starting ${dates[0]}.`;
    // At 12px meta size, keep date ranges to a conservative phone line width.
    const ranges = dates.every(Boolean) ? dates.join('; ') : '';
    return `${line}.${ranges && ranges.length <= 42 ? ` ${ranges}.` : ''}`;
  }
  if (!Number.isInteger(shortStretches) || !Number.isInteger(windowsChecked)
    || windowsChecked <= 0 || windowsChecked > 365 || shortStretches < 0 || shortStretches > windowsChecked) return '';
  const stretches = `${intFmt.format(windowsChecked)} stretches of ${intFmt.format(window)} days`;
  return verdict === 'covered'
    ? `Covered in all ${stretches} in the past year.`
    : `Short in ${intFmt.format(shortStretches)} of the past year's ${stretches}.`;
}

/**
 * Format fiat money with currency code first: "ARS 62,000", "EUR 450.50", "EUR 1,200".
 * Uses the currency's minor units; two-decimal currencies keep whole units above 1,000.
 */
export function formatMoney(amount, currencyCode) {
  const code = String(currencyCode || '').toUpperCase();
  const n = Number(amount);
  if (!Number.isFinite(n)) return code ? `${code} 0` : '0';
  const neg = n < 0;
  const abs = Math.abs(n);
  const decimals = currencyDecimals(code);
  let numStr;
  if (abs === 0) {
    numStr = '0';
  } else if (decimals === 0 || (abs >= 1000 && decimals !== 3)) {
    numStr = intFmt.format(Math.round(abs));
  } else if (Number.isInteger(abs)) {
    numStr = intFmt.format(abs);
  } else {
    numStr = (decimals === 3 ? threeDecFmt : twoDecFmt).format(abs);
  }
  const signed = neg && numStr !== '0' ? `${MINUS}${numStr}` : numStr;
  return code ? `${code} ${signed}` : signed;
}

/**
 * Format a token quantity:
 * - USDC / EURC: two decimals ("41.25", "60.00")
 * - SOL: up to 4 decimals ("0.575", "3.5", "1.3914")
 * - Other tokens: whole units >= 1,000; up to 2 decimals >= 1; up to 4 decimals < 1.
 */
export function formatTokenAmount(amount, symbol = '') {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '0';
  const sym = String(symbol || '').toUpperCase();
  if (sym === 'USDC' || sym === 'EURC') {
    return twoDecFmt.format(n);
  }
  if (sym === 'SOL') {
    return solFmt.format(n);
  }
  const abs = Math.abs(n);
  if (abs === 0) return '0';
  if (abs >= 1000) return intFmt.format(Math.round(n));
  if (abs >= 1) return upToTwoFmt.format(n);
  return solFmt.format(n);
}

/** Format token quantity cleanly for compact labels (e.g. "3.5 SOL, 250 JUP, 60 USDC"). */
export function formatCompactToken(amount, symbol = '') {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '0';
  const sym = String(symbol || '').toUpperCase();
  if (sym === 'USDC' || sym === 'EURC') {
    return Number.isInteger(n) ? intFmt.format(n) : twoDecFmt.format(n);
  }
  return formatTokenAmount(n, sym);
}

/** Format SOL amount (up to 4 decimals). */
export function formatSol(amount) {
  return formatTokenAmount(amount, 'SOL');
}

/**
 * Format a holding amount with decimals trimmed sensibly for display:
 * - >= 1,000: whole units ("1,250,000")
 * - >= 1: up to 2 decimals ("16.84", "3.5", "250", "60")
 * - >= 0.01: up to 4 decimals ("0.575", "0.02")
 * - >= 0.000001: up to 6 decimals ("0.00042")
 * - > 0 and < 0.000001: "<0.000001"
 */
export function formatHoldingAmount(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n === 0) return '0';
  const neg = n < 0;
  const abs = Math.abs(n);
  let numStr;
  if (abs >= 1000) {
    numStr = intFmt.format(Math.round(abs));
  } else if (abs >= 1) {
    numStr = upToTwoFmt.format(abs);
  } else if (abs >= 0.01) {
    numStr = solFmt.format(abs);
  } else if (abs >= 0.000001) {
    numStr = sixDecFmt.format(abs);
  } else {
    return neg ? `${MINUS}<0.000001` : '<0.000001';
  }
  return neg && numStr !== '0' ? `${MINUS}${numStr}` : numStr;
}

/** Format holding amount with its token symbol (e.g. "16.84 SOL", "1,250,000 BONK"). */
export function formatHoldingQuantity(amount, symbol = '') {
  const qty = formatHoldingAmount(amount);
  const sym = String(symbol || '').trim();
  return sym ? `${qty} ${sym}` : qty;
}

/** Return uppercase symbols that appear on two or more holding rows. */
export function duplicateHoldingSymbols(holdings) {
  const counts = new Map();
  for (const row of holdings || []) {
    const key = String(row?.symbol || '').trim().toUpperCase();
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const dups = new Set();
  for (const [key, count] of counts) {
    if (count > 1) dups.add(key);
  }
  return dups;
}

/** Flag every zero-count reason except small holdings that were not checked. */
export function isNotableUncounted(row) {
  return row?.counted === false && !String(row.reason || '').trim().toLowerCase().startsWith('small');
}

/** Return the short mint (first 4 + last 4) when a holding shares a symbol with another row. */
export function formatHoldingDuplicateMint(row, duplicateSymbols) {
  const key = String(row?.symbol || '').trim().toUpperCase();
  if (!key || !duplicateSymbols?.has(key) || !row?.mint) return '';
  return shortHash(row.mint, 4, 4);
}

/** Convert integer atomic string (BigInt-safe) into a fixed decimal string. */
export function atomicToDecimal(atomic, decimals) {
  const str = String(atomic ?? '0');
  if (!/^\d+$/.test(str)) return '0';
  const scale = 10n ** BigInt(decimals);
  const val = BigInt(str);
  const whole = val / scale;
  const frac = (val % scale).toString().padStart(decimals, '0');
  return decimals > 0 ? `${whole}.${frac}` : `${whole}`;
}

/** Parse a YYYY-MM-DD or ISO date string strictly in UTC. */
function parseUtcParts(iso) {
  if (typeof iso !== 'string') return null;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
    return { year, month, day, hour: null, minute: null };
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  };
}

/**
 * The past year's stretches as strip cells (true = this wallet would have missed the bill), with dated ends.
 * Returns null for older answers or anything inconsistent, so nothing wrong is ever drawn.
 */
export function stretchStrip(answer) {
  const f = answer?.funnel;
  const map = f?.shortMap;
  if (typeof map !== 'string' || !/^[01]+$/.test(map) || map.length !== f.windowsChecked || map.length > 365) return null;
  if (map.split('1').length - 1 !== f.shortStretches) return null;
  if (f.fillMap !== undefined && (typeof f.fillMap !== 'string' || !/^[01]+$/.test(f.fillMap) || f.fillMap.length !== map.length)) return null;
  if (f.fillMap !== undefined && f.filledStretches !== undefined && [...f.fillMap].filter(c => c === '1').length !== f.filledStretches) return null;
  const a = parseUtcParts(f.firstStart), b = parseUtcParts(f.lastStart);
  if (!a || !b) return null;
  const label = p => `${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
  const code = String(answer?.inputs?.currency || '').toUpperCase();
  return {
    cells: [...map].map(c => c === '1'),
    filled: [...map].map((_, i) => f.fillMap?.[i] === '1'),
    startLabel: label(a),
    endLabel: label(b),
    caption: `Each mark is one ${answer.inputs.window}-day stretch of the past year, replayed in ${code} with CoinGecko prices.`,
  };
}

function joinWords(items) {
  return items.length < 3 ? items.join(' and ') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** Where a holding has no price in the past year: "before 16 Dec 2025", "on 3 Mar 2026" or "on 10 days between 24 Apr and 15 Oct 2026". */
function describeMissing(entry, yearStart) {
  const ranges = entry.ranges || [];
  if (!ranges.length) return '';
  if (ranges.length === 1 && ranges[0].from === yearStart) {
    return `before ${formatFullDate(new Date(Date.parse(ranges[0].to) + 86_400_000).toISOString().slice(0, 10))}`;
  }
  if (entry.missingDays <= 3) {
    const days = ranges.flatMap(r => {
      const out = [];
      for (let t = Date.parse(r.from); t <= Date.parse(r.to); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
      return out;
    });
    return `on ${joinWords(days.map(formatFullDate))}`;
  }
  const first = ranges[0].from, last = ranges.at(-1).to;
  const a = parseUtcParts(first), b = parseUtcParts(last);
  return `on ${entry.missingDays} days between ${a.year === b.year ? formatDate(first) : formatFullDate(first)} and ${formatFullDate(last)}`;
}

/** Which holdings had no CoinGecko price on which days, and how many stretches use a stand-in for them. */
export function formatHistoryFill(answer) {
  const f = answer?.funnel;
  if (!f?.fillMap?.includes('1')) return '';
  const window = answer.inputs.window;
  const estimated = Array.isArray(f.estimated) ? f.estimated.filter(e => e?.symbol && e.missingDays > 0) : null;
  if (estimated?.length) {
    const its = estimated.length === 1 ? 'its' : 'their';
    const count = Number.isInteger(f.filledStretches) && Number.isInteger(f.windowsChecked) ? `in ${f.filledStretches} of ${f.windowsChecked} stretches ` : '';
    return `No CoinGecko price for ${joinWords(estimated.map(e => `${e.symbol} ${describeMissing(e, f.firstStart)}`))}, so ${count}${its} own worst ${window} days stand in.`;
  }
  // Answers stored before missing days were listed: name a late start only when the holding really starts late.
  const holdings = (answer.holdings || []).filter(h => h.counted && h.historyFrom && h.historyFrom > f.firstStart);
  if (!holdings.length) {
    const gaps = [...new Set((answer.holdings || []).filter(h => h.counted && h.historyDays < 365).map(h => h.symbol))];
    return gaps.length ? `Some days have no CoinGecko price for ${joinWords(gaps)}, so ${gaps.length === 1 ? 'its' : 'their'} own worst ${window} days stand in.` : '';
  }
  const from = holdings.map(h => h.historyFrom).sort().at(-1);
  const p = parseUtcParts(from);
  if (!p) return '';
  const symbols = [...new Set(holdings.map(h => h.symbol))];
  return `Before ${formatDate(from)} ${p.year}: ${symbols.join(', ')} ${symbols.length === 1 ? 'has' : 'have'} no CoinGecko prices yet, so ${symbols.length === 1 ? 'its' : 'their'} own worst ${window} days stand in.`;
}

/**
 * The proposed swap's replay as an answer the detail lines can read: its verdict and stretch map with its own stand-in
 * record (stand-in stretches, tokens missing prices, the result on real prices only) on the same bill and year. An
 * answer published before the after-swap record was kept passes the after-swap fill map from its stretch wave; its
 * missing-price tokens are the original ones the swap does not sell off. Null when no swap is proposed.
 */
export function afterSwapAnswer(answer, afterFillMap = null) {
  const after = answer?.protect?.possible ? answer.protect.after : null;
  if (!after) return null;
  const f = answer.funnel || {};
  const fillMap = typeof after.fillMap === 'string' ? after.fillMap : typeof afterFillMap === 'string' ? afterFillMap : null;
  const p = answer.protect;
  const soldOff = mint => mint === p.fromMint && (answer.holdings || []).some(h => h.mint === mint && !(Number(h.amount) - Number(p.inputEstimate) > 0));
  const estimated = Array.isArray(after.estimated) ? after.estimated
    : Array.isArray(f.estimated) && fillMap?.includes('1') ? f.estimated.filter(e => !soldOff(e.mint)) : undefined;
  return { ...answer, verdict: after.verdict, shortBy: after.shortBy, spare: after.spare, holdings: after.holdings || answer.holdings,
    funnel: { ...f, worstStretch: after.worstStretch, shortStretches: after.shortStretches, shortMap: after.shortMap, stretchValues: after.stretchValues,
      fillMap, filledStretches: after.filledStretches ?? (fillMap ? fillMap.split('1').length - 1 : undefined), estimated,
      // A stored answer without the swap's own record: a map with no stand-in stretch means every stretch is real.
      observed: after.observed ?? (fillMap && !fillMap.includes('1') && fillMap.length === f.windowsChecked ? { stretches: f.windowsChecked, worstIsObserved: true } : undefined),
      shortDrops: after.shortDrops, worstPath: undefined, worstPathFilled: undefined } };
}

/** How much of the replay uses real prices only, and whether the worst stretch and each drop are among them. */
export function formatObserved(answer) {
  const f = answer?.funnel, o = f?.observed;
  if (!o || !Number.isInteger(o.stretches) || !Number.isInteger(f.windowsChecked)) return '';
  const lines = [];
  if (o.stretches === f.windowsChecked) lines.push(`All ${f.windowsChecked} stretches use real CoinGecko prices only.`);
  else if (!o.stretches) lines.push('No stretch has a real price for every token on both ends.');
  else if (o.worstIsObserved) lines.push(`${o.stretches} of ${f.windowsChecked} stretches use real CoinGecko prices only, the worst one included.`);
  else {
    const bill = answer.inputs.bill, code = answer.inputs.currency;
    const gap = o.worst < bill ? `${formatMoney(bill - o.worst, code)} short` : `${formatMoney(o.worst - bill, code)} to spare`;
    lines.push(`${o.stretches} of ${f.windowsChecked} stretches use real CoinGecko prices only; the worst of those leaves ${formatMoney(o.worst, code)}, ${gap}. The worst stretch overall uses a stand-in.`);
  }
  const drops = Array.isArray(f.shortDrops) && f.shortDrops.every(d => typeof d?.observed === 'boolean') ? f.shortDrops : [];
  const seen = drops.filter(d => d.observed).length;
  if (drops.length && o.stretches < f.windowsChecked) {
    const n = drops.length, rest = n - seen;
    lines.push(n === 1 ? (seen ? 'The drop shows in real prices.' : 'The drop shows only with a stand-in.')
      : seen === n ? `All ${n} drops show in real prices.`
        : !seen ? `None of the ${n} drops shows in real prices; each needs a stand-in.`
          : `${seen} of ${n} drops show in real prices; the other${rest === 1 ? '' : 's'} need${rest === 1 ? 's' : ''} a stand-in.`);
  }
  return lines.join(' ');
}

/** One line under the chart: whether the drawn stretch uses only real prices (flagged; on unless turned off). */
export function formatChartPrices(answer) {
  const f = answer?.funnel;
  if (!f?.worstPath) return '';
  if (f.worstPathFilled || f.observed?.worstIsObserved === false) return formatHistoryFill(answer) || "Some daily prices are estimated from the token's own worst stretch.";
  if (f.observed?.worstIsObserved && answerExtrasOn()) return 'Every price in this stretch is a real CoinGecko price.';
  return '';
}

/** The answer-screen additions of 12-05 (A1-A4) ship on; NEXT_PUBLIC_COVERED_EXTRAS=off turns them off at build time. */
export function answerExtrasOn() {
  return process.env.NEXT_PUBLIC_COVERED_EXTRAS !== 'off';
}

/** Consecutive strip cells with the same state merged into one run, so the strip draws without seams. */
export function stripRuns(strip) {
  const runs = [];
  strip.cells.forEach((short, i) => {
    const filled = Boolean(strip.filled?.[i]);
    const last = runs.at(-1);
    if (last && last.short === short && last.filled === filled) last.width++;
    else runs.push({ x: i, width: 1, short, filled });
  });
  return runs;
}

/** Format a date as "23 Dec" (UTC). */
export function formatDate(iso) {
  const p = parseUtcParts(iso);
  if (!p) return '';
  return `${p.day} ${MONTHS[p.month - 1]}`;
}

/** Format a date as "4 Dec 2026" (UTC). */
export function formatFullDate(iso) {
  const p = parseUtcParts(iso);
  if (!p) return '';
  return `${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
}

/** Readable date and whole UTC calendar days, matching the check's due-date boundary. */
export function formatDueDateHint(iso, nowMs = Date.now()) {
  const p = parseUtcParts(iso);
  if (!p) return '';
  const now = new Date(nowMs);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Math.round((Date.UTC(p.year, p.month - 1, p.day) - today) / 86_400_000);
  const distance = days === 0 ? 'today' : `${Math.abs(days)} ${Math.abs(days) === 1 ? 'day' : 'days'} ${days > 0 ? 'away' : 'ago'}`;
  return `${p.day} ${MONTHS[p.month - 1]} ${p.year} \u00b7 ${distance}`;
}

/** Format a date range as "1–22 Feb" or "28 Jan–18 Feb" (UTC). */
export function formatDateRange(startIso, endIso) {
  const a = parseUtcParts(startIso);
  const b = parseUtcParts(endIso);
  if (!a || !b) return '';
  if (a.month === b.month && a.year === b.year) {
    return `${a.day}${EN_DASH}${b.day} ${MONTHS[a.month - 1]}`;
  }
  return `${a.day} ${MONTHS[a.month - 1]}${EN_DASH}${b.day} ${MONTHS[b.month - 1]}`;
}

/** Format an ISO timestamp for the header line: "15:48 UTC · 2 Dec". */
export function formatAsOf(iso) {
  const p = parseUtcParts(iso);
  if (!p) return '';
  if (p.hour == null || p.minute == null) return `${p.day} ${MONTHS[p.month - 1]}`;
  const hh = String(p.hour).padStart(2, '0');
  const mm = String(p.minute).padStart(2, '0');
  return `${hh}:${mm} UTC \u00b7 ${p.day} ${MONTHS[p.month - 1]}`;
}

/** Samples use an absolute date and zone so their prices cannot look like the reader's check. */
export function formatSampleAsOf(iso) {
  const p = parseUtcParts(iso);
  if (!p) return '';
  const date = `${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
  if (p.hour == null || p.minute == null) return date;
  return `${date} \u00b7 ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')} UTC`;
}

/** Call after mount for the reader's time zone; tests can supply a specific zone. */
export function formatLocalAsOf(iso, timeZone) {
  if (!parseUtcParts(iso)) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return formatDate(iso);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    day: 'numeric', month: 'short',
  }).formatToParts(new Date(iso));
  const value = type => parts.find(part => part.type === type)?.value;
  return `${value('hour')}:${value('minute')} local time \u00b7 ${value('day')} ${value('month')}`;
}

/** Explain currency changes next to holdings and historical comparisons. */
export function formatStablecoinExplanation(symbol, currencyCode) {
  if (symbol !== 'USDC' && symbol !== 'EURC') return '';
  if (symbol === 'EURC' && currencyCode === 'EUR') {
    return 'EURC is a digital euro: its changes here are measured in euros.';
  }
  if (symbol === 'USDC' && currencyCode === 'USD') {
    return 'USDC is a digital US dollar: its changes here are measured in US dollars.';
  }
  const name = lookupCurrency(currencyCode)?.name || currencyCode;
  const currencyName = name === 'Euro' ? 'euro' : name;
  const unit = symbol === 'EURC' ? 'euro' : 'US dollar';
  const rateUnit = symbol === 'EURC' ? 'euro' : 'dollar';
  return `${symbol} is a digital ${unit}: its changes here are the ${rateUnit} against the ${currencyName}.`;
}

/** Format a ratio (e.g. 0.6058) as a signed whole percent change ("−39%", "+5%", "0%"). */
export function formatRatioChangePct(ratio) {
  const n = Number(ratio);
  if (!Number.isFinite(n)) return '\u2014';
  const pct = Math.round((n - 1) * 100);
  if (pct === 0) return '0%';
  return pct > 0 ? `+${pct}%` : `${MINUS}${Math.abs(pct)}%`;
}

/** Format a percentage number (e.g. 11.2, -6.1, 0) for tables ("+11.2%", "−6.1%", "0%"). */
export function formatSignedPct(pct) {
  const n = Number(pct);
  if (!Number.isFinite(n)) return '\u2014';
  if (Math.abs(n) < 0.05) return '0%';
  const abs = oneDecFmt.format(Math.abs(n));
  return n > 0 ? `+${abs}%` : `${MINUS}${abs}%`;
}

/** Format a price impact percentage (already in %, e.g. 0.01 -> "0.01%"). */
export function formatPriceImpact(pct) {
  const n = Math.abs(Number(pct));
  if (!Number.isFinite(n) || n === 0) return '0%';
  if (n < 0.01) return '<0.01%';
  return `${twoDecFmt.format(n)}%`;
}

/** Plain one-line explanation of USDC or EURC. */
export function formatTargetExplain(targetSymbol) {
  return String(targetSymbol || '').toUpperCase() === 'EURC'
    ? 'a coin that tracks the euro'
    : 'a coin that tracks the US dollar';
}

/** Primary action button label for moving SOL into USDC or EURC. */
export function formatProtectButtonLabel(protect, currencyCode) {
  if (!protect) return '';
  return `Review swap: ${formatMoney(protect.localAmount, currencyCode)} into ${protect.target}`;
}

/** Custody and zero-fee confirmation shown on the swap review screen. */
export function formatSwapCustodyLine(targetSymbol) {
  const target = String(targetSymbol || '').toUpperCase() === 'EURC' ? 'EURC' : 'USDC';
  return `The ${target} stays in your wallet. Covered charges no fee.`;
}

/** Base-size risk line shown on the swap review screen. */
export function formatSwapRiskLine(targetSymbol, currencyCode) {
  const target = String(targetSymbol || '').toUpperCase() === 'EURC' ? 'EURC' : 'USDC';
  const code = String(currencyCode || '').toUpperCase();
  const currencyName = PLURAL_CURRENCY_NAMES[code] || lookupCurrency(code)?.name || code || 'your currency';
  return `Turning ${target} into ${currencyName} costs extra, and ${target}'s issuer can freeze tokens. History, not a forecast.`;
}

/** Single rounding path for every post-swap worst-stretch figure. */
export function formatPostSwapWorstStretch(answer) {
  const worstStretch = answer?.protect?.after?.worstStretch;
  const currency = answer?.inputs?.currency;
  if (!Number.isFinite(Number(worstStretch))) return '';
  return formatMoney(worstStretch, currency);
}

/** Format protect.limitReason so its post-swap worst-stretch figure uses the same rounding path. */
export function formatProtectLimitReason(answer) {
  const reason = answer?.protect?.limitReason;
  if (typeof reason !== 'string' || !reason) return '';
  const code = String(answer?.inputs?.currency || '').toUpperCase();
  const formatted = formatPostSwapWorstStretch(answer);
  if (!code || !formatted) return reason;
  const pattern = new RegExp(`(gets you to )${code} \\d[\\d,]*(?:\\.\\d+)?`);
  return pattern.test(reason) ? reason.replace(pattern, `$1${formatted}`) : reason;
}

/** Sentence explaining what the worst stretch would leave after the move. */
export function formatProtectAfterLine(answer) {
  const protect = answer?.protect;
  const after = protect?.after;
  const currency = answer?.inputs?.currency;
  const windowDays = answer?.inputs?.window;
  const bill = answer?.inputs?.bill;
  const left = formatPostSwapWorstStretch(answer);
  if (!after || !left) return '';
  if (after.verdict === 'short') {
    // The limit reason already gives the remaining gap and how to address it.
    if (protect.limitReason) return '';
    return `After the move, the worst ${windowDays} days would leave ${left}, still short of the bill.`;
  }
  return `After the move, the worst ${windowDays} days would still leave ${left}, above your ${formatMoney(bill, currency)} bill.`;
}

/** Full meta explanation shown under the protect button. */
export function formatProtectExplanation(answer) {
  const protect = answer?.protect;
  if (!protect) return '';
  const target = protect.target;
  const symbol = protect.fromSymbol || 'SOL';
  const amount = symbol === 'SOL' ? formatSol : formatHoldingAmount;
  const swapLine = `Swaps about ${amount(protect.inputEstimate ?? protect.solEstimate)} ${symbol} (at most ${amount(protect.inputLimit ?? protect.solLimit ?? protect.solEstimate)}) for ${formatTokenAmount(Number(protect.outAmount), target)} ${target}, ${formatTargetExplain(target)}.`;
  const afterLine = formatProtectAfterLine(answer);
  return afterLine ? `${swapLine} ${afterLine}` : swapLine;
}

const pctText = value => `${Number(Number(value).toFixed(2))}%`;

/** A3: what the answer takes off for turning crypto into the bill's currency (flagged; old answers keep the old line). */
export function formatOfframp(answer) {
  const r = answer?.rate, code = answer?.inputs?.currency;
  if (!answerExtrasOn() || typeof r?.offrampPct !== 'number') return `Before the fees to turn crypto into ${code}.`;
  const fee = Number(answer.inputs.exchangeFeePct) || 0;
  const names = [...new Set((r.exchanges || []).map(e => e.name).filter(Boolean))];
  const parts = [];
  if (r.sellCostPct > 0) parts.push(`half the buy-sell gap on ${joinWords(names)} (${pctText(r.sellCostPct)})`);
  if (fee > 0) parts.push(`your exchange fee (${pctText(fee)})`);
  if (!parts.length) return `Not counted: the cost to turn crypto into ${code} (no exchange showed a buy-sell gap) and your exchange's fee.`;
  return `Counted: ${pctText(r.offrampPct)} to turn crypto into ${code}, ${joinWords(parts)}. Not counted: ${fee > 0 ? '' : "your exchange's own fee and "}bank transfer fees.`;
}

/** A4: when Solana did not answer, the answer card says what was not checked (flagged). */
export function formatUnchecked(answer) {
  if (!answerExtrasOn()) return '';
  const notes = answer?.notes || [];
  const frozen = notes.some(n => String(n).startsWith('Solana did not answer in time, so frozen tokens'));
  const rules = notes.some(n => String(n).startsWith('Solana did not answer in time, so paused tokens'));
  if (!frozen && !rules) return '';
  const what = frozen && rules ? 'frozen or paused tokens and transfer fees' : frozen ? 'frozen tokens' : 'paused tokens and transfer fees';
  return `Solana did not answer, so ${what} were not checked: this answer assumes every token can be sold.`;
}

/** What the swap moves, in the bill's money: shown beside the Protect button as plainly as the gap itself (flagged). */
export function formatSwapMove(answer) {
  const p = answer?.protect;
  if (!answerExtrasOn() || !p?.possible || !(p.localAmount > 0)) return '';
  return formatMoney(p.localAmount, answer.inputs.currency);
}

/** Why the swap is bigger than the gap: the source's own fall (flagged; the amount itself is in formatSwapMove). */
export function formatSwapSize(answer) {
  const p = answer?.protect;
  if (!answerExtrasOn() || !p?.possible || !(p.localAmount > 0) || !(answer.shortBy > 0)) return '';
  if (p.localAmount <= answer.shortBy * 1.05) return '';
  return `More than the ${formatMoney(answer.shortBy, answer.inputs.currency)} gap, because the ${p.fromSymbol || 'SOL'} you sell would have fallen in those days too.`;
}

const LOCK_NOTE_START = 'Solana did not answer in time, so frozen tokens';
const RULES_NOTE_START = 'Solana did not answer in time, so paused tokens';

/** What this answer could not check: Solana reads that timed out, Jupiter prices replaced by the pool estimate, and a
 * reference exchange rate. Any of these keeps a "covered" answer from saying so without a qualifier. */
export function partialCheckParts(answer) {
  const notes = (answer?.notes || []).map(String);
  const parts = [];
  if (notes.some(n => n.startsWith(LOCK_NOTE_START))) parts.push('frozen tokens (Solana did not answer)');
  if (notes.some(n => n.startsWith(RULES_NOTE_START))) parts.push('paused tokens and transfer fees (Solana did not answer)');
  const unanswered = notes.map(n => n.match(/^Jupiter did not answer for (\d+) token/)).find(Boolean);
  if (unanswered) parts.push(`the sale price of ${unanswered[1]} ${unanswered[1] === '1' ? 'token' : 'tokens'} (Jupiter did not answer; CoinGecko's pool estimate used)`);
  if (answer?.rate?.source === 'reference' && answer?.inputs?.currency !== 'USD') parts.push(`a fresh ${answer.inputs?.currency} rate (CoinGecko's reference rate used)`);
  return parts;
}

/** The covered heading: "Now covered" right after a swap, "Bill covered" otherwise, qualified when the check was partial. */
export function formatCoveredHeading(answer, justProtected = false) {
  if (partialCheckParts(answer).length) return 'Covered on a partial check';
  return justProtected ? 'Now covered' : 'Bill covered';
}

/** The line under a qualified covered heading. */
export function formatPartialCheck(answer) {
  const parts = partialCheckParts(answer);
  return parts.length ? `Not checked just now: ${joinList(parts)}. Check again in a minute for a full answer.` : '';
}

/** The swap's own costs, in the review screen's words (flagged). */
export function formatSwapCosts(answer) {
  const p = answer?.protect;
  if (!answerExtrasOn() || !p?.possible || !p.target) return '';
  return `Network fee: a few cents, plus about 0.002 SOL the first time this wallet holds ${p.target}.`;
}

export function formatProtectSource(protect) {
  return Number.isFinite(protect?.riskShare) ? `${protect.fromSymbol} caused ${Math.round(protect.riskShare * 100)}% of the drop in the worst stretch.` : '';
}

function joinList(items) {
  if (items.length <= 1) return items[0] || '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Format the exchange-rate line shown on an answer. */
export function formatRateLine(rate) {
  if (!rate) return '';
  const code = String(rate.currency || '').toUpperCase();
  if (rate.source === 'reference') {
    if (code === 'USD') return 'Bill is in US dollars (USD 1 per dollar).';
    return `No local exchange price on CoinGecko for ${code}; using CoinGecko's overall rate (${formatMoney(rate.usdToLocal, code)} per dollar).`;
  }
  const exNames = [];
  const seenExchanges = new Set();
  for (const e of rate.exchanges || []) {
    if (e?.name && !seenExchanges.has(e.name)) {
      seenExchanges.add(e.name);
      exNames.push(e.name);
    }
  }
  const where = exNames.length ? ` on ${joinList(exNames)}` : '';
  const refStr = formatMoney(rate.reference, code);
  const gap = Number(rate.gapPct);
  let compare = '';
  if (Number.isFinite(gap) && Number.isFinite(Number(rate.reference))) {
    if (Math.abs(gap) < 0.05) {
      compare = `, matching CoinGecko's overall rate (${refStr})`;
    } else {
      const dir = gap > 0 ? 'above' : 'below';
      compare = `, ${oneDecFmt.format(Math.abs(gap))}% ${dir} CoinGecko's overall rate (${refStr})`;
    }
  }
  let line = `${formatMoney(rate.usdToLocal, code)} per dollar${where}${compare}.`;
  if (Array.isArray(rate.dropped) && rate.dropped.length > 0) {
    const seenDropped = new Set();
    const droppedParts = [];
    for (const d of rate.dropped) {
      if (!d?.name) continue;
      const cleanReason = String(d.reason || 'excluded')
        .replace(/\s+by CoinGecko\.?$/i, '')
        .replace(/flagged as an outlier/i, 'its price looked unusual');
      const key = `${d.name}|${cleanReason}`;
      if (seenDropped.has(key)) continue;
      seenDropped.add(key);
      droppedParts.push(`${d.name}, ${cleanReason}`);
    }
    if (droppedParts.length > 0) {
      line += ` Left out: ${droppedParts.join('; ')}.`;
    }
  }
  return line;
}

/** Format compact sample holdings (e.g. "3.5 SOL, 250 JUP, 60 USDC"). */
export function formatSampleHoldings(answer) {
  const counted = (answer?.holdings || []).filter(h => h.counted);
  const shown = counted.length > 0 ? counted : (answer?.holdings || []).slice(0, 3);
  return shown.map(h => `${formatCompactToken(h.amount, h.symbol)} ${h.symbol}`).join(', ');
}

/** Format the sample summary label for the landing page. */
export function formatSampleLabel(answer) {
  const holdings = formatSampleHoldings(answer);
  const bill = formatMoney(answer?.inputs?.bill, answer?.inputs?.currency);
  const days = answer?.inputs?.daysUntilDue;
  const dayWord = days === 1 ? 'day' : 'days';
  return `Sample: ${holdings} \u00b7 bill ${bill} due in ${days} ${dayWord}`;
}

export function countStressEpisodes(map, days) {
  if (typeof map !== 'string' || !(days > 0)) return 0;
  let episodes = 0;
  let lastEnd = -1;
  for (let i = 0; i < map.length; i++) {
    if (map[i] !== '1') continue;
    if (episodes === 0 || i > lastEnd + days) episodes++;
    lastEnd = i;
  }
  return episodes;
}

// How many past windows fell short, in words: "short in 66 of 344 windows", or "covered in all 344 windows".
export function formatWindowCount(shortCount, total) {
  if (!Number.isInteger(shortCount) || !(total > 0)) return null;
  return shortCount === 0 ? `covered in all ${total} windows` : `short in ${shortCount} of ${total} windows`;
}

// The line under a verdict: the lowest the holdings reached against the bill, then the count of short windows.
export function formatLowestWindow(worst, currency, shortCount, total) {
  const count = formatWindowCount(shortCount, total);
  return `Lowest past year: ${formatMoney(worst, currency)}${count ? ` · ${count}` : ''}`;
}

// The same line naming the separate drops when overlapping windows outnumber them:
// "Lowest past year: TRY 9,155 · 3 separate drops (39 of 351 overlapping windows)".
export function formatLowestWithDrops(worst, currency, shortCount, total, shortMap, days) {
  const episodes = shortCount > 0 ? countStressEpisodes(shortMap, days) : 0;
  return episodes > 0 && shortCount > episodes
    ? `Lowest past year: ${formatMoney(worst, currency)} · ${episodes} separate ${episodes === 1 ? 'drop' : 'drops'} (${shortCount} of ${total} overlapping windows)`
    : formatLowestWindow(worst, currency, shortCount, total);
}

/** Return YYYY-MM-DD in UTC for a Date or epoch ms. */
export function toUtcDateString(dateOrMs) {
  const d = dateOrMs instanceof Date ? dateOrMs : new Date(dateOrMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Add whole UTC days to a YYYY-MM-DD or Date and return YYYY-MM-DD. */
export function addUtcDays(dateOrIso, days) {
  const base = typeof dateOrIso === 'string'
    ? new Date(`${dateOrIso}T00:00:00Z`)
    : new Date(Date.UTC(dateOrIso.getUTCFullYear(), dateOrIso.getUTCMonth(), dateOrIso.getUTCDate()));
  base.setUTCDate(base.getUTCDate() + days);
  return toUtcDateString(base);
}
