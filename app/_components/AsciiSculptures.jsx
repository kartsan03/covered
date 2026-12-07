'use client';
// The dark footer's three turning ASCII shapes, one per step of Covered: the worst weeks (an orange breaking wave), the
// swap that protects the bill (a saffron vault shield) and the stablecoin it lands in (a teal orb with its ring). Every
// character is a particle on a fixed grid: hovering pushes them aside, a click blows them apart, and they spring back.
import { useEffect, useRef } from 'react';

const RAMP = ' .:-=+*#%@';
const COLORS = { wave: '#f05d2c', foam: '#f6a07e', shield: '#f0be2e', dial: '#fbe08a', orb: '#2ec492', ring: '#9fe6cd' };
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

export default function AsciiSculptures() {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let w = 1440, h = 320, cw = 11, ch = 14, cols = 0, rows = 0, cells = [];
    let frame = 0, visible = true;
    const mouse = { x: -999, y: -999 };

    const build = () => {
      const r = stage.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(320, r.width); h = Math.max(200, r.height);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cw = w < 640 ? 7 : 11; ch = w < 640 ? 10 : 14;
      cols = Math.floor(w / cw); rows = Math.floor(h / ch);
      cells = [];
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const hx = (col + 0.5) * cw, hy = (row + 0.5) * ch;
          cells.push({ row, col, hx, hy, x: hx, y: hy, vx: 0, vy: 0 });
        }
      }
    };

    function sculpt(t) {
      const n = rows * cols;
      const zb = new Float32Array(n).fill(-1e9);
      const chars = new Array(n).fill(null);
      const tint = new Array(n).fill(null);
      // Phones keep all three side by side: smaller cells, wider spacing, and a size that fits the width.
      const narrow = cols < 90;
      const S = Math.min(rows * 0.4, cols * (narrow ? 0.083 : 0.105));
      const at = narrow ? [0.19, 0.5, 0.81] : [0.24, 0.5, 0.76];
      const plot = (cx, cy, x, y, z, lum, color, min = 1) => {
        const xp = Math.round(cx + x * 1.45), yp = Math.round(cy - y * 0.95);
        if (xp < 0 || xp >= cols || yp < 0 || yp >= rows) return;
        const i = yp * cols + xp;
        if (z <= zb[i]) return;
        zb[i] = z;
        chars[i] = RAMP[clamp(Math.floor(clamp(lum) * (RAMP.length - 1)), min, RAMP.length - 1)];
        tint[i] = color;
      };
      const L = [-0.45, 0.75, 0.5];
      const shade = (nx, ny, nz) => { const m = Math.hypot(nx, ny, nz) || 1; return 0.5 + 0.5 * (nx * L[0] + ny * L[1] + nz * L[2]) / m; };
      const midY = Math.floor(rows * 0.53);

      // 1. A breaking wave seen from its side: the back slope rises to the crest, the lip pitches forward over the
      // trough and curls into the barrel; the profile is swept into a tube that turns a little either way.
      {
        const cx = Math.floor(cols * at[0]);
        const a = Math.sin(t * 0.33) * 0.55;
        const ca = Math.cos(a), sa = Math.sin(a);
        const r0 = S * 0.72;
        for (let u = -1; u <= 1; u += 0.05) {
          const pz = u * S * 0.9;
          const wob = 0.12 * Math.sin(u * 2.2 + t * 1.2);
          for (let v = -0.55; v <= 1.25; v += 0.016) {
            let px, py, nx, ny, foam = 0;
            if (v < 0) { // the back of the wave, down to the sea behind it
              const k = -v / 0.55;
              px = r0 + k * S * 0.45; py = -k * r0 * 1.05; nx = 0.55; ny = 1;
            } else if (v <= 1) { // the face, the crest and the lip curling into the barrel
              const phi = v * Math.PI * (1.6 + wob);
              const r = r0 * (1 - 0.55 * v);
              px = r * Math.cos(phi) - S * 0.08 * v; py = r * Math.sin(phi); nx = Math.cos(phi); ny = Math.sin(phi);
              if (v > 0.22 && v < 0.5) foam = 0.25;
            } else { // the trough in front of the face, rippling
              const k = (v - 1) / 0.25;
              px = -S * 0.1 - k * S * 0.62; py = -r0 * 1.05 + Math.sin(k * 9 + t * 3 + u * 2) * 0.35; nx = 0; ny = 1;
            }
            const x = px * ca + pz * sa, z = -px * sa + pz * ca;
            plot(cx, midY, x, py, z, shade(nx * ca, ny, -nx * sa) + foam + 0.06 * Math.sin(u * 9 + t * 4), foam ? COLORS.foam : COLORS.wave);
          }
        }
      }

      // 2. A vault shield: a bulged shield face with a dial on it, turning to show its edge.
      {
        const cx = Math.floor(cols * at[1]);
        const b = t * 0.7;
        const cb = Math.cos(b), sb = Math.sin(b);
        const tilt = 0.18, ct = Math.cos(tilt), st = Math.sin(tilt);
        for (let hh = 0; hh <= 1; hh += 0.024) {
          const half = hh < 0.42 ? 1 : Math.cos(((hh - 0.42) / 0.58) * (Math.PI / 2));
          for (let s = -1; s <= 1; s += 0.04) {
            const X = s * half * S * 0.8, Y = (0.45 - hh) * S * 1.72;
            const bulge = (1 - s * s) * 0.32 * S + 0.1 * S;
            for (const face of [1, -1]) {
              const Z = face * bulge * (0.6 + 0.4 * half);
              const x = X * cb + Z * sb, z0 = -X * sb + Z * cb;
              const y = Y * ct - z0 * st, z = Y * st + z0 * ct;
              const nxl = face * s * 0.75, nzl = face * 1;
              let lum = shade(nxl * cb + nzl * sb, 0.12, -nxl * sb + nzl * cb);
              const d = Math.hypot(X, Y - S * 0.12);
              const dial = face > 0 && ((d > S * 0.24 && d < S * 0.31) || (d < S * 0.07) ||
                (d < S * 0.24 && Math.abs(Math.sin(Math.atan2(Y - S * 0.12, X) * 3 + t * 1.5)) < 0.12));
              if (dial) lum += 0.35;
              if (Math.abs(s) * half > 0.9 * half && Math.abs(s) > 0.9) lum += 0.2;
              plot(cx, midY, x, y, z, lum, dial ? COLORS.dial : COLORS.shield);
            }
          }
        }
      }

      // 3. A stablecoin orb: a lit sphere with a level band at its equator and a tilted ring around it.
      {
        const cx = Math.floor(cols * at[2]);
        const R = S * 0.78;
        const c = t * 0.6, cc = Math.cos(c), sc = Math.sin(c);
        const tilt = 0.32, ct = Math.cos(tilt), st = Math.sin(tilt);
        for (let lat = -Math.PI / 2; lat <= Math.PI / 2; lat += 0.075) {
          for (let lon = 0; lon < Math.PI * 2; lon += 0.06) {
            const nx = Math.cos(lat) * Math.cos(lon), ny = Math.sin(lat), nz = Math.cos(lat) * Math.sin(lon);
            const x = nx * cc + nz * sc, z0 = -nx * sc + nz * cc;
            const y = ny * ct - z0 * st, z = ny * st + z0 * ct;
            const band = Math.abs(lat) < 0.09;
            plot(cx, midY, x * R, y * R, z * R, shade(x, y, z) + (band ? 0.3 : 0), band ? COLORS.ring : COLORS.orb);
          }
        }
        const rt = 0.55, rct = Math.cos(rt), rst = Math.sin(rt);
        const spin = -t * 0.4;
        for (let th = 0; th < Math.PI * 2; th += 0.018) {
          for (let rr = 1.3; rr <= 1.62; rr += 0.08) {
            const x0 = Math.cos(th + spin) * R * rr, z0 = Math.sin(th + spin) * R * rr;
            const y = -z0 * rst, z = z0 * rct;
            plot(cx, midY, x0, y, z, 0.55 + 0.4 * (z / (R * 1.62)), COLORS.ring, 2);
          }
        }
      }
      return { chars, tint };
    }

    function draw(now) {
      frame = 0;
      const t = reduce ? 0.8 : now * 0.0011;
      const { chars, tint } = sculpt(t);
      ctx.clearRect(0, 0, w, h);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const fontOn = `600 ${ch - 2}px "Geist Mono", ui-monospace, monospace`;
      const fontOff = `600 ${ch - 3}px "Geist Mono", ui-monospace, monospace`;
      for (const p of cells) {
        const i = p.row * cols + p.col;
        const c = chars[i];
        if (!c && ((p.row + p.col) % 3 !== 0 || p.row % 2 !== 0)) continue;
        let tx = p.hx, ty = p.hy;
        if (c && mouse.x > -100) {
          const dx = p.hx - mouse.x, dy = p.hy - mouse.y, dist = Math.hypot(dx, dy);
          if (dist < 72 && dist > 0) { const push = (1 - dist / 72) * 14; tx += (dx / dist) * push; ty += (dy / dist) * push; }
        }
        p.vx = p.vx * 0.87 + (tx - p.x) * 0.12;
        p.vy = p.vy * 0.87 + (ty - p.y) * 0.12;
        p.x += p.vx; p.y += p.vy;
        ctx.font = c ? fontOn : fontOff;
        ctx.fillStyle = c ? tint[i] : '#2e2c28';
        ctx.fillText(c || '·', p.x, p.y);
      }
      if (!reduce && visible) frame = requestAnimationFrame(draw);
    }

    const onMove = e => { const r = stage.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; };
    const onLeave = () => { mouse.x = -999; mouse.y = -999; };
    const onClick = e => {
      if (reduce) return;
      const r = stage.getBoundingClientRect();
      const cx = e.clientX ? e.clientX - r.left : w / 2, cy = e.clientY ? e.clientY - r.top : h / 2;
      for (const p of cells) {
        const dx = p.x - cx, dy = p.y - cy, dist = Math.max(12, Math.hypot(dx, dy));
        const force = (260 / (dist + 38)) * (9 + Math.random() * 18);
        p.vx += (dx / dist) * force + (Math.random() - 0.5) * 6;
        p.vy += (dy / dist) * force + (Math.random() - 0.5) * 6;
      }
    };
    build();
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerleave', onLeave);
    stage.addEventListener('click', onClick);
    let timer = 0;
    const onResize = () => { clearTimeout(timer); timer = setTimeout(() => { build(); if (!frame) frame = requestAnimationFrame(draw); }, 120); };
    window.addEventListener('resize', onResize);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !frame) frame = requestAnimationFrame(draw); });
    io.observe(stage);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame); clearTimeout(timer); io.disconnect();
      window.removeEventListener('resize', onResize);
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerleave', onLeave);
      stage.removeEventListener('click', onClick);
    };
  }, []);

  return (
    <div ref={stageRef} className="ascii-stage">
      <canvas ref={canvasRef} className="ascii-canvas" role="img"
        aria-label="Three turning ASCII shapes: an orange breaking wave, a saffron vault shield and a teal stablecoin orb." />
      <span className="ascii-labels mono" aria-hidden="true"><i>Worst weeks</i><i>Protect</i><i>Stablecoin</i></span>
      <span className="ascii-hint mono" aria-hidden="true">[ HOVER TO WAVE · CLICK TO EXPLODE ]</span>
    </div>
  );
}
