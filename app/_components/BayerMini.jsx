'use client';
// A 26-pixel ordered-dither picture for one step of the method: a coin turning (read the wallet), a wave running (replay
// the year), bars under a beam (compare with the bill) and a coin squaring into a stablecoin (size one swap). Hover
// speeds it up; a click blows the pixels out and they fall back into place.
import { useEffect, useRef } from 'react';

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
const N = 26;
const INK = [21, 20, 18];
const COLOR = { read: [35, 56, 168], replay: [224, 74, 27], compare: [212, 158, 20], swap: [23, 126, 104] };

// Brightness 0..1 at (x, y) in -1..1 for each picture at time t; ink marks return 2.
function field(kind, x, y, t) {
  if (kind === 'read') {
    const w = Math.max(0.08, Math.abs(Math.cos(t * 1.2)));
    const r = Math.hypot(x / w, y);
    if (r > 0.82) return 0;
    if (r > 0.68) return 2;
    return 0.55 + 0.4 * Math.sin(y * 6 + t * 2) * Math.sign(Math.cos(t * 1.2));
  }
  if (kind === 'replay') {
    const top = 0.1 + 0.32 * Math.sin(x * 3.2 + t * 2.4) + 0.12 * Math.sin(x * 7 - t * 1.3);
    if (Math.abs(y - top) < 0.07) return 2;
    return y > top ? 1 - (y - top) * 0.55 : 0;
  }
  if (kind === 'compare') {
    if (Math.abs(y + 0.05) < 0.05) return 2;
    const bar = Math.floor((x + 1) * 3.5);
    const height = 0.35 + 0.45 * Math.abs(Math.sin(bar * 1.7 + t * 0.9));
    return y > 0.85 - height * 1.7 && Math.abs(((x + 1) * 3.5) % 1 - 0.5) < 0.32 ? 0.9 : 0;
  }
  const m = (Math.sin(t * 1.1) + 1) / 2;
  const p = 2 + m * 8;
  const r = (Math.abs(x) ** p + Math.abs(y) ** p) ** (1 / p);
  if (r > 0.78) return 0;
  if (r > 0.64) return 2;
  return 0.5 + 0.35 * m;
}

export default function BayerMini({ kind = 'replay', label }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(N, N);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const color = COLOR[kind] || COLOR.replay;
    let t = 0.7, speed = 1, burst = 0, frame = 0, last = performance.now(), visible = true;
    const draw = now => {
      frame = 0;
      const dt = Math.min(64, now - last);
      last = now;
      if (!reduce) { t += (dt / 1000) * speed; burst *= 0.9; }
      const d = img.data;
      d.fill(0);
      for (let py = 0; py < N; py++) {
        for (let px = 0; px < N; px++) {
          let x = (px + 0.5) / N * 2 - 1, y = (py + 0.5) / N * 2 - 1;
          if (burst > 0.01) { const r = Math.hypot(x, y) + 0.001; x /= 1 + burst * (1.2 - r); y /= 1 + burst * (1.2 - r); }
          const v = field(kind, x, y, t);
          if (v <= 0) continue;
          const c = v === 2 ? INK : color;
          if (v === 2 || v > BAYER4[(py & 3) * 4 + (px & 3)]) {
            const i = (py * N + px) * 4;
            d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
      if (!reduce && visible) frame = requestAnimationFrame(draw);
    };
    const enter = () => { speed = 3.2; };
    const leave = () => { speed = 1; };
    const click = () => { if (!reduce) burst = 2.4; };
    canvas.addEventListener('pointerenter', enter);
    canvas.addEventListener('pointerleave', leave);
    canvas.addEventListener('click', click);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !frame) frame = requestAnimationFrame(draw); });
    io.observe(canvas);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame); io.disconnect();
      canvas.removeEventListener('pointerenter', enter);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('click', click);
    };
  }, [kind]);
  return <canvas ref={ref} className="mini-cv" width={N} height={N} role="img" aria-label={label} />;
}
