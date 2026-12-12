'use client';
// The home page's figure: every stretch of the past year for the example as built, each replayed on today's wallet,
// against the bill (the beam). One column per one or two stretches (the lower value kept), filled with an ordered
// (Bayer) dither: brick where the wallet falls short of the bill, cobalt where it holds, emerald once the swap is
// applied, over a stone floor under the bill. `compact` (the home stage) drops the reading line and the hint badge.
// Hover or the arrow keys read one stretch; a click ripples the surface, which then settles back onto the data.
import { useEffect, useRef, useState } from 'react';
import { formatDateRange, formatMoney, formatSignedPct } from '../../lib/ui/format.mjs';

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
const W = 172;
const RGB = { short: [201, 71, 43], hold: [10, 104, 184], after: [15, 157, 118], floor: [196, 190, 178], ink: [20, 20, 20] };
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** For each of `width` columns, the index of the lowest stretch it covers. */
export function columnStretches(values, width) {
  const out = new Array(width);
  for (let x = 0; x < width; x++) {
    const a = Math.floor((x * values.length) / width);
    const b = Math.max(a + 1, Math.floor(((x + 1) * values.length) / width));
    let k = a;
    for (let i = a + 1; i < b; i++) if (values[i] < values[k]) k = i;
    out[x] = k;
  }
  return out;
}

/** The value range drawn: the series and the bill, with room above and below. */
export function waveDomain(values, after, bill) {
  let lo = bill, hi = bill;
  for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (const v of after || []) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = Math.max(hi - lo, hi * 0.05);
  return { lo: lo - span * 0.42, hi: hi + span * 0.12 };
}

