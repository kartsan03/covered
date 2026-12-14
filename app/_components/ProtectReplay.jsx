'use client';
// One tap replays the past year with the proposed swap applied: the bill stays where it is, the worst stretch and
// every stretch of the year move to their after-swap values. No wallet needed; both sides come from the same answer.
import { useState } from 'react';
import { formatMoney } from '../../lib/ui/format.mjs';
import CoveragePill from './CoveragePill.jsx';

const validMap = (map, n) => typeof map === 'string' && /^[01]+$/.test(map) && map.length === n && n <= 400;
const count = map => map.split('1').length - 1;

export function countStressEpisodes(map, days) {
  let episodes = 0;
  let lastEnd = -1;
  for (let i = 0; i < map.length; i++) {
    if (map[i] !== '1') continue;
    if (episodes === 0 || i > lastEnd + days) episodes++;
    lastEnd = i;
  }
  return episodes;
}

export function replayCountLine(map, days) {
  const n = count(map);
  const base = `Short in ${n === 0 ? 'none' : n} of the past year's ${map.length} stretches of ${days} days.`;
  if (n === 0) return `${base} Overlapping windows (0 stress episodes).`;
  const ep = countStressEpisodes(map, days);
  const epLabel = ep === 1 ? '1 separate stress episode' : `${ep} separate stress episodes`;
  return `${base} Overlapping windows (${epLabel}).`;
}

export default function ProtectReplay({ currency, bill, days, before, after, on: controlled, onChange, bare = false,
  offLabel = 'As it is', onLabel = 'With the swap', title = 'Replay the past year with this swap' }) {
  const [own, setOwn] = useState(false);
  const on = controlled ?? own;
  const set = value => { if (onChange) onChange(value); else setOwn(value); };
  const side = on ? after : before;
  const worst = side.worstStretch;
  const short = side.verdict === 'short';
  const n = before.shortMap?.length;
  const strip = validMap(before.shortMap, n) && validMap(after.shortMap, n) ? (on ? after.shortMap : before.shortMap) : null;
  // One scale for both sides, with room above the larger of the bill and the two worst stretches.
  const max = Math.max(bill, before.worstStretch, after.worstStretch) * 1.12 || 1;
  const pct = value => `${Math.max(0, Math.min(100, value / max * 100)).toFixed(2)}%`;
  const stillShort = on && after.verdict === 'short';
  const closed = before.shortBy > 0 ? Math.round((1 - after.shortBy / before.shortBy) * 100) : 0;
  const Wrap = bare ? 'div' : 'section';

  return (
    <Wrap className={bare ? 'replay replay-bare' : 'replay card'} aria-label={bare ? undefined : title} data-on={on ? 'after' : 'before'}>
      <div className="replay-head">
        <p className="base replay-title">{title}</p>
        <div className="replay-toggle" role="group" aria-label="Replay">
          <button type="button" className="replay-opt" aria-pressed={!on} onClick={() => set(false)}>{offLabel}</button>
          <button type="button" className="replay-opt" aria-pressed={on} onClick={() => set(true)}>{onLabel}</button>
        </div>
      </div>
      <p className="replay-number" aria-live="polite">
        <span className="replay-amount">{formatMoney(short ? side.shortBy : side.spare, currency)}</span>
        <CoveragePill short={short} />
        {!short ? <span className="replay-word">to spare</span> : null}
      </p>
      <div className="replay-gauge" role="img" aria-label={`The worst ${days} days leave ${formatMoney(side.worstStretch, currency)} against a bill of ${formatMoney(bill, currency)}.`}>
        <span className="replay-fill" style={{ width: pct(worst) }} />
        <span className="replay-bill" style={{ left: pct(bill) }} />
      </div>
      <div className="replay-scale meta">
        <span>Worst {days} days: {formatMoney(worst, currency)}</span>
        <span>Bill {formatMoney(bill, currency)}</span>
      </div>
      {strip ? (
        <>
          <svg className="replay-strip" aria-hidden="true" viewBox={`0 0 ${n} 4`} preserveAspectRatio="none">
            <path d={[...strip].map((c, i) => c === '1' ? `M${i + 0.5} 0v4` : '').join('')} />
          </svg>
          <p className="meta replay-count">{replayCountLine(strip, days)}</p>
        </>
      ) : null}
      {stillShort ? (
        <p className="meta replay-note">The swap closes {closed}% of the gap; {formatMoney(after.shortBy, currency)} is left to cover from tokens you can sell yourself.</p>
      ) : null}
    </Wrap>
  );
}
