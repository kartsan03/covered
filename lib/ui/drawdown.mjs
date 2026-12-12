import { createElement as h } from 'react';

export const PLOT_WIDTH = 640;
export const PLOT_HEIGHT = 200;
const COBALT = '#0A68B8';
const EMERALD = '#0F9D76';

export const isDrawdownSeries = values => Array.isArray(values) && values.length >= 2 && values.length <= 365
  && values.every(value => Number.isFinite(value) && value >= 0);

/** One flag per stretch from a fill map: true where a token without a CoinGecko price used its own worst stretch. */
export const fillFlags = map => typeof map === 'string' && /^[01]+$/.test(map) ? [...map].map(c => c === '1') : null;

export function drawdownScale(values, after, bill) {
  const low = Math.min(bill, ...values, ...(after || []));
  const high = Math.max(bill, ...values, ...(after || []));
  const span = Math.max(high - low, high * 0.05, Number.EPSILON);
  return { low: low - span * 0.23, high: high + span * 0.18 };
}

export function drawdownPoints(values, scale) {
  return values.map((value, i) => [i * PLOT_WIDTH / (values.length - 1), drawdownBillY(value, scale)]);
}

export function drawdownBillY(bill, scale) {
  return PLOT_HEIGHT * (scale.high - bill) / (scale.high - scale.low);
}

/**
 * Where the bill label sits clear of the curve: above or below the dashed line, at the right or left end. The label
 * spans up to 40% of a phone-width plot and about 24 plot units of height. With no clear corner it stays above right:
 * any other corner could cover the dip below the bill, the part of the chart that matters most.
 */
export function billLabelPlace(points, billY, span = 0.4, rise = 24) {
  const places = [['above', 'right'], ['below', 'right'], ['above', 'left'], ['below', 'left']];
  const fits = ([v]) => v === 'above' ? billY - rise >= 0 : billY + rise <= PLOT_HEIGHT;
  const clear = ([v, h]) => !points.some(([x, y]) => (h === 'right' ? x >= PLOT_WIDTH * (1 - span) : x <= PLOT_WIDTH * span)
    && (v === 'above' ? y >= billY - rise && y <= billY : y >= billY && y <= billY + rise));
  return places.find(place => fits(place) && clear(place)) || places[0];
}

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const MAX_Y = 4095;
const encode = value => DIGITS[value >> 6] + DIGITS[value & 63];
const decode = (text, i) => DIGITS.indexOf(text[i]) * 64 + DIGITS.indexOf(text[i + 1]);

// Share only plot coordinates. Keep the bill crossing on the same side after rounding to a pixel fraction.
export function encodeDrawdown(values, after, bill) {
  if (!isDrawdownSeries(values) || !Number.isFinite(bill) || bill <= 0) return '';
  const scale = drawdownScale(values, isDrawdownSeries(after) ? after : null, bill);
  const toCode = y => Math.round(y / PLOT_HEIGHT * MAX_Y);
  const threshold = toCode(drawdownBillY(bill, scale));
  return encode(threshold) + drawdownPoints(values, scale).map(([, y], i) => encode(values[i] < bill
    ? Math.max(threshold + 1, toCode(y)) : Math.min(threshold, toCode(y)))).join('');
}

export function decodeDrawdown(text, count) {
  if (!Number.isInteger(count) || count < 2 || count > 365 || text?.length !== (count + 1) * 2 || !/^[A-Za-z0-9_-]+$/.test(text)) return null;
  const y = i => decode(text, i) / MAX_Y * PLOT_HEIGHT;
  const billY = y(0);
  if (billY < 10 || billY > PLOT_HEIGHT - 10) return null;
  return { billY, points: Array.from({ length: count }, (_, i) => [i * PLOT_WIDTH / (count - 1), y(2 + i * 2)]) };
}

// Monotone cubic segments keep the measured extrema and avoid inventing a dip between two stretches.
function smoothPath(points) {
  const slopes = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const tangents = [slopes[0], ...slopes.slice(1).map((s, i) => s * slopes[i] > 0 ? 2 * s * slopes[i] / (s + slopes[i]) : 0), slopes.at(-1)];
  const pair = (x, y) => `${x.toFixed(2)},${y.toFixed(2)}`;
  return `M${pair(...points[0])}` + slopes.map((_, i) => {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const dx = (x1 - x0) / 3;
    return `C${pair(x0 + dx, y0 + dx * tangents[i])} ${pair(x1 - dx, y1 - dx * tangents[i + 1])} ${pair(x1, y1)}`;
  }).join('');
}

export function DrawdownPlot({ points, billY, id, covered = false, interactive = false, active = null, width, height }) {
  const color = covered ? EMERALD : COBALT;
  const line = smoothPath(points);
  const area = `${line}V${PLOT_HEIGHT}H0Z`;
  const shortfall = `${line}V${billY}H0Z`;
  const path = (d, props) => h('path', { d, ...props, ...(interactive ? { style: { d: `path('${d}')` }, className: 'drawdown-path' } : {}) });
  return h('svg', { viewBox: `0 0 ${PLOT_WIDTH} ${PLOT_HEIGHT}`, width, height, preserveAspectRatio: 'none', fill: 'none', 'aria-hidden': true },
    h('defs', null,
      h('linearGradient', { id: `${id}-wash`, x1: 0, x2: 0, y1: 0, y2: PLOT_HEIGHT, gradientUnits: 'userSpaceOnUse' },
        h('stop', { offset: 0, stopColor: color, stopOpacity: 0.18 }),
        h('stop', { offset: 1, stopColor: color, stopOpacity: 0.015 })),
      h('clipPath', { id: `${id}-below` }, h('rect', { x: 0, y: billY, width: PLOT_WIDTH, height: PLOT_HEIGHT - billY }))),
    h('path', { d: 'M0 50H640M0 100H640M0 150H640M0 200H640M160 0V200M320 0V200M480 0V200', stroke: '#E8E6E0', strokeWidth: 1, vectorEffect: 'non-scaling-stroke' }),
    path(area, { fill: `url(#${id}-wash)` }),
    path(shortfall, { fill: '#D56B5B', fillOpacity: 0.2, clipPath: `url(#${id}-below)` }),
    h('path', { d: `M0 ${billY}H${PLOT_WIDTH}`, stroke: '#61646B', strokeWidth: 1, strokeDasharray: '4 4', vectorEffect: 'non-scaling-stroke' }),
    path(line, { stroke: color, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke' }),
    active && h('path', { d: `M${active[0]} 0V${PLOT_HEIGHT}`, stroke: '#83868C', strokeWidth: 1, strokeDasharray: '2 3', vectorEffect: 'non-scaling-stroke' }),
  );
}