export default function StressWave({ wave, beam, showAfter = false, matches = true, onReset, compact = false }) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const live = useRef({});
  const [hover, setHover] = useState(-1);
  const valid = Boolean(wave && Array.isArray(wave.values) && wave.values.length > W);
  const after = valid && Array.isArray(wave.after) && wave.after.length === wave.values.length ? wave.after : null;
  const shown = showAfter && after ? after : valid ? wave.values : [];
  const target = valid ? waveDomain(wave.values, after, beam) : { lo: 0, hi: 1 };
  live.current = { ...live.current, wave, after, beam, showAfter: Boolean(showAfter && after), target, hover };

  useEffect(() => {
    if (!valid) return undefined;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    const ctx = canvas.getContext('2d');
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const s = live.current;
    s.cols = { before: columnStretches(wave.values, W), after: after ? columnStretches(after, W) : null };
    s.lift = s.showAfter ? 1 : 0;
    s.intro = reduce ? 1 : 0;
    s.lo = s.target.lo; s.hi = s.target.hi;
    s.ripples = []; s.particles = []; s.yTop = new Array(W).fill(0);
    let H = 200, img = null, frame = 0, last = performance.now(), visible = true;

    const size = () => {
      const r = stage.getBoundingClientRect();
      H = Math.round(clamp((W * r.height) / Math.max(1, r.width), 120, 320));
      canvas.width = W; canvas.height = H;
      img = ctx.createImageData(W, H);
      // Setting the canvas size clears it; with reduced motion no frame loop is running, so paint once more.
      if (!frame) frame = requestAnimationFrame(draw);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(stage);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !frame) frame = requestAnimationFrame(draw); });
    io.observe(stage);

    function draw(now) {
      frame = 0;
      const dt = Math.min(64, now - last);
      last = now;
      const p = live.current;
      const k = reduce ? 1 : 1 - Math.exp(-dt / 140);
      p.lo += (p.target.lo - p.lo) * k;
      p.hi += (p.target.hi - p.hi) * k;
      p.lift = reduce ? (p.showAfter ? 1 : 0) : clamp(p.lift + (p.showAfter ? 1 : -1) * (dt / 1100));
      p.intro = reduce ? 1 : clamp(p.intro + dt / 1000);
      const yOf = v => H * (1 - (v - p.lo) / (p.hi - p.lo));
      const beamY = Math.round(clamp(yOf(p.beam), 0, H - 1));
      const shift = reduce ? 0 : Math.floor(now / 240);
      const d = img.data;
      d.fill(0);
      const put = (x, y, c, a = 255) => {
        if (x < 0 || x >= W || y < 0 || y >= H) return;
        const i = (y * W + x) * 4;
        d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = a;
      };
      p.ripples = p.ripples.filter(r => now - r.t0 < 2200);
      for (let x = 0; x < W; x++) {
        const kb = p.cols.before[x];
        const vb = p.wave.values[kb];
        const va = p.after ? p.after[p.cols.after[x]] : vb;
        const e = ease(clamp(p.lift * 1.35 - (x / W) * 0.35));
        const rise = ease(clamp(p.intro * 1.4 - (x / W) * 0.4));
        const v = vb + (va - vb) * e;
        let ripple = 0;
        for (const r of p.ripples) {
          const age = (now - r.t0) / 1000;
          const dist = Math.abs(x - r.x);
          ripple += 9 * Math.exp(-age / 0.5) * Math.sin(dist * 0.42 - age * 13) * Math.exp(-dist / 34);
        }
        const yTop = Math.round(clamp(H - (H - yOf(v)) * rise + ripple, 0, H - 1));
        p.yTop[x] = yTop;
        const short = v < p.beam;
        const col = e > 0.5 ? RGB.after : RGB.hold;
        const dot = (y, sx = 0) => BAYER4[((y + sx) & 3) * 4 + ((x + sx) & 3)];
        if (short) {
          // A short stretch: the gap between the bill and where the wallet ends up, in brick.
          for (let y = beamY + 1; y < yTop; y++) if (0.82 > dot(y)) put(x, y, RGB.short);
        } else {
          // Covered: solid at the surface, fading toward the bill.
          for (let y = yTop + 1; y < beamY; y++) if (1 - 0.6 * ((y - yTop) / Math.max(1, beamY - yTop)) > dot(y)) put(x, y, col);
        }
        // Under the bill: the stone floor every stretch has to stay above, slowly shimmering.
        for (let y = Math.max(beamY, yTop) + 1; y < H; y++) if (0.16 + 0.4 * ((y - beamY) / Math.max(1, H - beamY)) > dot(y, shift)) put(x, y, RGB.floor);
        put(x, yTop, RGB.ink);
      }
      for (let x = 0; x < W; x++) put(x, beamY, RGB.ink);
      const mark = p.hover >= 0 ? p.hover : -1;
      if (mark >= 0) {
        for (let y = 0; y < H; y += 2) put(mark, y, RGB.ink, 200);
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) put(mark + dx, p.yTop[mark] + dy, RGB.ink);
      }
      p.particles = p.particles.filter(q => q.life > 0);
      for (const q of p.particles) {
        q.vy += 0.09; q.vx *= 0.985; q.x += q.vx; q.y += q.vy; q.life -= dt / 1100;
        put(Math.round(q.x), Math.round(q.y), q.c);
        if (q.life > 0.55) put(Math.round(q.x) + 1, Math.round(q.y), q.c);
      }
      ctx.putImageData(img, 0, 0);
      const busy = !reduce || p.particles.length || p.ripples.length;
      if (visible && busy) frame = requestAnimationFrame(draw);
    }
    live.current.redraw = () => { if (!frame) frame = requestAnimationFrame(draw); };
    return () => { cancelAnimationFrame(frame); ro.disconnect(); io.disconnect(); };
  }, [valid, wave, after]);

  useEffect(() => { live.current.redraw?.(); }, [beam, showAfter, hover]);

  if (!valid) return null;
  const columnAt = event => {
    const r = stageRef.current.getBoundingClientRect();
    return Math.floor(clamp((event.clientX - r.left) / r.width, 0, 0.9999) * W);
  };
  const burst = x => {
    const s = live.current;
    if (!s.ripples || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const now = performance.now();
    s.ripples.push({ x, t0: now });
    const y = s.yTop[x] ?? 0;
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI - Math.PI;
      const f = 0.6 + Math.random() * 2.2;
      s.particles.push({ x, y, vx: Math.cos(a) * f, vy: Math.sin(a) * f * 1.3, life: 0.7 + Math.random() * 0.5,
        c: s.showAfter ? RGB.after : (s.wave.values[s.cols.before[x]] < s.beam ? RGB.short : RGB.hold) });
    }
    s.redraw?.();
  };

  const cols = columnStretches(shown, W);
  let worst = 0;
  for (let i = 1; i < shown.length; i++) if (shown[i] < shown[worst]) worst = i;
  const k = hover >= 0 ? cols[hover] : worst;
  const start = addDays(wave.yearStart, k);
  const end = addDays(start, wave.window);
  const v = shown[k];
  const base = showAfter && after && wave.afterCouldSellNow ? wave.afterCouldSellNow : wave.couldSellNow;
  const shortCount = shown.filter(x => x < beam).length;
  const { currency } = wave;
  const beamTop = (1 - (beam - target.lo) / (target.hi - target.lo)) * 100;
  const label = `Each of the past year's ${shown.length} stretches of ${wave.window} days, replayed on this wallet, against the ${formatMoney(beam, currency)} bill: short in ${shortCount === 0 ? 'none' : shortCount}.`;

  return (
    <div className={`wave-fig${matches ? '' : ' is-off'}${showAfter && after ? ' is-after' : ''}${compact ? ' is-compact' : ''}`}>
      <div ref={stageRef} className="wave-stage" tabIndex={0} role="group" aria-label="Stress wave: arrow keys read each stretch"
        onPointerMove={e => setHover(columnAt(e))} onPointerLeave={() => setHover(-1)} onClick={e => burst(columnAt(e))}
        onKeyDown={e => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setHover(h => clamp((h < 0 ? Math.floor(W / 2) : h) + (e.key === 'ArrowRight' ? 1 : -1), 0, W - 1)); }
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); burst(hover >= 0 ? hover : Math.floor(W / 2)); }
          if (e.key === 'Escape') setHover(-1);
        }}>
        <canvas ref={canvasRef} className="wave-canvas" role="img" aria-label={label} />
        <span className="wave-beam mono" style={{ top: `${clamp(beamTop, 2, 96).toFixed(2)}%` }}>BILL {formatMoney(beam, currency)}</span>
      </div>
      {compact ? null : <div className="wave-read mono" aria-hidden="true">
        <span className="wave-read-k">{hover >= 0 ? 'STRETCH' : 'WORST STRETCH'} · {formatDateRange(start, end)} {end.slice(0, 4)}</span>
        <span>{formatMoney(v, currency)} left · {formatSignedPct((v / base - 1) * 100)}</span>
        <span className={v < beam ? 'is-short' : 'is-ok'}>{v < beam ? `${formatMoney(beam - v, currency)} short` : `${formatMoney(v - beam, currency)} to spare`}</span>
      </div>}
      <p className={`wave-count mono${shortCount ? ' is-short' : ' is-ok'}`}>
        SHORT IN {shortCount === 0 ? 'NONE' : shortCount} OF {shown.length} · {wave.window}-DAY STRETCHES
      </p>
      {compact ? null : <span className="art-badge mono" aria-hidden="true">SCRUB · CLICK TO RIPPLE</span>}
      {matches ? null : (
        <button type="button" className="mark-btn wave-reset" onClick={onReset}>Show the example as built</button>
      )}
    </div>
  );
}
