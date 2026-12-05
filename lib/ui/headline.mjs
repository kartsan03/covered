// The home headline (owner-approved wording, 5 Dec 2026). Every number comes from data/headline.json, one dataset.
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
  return h;
}

// The sentences say "if January 2026 came back", so they count shortfalls in stretches that start in January 2026.
export function headlineLines(h) {
  const m = h._meta, a2 = at(h, 2), a15 = at(h, 1.5);
  const oneIn = Math.round(m.walletsKept / a2.januaryShort);
  const share = a15.januaryShort * 2 > m.walletsKept ? 'more than half' : `${Math.round(a15.januaryShort / m.walletsKept * 100)}%`;
  return {
    key: `1 in ${oneIn}`,
    lead: `Even holding twice the bill, about 1 in ${oneIn} wallets trading on Solana's busiest pools would have come up short if January 2026 came back.`,
    second: `At 1.5 times, ${share} would${h.solShareOfShortfallPct > 50 ? ", mostly from SOL's own fall" : ''}.`,
    detail: `${m.walletsKept} wallets, read on ${formatFullDate(m.date)} with Jupiter sale prices, in US dollars: ${a2.januaryShort} of ${m.walletsKept} short at 2 times, ${a15.januaryShort} of ${m.walletsKept} at 1.5 times.`,
  };
}
