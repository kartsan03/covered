'use client';
// The real-wallet finding as a field of dots: one dot per wallet in data/cohort.json, brick for each wallet that would
// have missed the bill, emerald for each that would have paid it. Pick the buffer (holdings 1.25, 1.5 or 2 times the
// bill) and the bill's currency; the count and the field move to that row of the data. Dots are placed in a fixed
// shuffled order, so a wallet short at 2× stays short at 1.5× and 1.25× (the data nests the same way).
import { useEffect, useRef, useState } from 'react';
import { COHORT_CURRENCIES } from '../../lib/ui/cohort.mjs';

const SHORT = [201, 71, 43];
const OK = [15, 157, 118];

// A fixed shuffle of 0..n-1 (mulberry32), so the field looks the same on every visit.
function ranks(n) {
  let a = 0x9e3779b9;
  const rand = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const rank = new Float32Array(n);
  order.forEach((k, i) => { rank[k] = (i + 0.5) / n; });
  return rank;
}

export function cohortCount(cohort, currency, buffer) {
  const row = cohort?.[currency];
  if (!row) return null;
  if (buffer === cohort._meta?.holdingsToBill) return { short: row.walletsShort, checked: row.walletsChecked };
  const s = (row.sensitivity || []).find(x => x.holdingsToBill === buffer);
  return s ? { short: s.walletsShort, checked: s.walletsChecked } : null;
}

export default function CohortField({ cohort }) {
  const base = cohort?._meta?.holdingsToBill ?? 1.5;
  const currencies = COHORT_CURRENCIES.filter(c => cohort?.[c]);
  const buffers = [...new Set([...(cohort?.USD?.sensitivity || []).map(s => s.holdingsToBill), base])].sort((a, b) => a - b);
  const [currency, setCurrency] = useState(currencies.includes('USD') ? 'USD' : currencies[0]);
  const [buffer, setBuffer] = useState(base);
  const count = cohortCount(cohort, currency, buffer);
  const [shown, setShown] = useState(count?.short ?? 0);
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const live = useRef({ t: count ? count.short / count.checked : 0 });
  live.current.target = count ? count.short / count.checked : 0;

  // The count eases to its new value alongside the field.
  useEffect(() => {
    if (!count) return undefined;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const from = shown;
    if (reduce || from === count.short) { setShown(count.short); return undefined; }
    let frame = 0;
    const began = performance.now();
    const tick = now => {
      const t = Math.min(1, (now - began) / 700);
      setShown(Math.round(from + (count.short - from) * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count?.short]);

  const n = count?.checked || 0;
  useEffect(() => {
    if (!n) return undefined;
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    const ctx = canvas.getContext('2d');
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const rank = ranks(n);
    const s = live.current;
    s.intro = reduce ? 1 : 0;
    let frame = 0, last = performance.now(), visible = false, W = 0, H = 0, pitch = 6, cols = 1;
    const size = () => {
      const r = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      pitch = Math.sqrt((W * H) / n);
      cols = Math.max(1, Math.floor(W / pitch));
      const rows = Math.ceil(n / cols);
      pitch = Math.min(W / cols, H / rows);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!frame) frame = requestAnimationFrame(draw);
    };
    function draw(now) {
      frame = 0;
      const dt = Math.min(64, now - last);
      last = now;
      const k = reduce ? 1 : 1 - Math.exp(-dt / 160);
      s.t += (s.target - s.t) * k;
      if (visible) s.intro = reduce ? 1 : Math.min(1, s.intro + dt / 1400);
      ctx.clearRect(0, 0, W, H);
      const rows = Math.ceil(n / cols);
      const ox = (W - cols * pitch) / 2 + pitch / 2;
      const oy = (H - rows * pitch) / 2 + pitch / 2;
      const r = pitch * 0.34;
      for (let i = 0; i < n; i++) {
        const x = ox + (i % cols) * pitch;
        const y = oy + Math.floor(i / cols) * pitch;
        const grow = Math.max(0, Math.min(1, s.intro * 1.6 - rank[i] * 0.6));
        if (grow <= 0) continue;
        const short = rank[i] < s.t;
        const c = short ? SHORT : OK;
        ctx.fillStyle = `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${short ? 1 : 0.5})`;
        ctx.beginPath();
        ctx.arc(x, y, r * grow, 0, Math.PI * 2);
        ctx.fill();
      }
      const moving = Math.abs(s.target - s.t) > 0.0005 || s.intro < 1;
      if (moving && visible) frame = requestAnimationFrame(draw);
    }
    s.redraw = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(draw); } };
    const ro = new ResizeObserver(size);
    ro.observe(wrap);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) s.redraw(); });
    io.observe(wrap);
    size();
    return () => { cancelAnimationFrame(frame); ro.disconnect(); io.disconnect(); };
  }, [n]);

  useEffect(() => { live.current.redraw?.(); }, [currency, buffer]);

  if (!count) return null;
  const pct = ((count.short / count.checked) * 100).toFixed(1);
  const windowDays = cohort._meta.windowDays;
  return (
    <>
      <div className="cohort-ratio" aria-live="polite">
        <p className="cohort-big">{shown.toLocaleString('en-US')} <span>of {count.checked.toLocaleString('en-US')}</span></p>
        <p className="cohort-cap">
          real Solana wallets would have missed a {currency} bill at {buffer}× if the past year&apos;s worst {windowDays} days came back ({pct}%).
        </p>
      </div>
      <div className="cohort-controls">
        <div className="seg" role="group" aria-label="Holdings as a multiple of the bill">
          {buffers.map(b => <button key={b} type="button" aria-pressed={b === buffer} onClick={() => setBuffer(b)}>{b}×</button>)}
        </div>
        <div className="seg" role="group" aria-label="Bill currency">
          {currencies.map(c => <button key={c} type="button" aria-pressed={c === currency} onClick={() => setCurrency(c)}>{c}</button>)}
        </div>
      </div>
      <figure className="field-card">
        <div ref={wrapRef} className="field-plot">
          <canvas ref={canvasRef} className="field-canvas" role="img"
            aria-label={`${count.short} of ${count.checked} wallets short for a ${currency} bill at ${buffer} times; one dot per wallet.`}
            style={{ position: 'absolute', inset: 0 }} />
        </div>
        <figcaption className="field-legend">
          <span><i className="k-short" aria-hidden="true" />Would have missed it <b>{count.short.toLocaleString('en-US')}</b></span>
          <span><i className="k-ok" aria-hidden="true" />Would have paid it <b>{(count.checked - count.short).toLocaleString('en-US')}</b></span>
          <span>One dot per wallet</span>
        </figcaption>
      </figure>
    </>
  );
}
