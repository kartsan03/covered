// The home headline (owner-approved wording, 5 Dec 2026, option 1). Every number comes from data/headline.json, one dataset.
import { formatFullDate } from './format.mjs';

const at = (h, times) => h.sensitivity.find(s => s.holdingsToBill === times);

export function validateHeadline(h) {
  const m = h?._meta;
  if (!m || typeof m.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(m.date) || !Number.isInteger(m.walletsKept) || m.walletsKept <= 0) return null;
  if (!Array.isArray(h.sensitivity)) return null;
  const ok = s => s && Number.isInteger(s.walletsShort) && Number.isInteger(s.januaryShort) && s.walletsChecked === m.walletsKept
    && s.januaryShort >= 0 && s.januaryShort <= s.walletsShort && s.walletsShort <= m.walletsKept;
  const a2 = at(h, 2), a15 = at(h, 1.5);
  if (!ok(a2) || !ok(a15) || !(a2.januaryShort > 0) || !Number.isFinite(h.solShareOfShortfallPct)) return null;
  if (!validateRealPriceSet(h)) return null;
  return h;
}

// Owner 12-05: the headline counts the wallets with a real CoinGecko price for every token in January 2026
// (realPriceSet), at 1.5 times the bill, with the SOL-only contrast measured on the same wallets.
export function validateRealPriceSet(h) {
  const r = h?.realPriceSet, kept = h?._meta?.walletsKept;
  const n = r?.wallets, s15 = r?.short?.['1.5'], s2 = r?.short?.['2'], rule = r?.solOnlyRule;
  if (!Number.isInteger(n) || n <= 0 || r.of !== kept || n > kept) return false;
  if (![s15, s2, r.short['1.25']].every(v => Number.isInteger(v) && v >= 0 && v <= n) || !(s15 > 0)) return false;
  if (!Number.isFinite(r.solShareOfShortfallPct) || !rule || !Number.isInteger(rule.flaggedAt15) || rule.replayShortAt15 !== s15) return false;
  return true;
}

function shareWords(part, whole) {
  const pct = part / whole * 100;
  if (pct >= 45 && pct <= 55) return 'about half';
  if (pct > 55 && pct < 66) return 'more than half';
  return `${Math.round(pct)}%`;
}

export function headlineLines(h) {
  const m = h._meta, r = h.realPriceSet, n = r.wallets, s15 = r.short['1.5'];
  const sol = r.solShareOfShortfallPct > 50 ? ", mostly from SOL's own fall" : '';
  const flagged = r.solOnlyRule.flaggedAt15 === n ? `all ${n}` : `${r.solOnlyRule.flaggedAt15} of ${n}`;
  return {
    key: `${s15} of ${n}`,
    lead: `Holding 1.5 times the bill, ${shareWords(s15, n)} of the wallets trading on Solana's busiest pools would have come up short if January 2026 came back${sol}.`,
    second: `Counting every token as if it fell like SOL marks ${flagged} short; replaying each token finds ${s15}.`,
    detail: `${n} of ${m.walletsKept} wallets read on ${formatFullDate(m.date)} had a real CoinGecko price for every token in January 2026; Jupiter sale prices, in US dollars: ${r.short['2']} of ${n} short at 2 times, ${s15} at 1.5 times, ${r.short['1.25']} at 1.25 times.`,
  };
}
