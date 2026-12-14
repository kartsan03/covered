'use client';

import { useId, useMemo, useState } from 'react';
import { billLabelPlace, DrawdownPlot, drawdownBillY, drawdownPoints, drawdownScale, isDrawdownSeries, PLOT_HEIGHT, PLOT_WIDTH } from '../../lib/ui/drawdown.mjs';
import { addUtcDays, formatDate, formatDateRange, formatFullDate, formatMoney } from '../../lib/ui/format.mjs';

// `quiet` drops the chart's own captions for a verdict that already says what the curve is: only the bill line and the
// first and last dates stay on screen; the reading still appears on hover, tap or the arrow keys.
export default function DrawdownChart({ values, after, filled, afterFilled, bill, currency, firstStart, lastStart, window: days, showAfter = false, daily = false, protectedOnChain = false, quiet = false }) {
  const id = useId();
  const [index, setIndex] = useState(null);
  const valid = isDrawdownSeries(values) && Number.isFinite(bill) && bill > 0;
  const companion = valid && after?.length === values.length && isDrawdownSeries(after) ? after : null;
  const shown = showAfter && companion ? companion : values;
  // Stand-in flags belong to one series: shown only when they match the curve on screen.
  const flags = showAfter && companion ? afterFilled : filled;
  const standIns = Array.isArray(flags) && flags.length === shown?.length ? flags : null;
  const scale = useMemo(() => valid ? drawdownScale(values, companion, bill) : null, [valid, values, companion, bill]);
  const points = useMemo(() => scale ? drawdownPoints(shown, scale) : null, [scale, shown]);
  if (!points) return null;
  const billY = drawdownBillY(bill, scale);
  // Placed against both curves, so the label stays put when the preview switches between them.
  const [billV, billH] = billLabelPlace(companion ? [...drawdownPoints(values, scale), ...drawdownPoints(companion, scale)] : points, billY);
  const i = index == null ? null : Math.min(index, points.length - 1);
  const start = i != null && firstStart ? addUtcDays(firstStart, i) : null;
  const reading = i == null ? null : {
    date: start ? (daily ? formatDate(start) : formatDateRange(start, addUtcDays(start, days))) : `Stretch ${i + 1}`,
    value: formatMoney(shown[i], currency),
    standIn: Boolean(standIns?.[i]),
  };
  const [activeX, activeY] = points[i] || [];
  const activeLeft = `${activeX / PLOT_WIDTH * 100}%`;
  const min = Math.min(...shown);
  const max = Math.max(...shown);
  const billLabel = `Bill ${formatMoney(bill, currency)}`;

  function pick(event) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    if (width > 0) setIndex(Math.max(0, Math.min(points.length - 1, Math.round((event.clientX - left) / width * (points.length - 1)))));
  }

  // A mouse reads on hover; a finger reads on tap and the reading stays until the next tap or blur. Touch moves are
  // left to the page, so a swipe across the chart still scrolls.
  function move(event) {
    if (event.pointerType !== 'touch') pick(event);
  }

  function step(event) {
    const offset = { ArrowLeft: -1, ArrowRight: 1, Home: -points.length, End: points.length }[event.key];
    if (offset == null) return;
    event.preventDefault();
    setIndex(current => Math.max(0, Math.min(points.length - 1, (current ?? 0) + offset)));
  }

  return (
    <figure className={quiet ? 'drawdown is-quiet' : 'drawdown'}>
      {quiet ? null : <div className="drawdown-top"><span>{daily ? 'Wallet value · worst stretch' : 'Wallet value · each stretch'}</span><span>{formatMoney(max, currency)} high</span></div>}
      <div className="drawdown-plot" tabIndex={0} role="group"
        aria-label={`Drawdown chart. Low ${formatMoney(min, currency)}. ${billLabel}. Use arrow keys to inspect ${daily ? 'days' : 'stretches'}.`}
        onPointerMove={move} onPointerLeave={event => { if (event.pointerType !== 'touch') setIndex(null); }} onClick={pick}
        onBlur={() => setIndex(null)} onKeyDown={step}>
        <DrawdownPlot points={points} billY={billY} id={id} covered={Boolean((showAfter && companion || protectedOnChain) && min >= bill)} interactive active={points[i]} />
        <span className="drawdown-bill" data-v={billV} data-h={billH} style={{ top: `${billY / PLOT_HEIGHT * 100}%` }}>{billLabel}</span>
        {reading ? (
          <>
            <span className="drawdown-dot" aria-hidden="true" style={{ left: activeLeft, top: `${activeY / PLOT_HEIGHT * 100}%` }} />
            <span className="drawdown-read" aria-hidden="true" data-side={activeX > PLOT_WIDTH / 2 ? 'left' : 'right'} style={{ left: activeLeft }}>
              {reading.date}<b>{reading.value}</b>{reading.standIn ? <span>Stand-in prices</span> : null}
            </span>
          </>
        ) : null}
        <output className="sr-only" aria-live="polite">{reading ? `${reading.date}: ${reading.value}${reading.standIn ? ', stand-in prices' : ''}` : ''}</output>
      </div>
      <figcaption className="drawdown-axis">
        <span>{firstStart ? (quiet ? formatFullDate : formatDate)(firstStart) : daily ? 'Day 1' : 'First stretch'}</span>
        {standIns?.some(Boolean)
          ? <span>Includes estimated stretches (no CoinGecko price that day)</span>
          : daily && !quiet ? <span>Historical dates</span> : null}
        <span>{lastStart ? (quiet ? formatFullDate : formatDate)(lastStart) : 'End'}</span>
      </figcaption>
    </figure>
  );
}
