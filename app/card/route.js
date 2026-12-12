// Share card image generator (/card): 1200x630 PNG via next/og ImageResponse.
// Sky system, the same as the pages: a white bill card with a 28px radius and soft depth on a sky gradient, Inter for
// every word and figure, coral for a shortfall, green for covered, sky blue for the stretches that hold.
// The card is built only from the parsed query (bill, due date, amounts, counts): no wallet address ever reaches it.
import { createElement as h } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ImageResponse } from 'next/og.js';
import { CURRENCIES } from '../../lib/currencies.mjs';
import { parseCardQuery } from '../../lib/ui/card-query.mjs';
import { formatDate, formatMoney, formatStretchCount } from '../../lib/ui/format.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

let cachedFonts;
function loadFonts() {
  if (cachedFonts) return cachedFonts;
  // Both faces are static files in app/fonts, so they ship with the route: the image renderer cannot read a weight
  // axis, so Inter comes as its 400 and 600 cuts.
  const fonts = join(process.cwd(), 'app', 'fonts');
  cachedFonts = [
    { name: 'Inter', data: readFileSync(join(fonts, 'Inter-Regular.ttf')), weight: 400, style: 'normal' },
    { name: 'Inter', data: readFileSync(join(fonts, 'Inter-SemiBold.ttf')), weight: 600, style: 'normal' },
  ];
  return cachedFonts;
}

// The grey CoinGecko and GeckoTerminal lockups from public/brand, unchanged (THIRD_PARTY_NOTICES.md), as data URIs the
// image renderer can draw; each keeps its own aspect ratio.
let cachedMarks;
function loadMarks() {
  if (cachedMarks) return cachedMarks;
  const brand = join(process.cwd(), 'public', 'brand');
  const uri = file => `data:image/svg+xml;base64,${readFileSync(join(brand, file)).toString('base64')}`;
  cachedMarks = {
    coingecko: { src: uri('coingecko-lockup-grey.svg'), ratio: 1000 / 219 },
    geckoterminal: { src: uri('geckoterminal-lockup-grey.svg'), ratio: 1002 / 190 },
  };
  return cachedMarks;
}

// The site's own host for the card's cue, only when it is a public https address; otherwise the cue names no address.
function publicHost() {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SITE_URL?.trim() || '');
    if (url.protocol !== 'https:' || /^(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.)/.test(url.hostname)) return '';
    return url.host;
  } catch {
    return '';
  }
}

function buildCardTree(card, { site = '', marks = null, currencyCount = 0 } = {}) {
  // Stone tokens, the same values as app/globals.css. Words use ink or ink-dim; brick and emerald colour the status
  // pill and the large figure only, each on its own tint; a partial check is a quiet stone pill.
  const S = {
    page: '#f5f4f0', sheet: '#ffffff', hair: '#ebe8e2', line: '#e4e1da', ink: '#141414', inkDim: '#6b6e75', bar: '#f5f4f0',
    sky: '#0a68b8', skyInk: '#0a68b8', skyTint: '#e6f0f9', brand: '#0a68b8', emerald: '#0f9d76',
    coral: '#c9472b', coralInk: '#b4371f', coralTint: '#fbe9e4',
    greenInk: '#0b7a5c', greenTint: '#e3f4ee', warnInk: '#4b4f57', warnTint: '#eceae4',
    text: 'Inter',
  };
  const isShort = card.verdict === 'short';
  const moneyShort = formatMoney(card.shortBy, card.currency);
  // Long amounts (VND, IDR) step down so the figure and its word stay on one line.
  const figureSize = moneyShort.length <= 10 ? 120 : moneyShort.length <= 14 ? 94 : 72;
  // The replay checks 365 - D calendar windows, so m also preserves the original D.
  const countLine = formatStretchCount(card.verdict, card.shortStretches, card.windowsChecked, 365 - card.windowsChecked, card.drops);
  // Say how many drops show in real prices when some appear only through a stand-in price.
  const stretchCountLine = countLine && Number.isInteger(card.observedDrops) && card.observedDrops < card.drops
    ? `${countLine.replace(/\.$/, '')}; ${card.observedDrops} ${card.observedDrops === 1 ? 'shows' : 'show'} in real prices.` : countLine;
  const hasCounts = Number.isInteger(card.shortStretches) && Number.isInteger(card.windowsChecked) && card.windowsChecked > 0;
  const days = hasCounts ? 365 - card.windowsChecked : 0;

  const row = (style, ...children) => h('div', { style: { display: 'flex', ...style } }, ...children);
  // A soft pill: a dot and a label on the hue's own tint, as on the pages.
  const pill = (label, background, color, dot = color) => row({
    alignItems: 'center', gap: 10, padding: '7px 14px', borderRadius: 8, background, color,
    fontFamily: S.text, fontSize: 19, fontWeight: 600, letterSpacing: '-0.005em',
  }, row({ width: 9, height: 9, borderRadius: 9, background: dot }), label);
  // The stress window, top right: what this card measured, in the bill's currency.
  const badge = text => row({
    alignItems: 'center', gap: 10, padding: '8px 14px 8px 12px', borderRadius: 8, background: S.skyTint, color: S.skyInk,
    fontFamily: S.text, fontSize: 19, fontWeight: 600, letterSpacing: '-0.005em',
  }, h('svg', { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'none' },
    h('path', { d: 'M1.5 12.5l3.6-4.2 3 2.6 4.4-6.1 4 4.6', stroke: S.skyInk, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' })), text);
  const label = text => row({ fontFamily: S.text, fontSize: 15, fontWeight: 600, letterSpacing: '0.09em', textTransform: 'uppercase', color: S.inkDim }, text);
  const figure = (amount, word, color) => row({ alignItems: 'baseline', flexWrap: 'wrap', color },
    row({ fontFamily: S.text, fontSize: figureSize, fontWeight: 600, lineHeight: 1, letterSpacing: '-0.04em' }, amount),
    row({ marginLeft: 18, fontFamily: S.text, fontSize: Math.round(figureSize * 0.36), fontWeight: 600, lineHeight: 1, letterSpacing: '-0.02em' }, word));
  const bigWord = (word, color, size = 100) => row({ fontFamily: S.text, fontSize: size, fontWeight: 600, lineHeight: 1, letterSpacing: '-0.04em', color }, word);
  const sub = (text, size = 26, color = S.inkDim) => row({ fontFamily: S.text, fontSize: size, fontWeight: 400, lineHeight: 1.3, letterSpacing: '-0.01em', color }, text);
  const billLine = card.mode === 'answer'
    ? row({ fontFamily: S.text, fontSize: 22, fontWeight: 400, letterSpacing: '-0.01em', color: S.inkDim },
      `Bill ${formatMoney(card.bill, card.currency)} · due ${formatDate(card.dueDate)}`)
    : null;
  // Covered's mark: a cobalt tile with a white arc that covers an emerald dot (the bill).
  const mark = h('svg', { width: 34, height: 34, viewBox: '0 0 32 32', fill: 'none' },
    h('rect', { x: 1, y: 1, width: 30, height: 30, rx: 9, fill: S.brand }),
    h('path', { d: 'M22.4 9.8a8.6 8.6 0 1 0 0 12.4', stroke: '#ffffff', strokeWidth: 4, strokeLinecap: 'round' }),
    h('circle', { cx: 20.4, cy: 16, r: 3.3, fill: S.emerald }));

  let status = null;
  let center;
  if (card.mode === 'default') {
    // The home page's question, with its read-only promise as a solid pill that reads at thumbnail size.
    center = row({ flexDirection: 'column', gap: 24 },
      row({}, row({
        alignItems: 'center', gap: 10, padding: '9px 16px 9px 12px', borderRadius: 8, background: S.skyInk, color: '#ffffff',
        fontFamily: S.text, fontSize: 20, fontWeight: 600, letterSpacing: '-0.005em',
      }, h('svg', { width: 20, height: 20, viewBox: '0 0 16 16', fill: 'none' },
        h('circle', { cx: 8, cy: 8, r: 8, fill: '#ffffff' }),
        h('path', { d: 'M4.7 8.2l2.2 2.2 4.4-4.6', stroke: S.skyInk, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' })),
      'Read-only check on Solana')),
      row({ maxWidth: 960, fontFamily: S.text, fontSize: 64, fontWeight: 600, lineHeight: 1.04, letterSpacing: '-0.03em', color: S.ink },
        'Will your crypto pay the bill? Know before it drops.'),
    );
  } else if (card.beforeShort != null) {
    status = isShort ? pill('Still short', S.coralTint, S.coralInk, S.coral)
      : card.partial ? pill('Partial check', S.warnTint, S.warnInk) : pill('Protected', S.greenTint, S.greenInk);
    // Before is one quiet line; the pill already says where the wallet stands now, so the figure needs no label.
    center = row({ flexDirection: 'column', gap: 8 },
      row({ alignItems: 'baseline', gap: 14 },
        label('Before'),
        row({ fontFamily: S.text, fontSize: 24, color: S.inkDim }, `${formatMoney(card.beforeShort, card.currency)} short`),
      ),
      isShort ? figure(moneyShort, 'short', S.coralInk) : bigWord(card.partial ? 'Covered' : 'Now covered', S.greenInk, 86),
      !isShort && card.spare > 0 ? sub(`${formatMoney(card.spare, card.currency)} to spare`, 28, S.ink) : null,
    );
  } else if (isShort) {
    status = pill('Shortfall', S.coralTint, S.coralInk, S.coral);
    center = figure(moneyShort, 'short', S.coralInk);
  } else {
    status = card.partial ? pill('Partial check', S.warnTint, S.warnInk) : pill('Covered', S.greenTint, S.greenInk);
    // A partial check says so in its stone pill, right above the word.
    center = row({ flexDirection: 'column', gap: 10 },
      bigWord('Covered', S.greenInk),
      card.spare > 0 ? sub(`${formatMoney(card.spare, card.currency)} to spare`, 34, S.ink) : null,
    );
  }

  // Share of the year's stretches that came up short, drawn to scale: brick short, cobalt where the wallet holds.
  const meter = hasCounts ? row({ width: 200, height: 12, flexShrink: 0, borderRadius: 12, background: S.sky, overflow: 'hidden' },
    card.shortStretches > 0
      ? row({ width: Math.max(6, Math.round(200 * card.shortStretches / card.windowsChecked)), height: '100%', background: S.coral })
      : null,
  ) : null;

  // What to do next: check your own wallet, at the site's own address when it has a public one.
  const cue = row({ alignItems: 'center', gap: 16 },
    row({
      alignItems: 'center', gap: 10, padding: '11px 20px', borderRadius: 8, background: S.ink, color: '#ffffff',
      fontFamily: S.text, fontSize: 20, fontWeight: 600, letterSpacing: '-0.005em',
    }, card.mode === 'default' ? 'Check my wallet' : 'Check your own wallet',
    h('svg', { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'none' },
      h('path', { d: 'M3 9h11M10 4.5L14.5 9 10 13.5', stroke: '#ffffff', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }))),
    row({ fontFamily: S.text, fontSize: 20, fontWeight: site ? 600 : 400, color: site ? S.skyInk : S.inkDim },
      site || (card.mode === 'default' ? 'Paste any Solana address · nothing to sign' : 'Read-only · nothing to sign')),
  );

  // One attribution bar: the two data sources as their own wordmarks, and the one caveat.
  const markImg = (m, name) => m
    ? h('img', { src: m.src, alt: name, width: Math.round(24 * m.ratio), height: 24, style: { opacity: 0.82 } })
    : row({ fontFamily: S.text, fontSize: 18, fontWeight: 600, color: S.ink }, name);

  // The stone stage with its 24px dot grid, and the white sheet floating on it.
  return row({
    width: 1200, height: 630, padding: 28, backgroundColor: S.page,
    backgroundImage: 'radial-gradient(circle at 1px 1px, rgba(20,20,20,0.16) 1px, transparent 0)', backgroundSize: '24px 24px',
  },
    row({
      width: '100%', height: '100%', flexDirection: 'column', borderRadius: 16, overflow: 'hidden',
      border: `1px solid ${S.line}`, background: S.sheet, color: S.ink, fontFamily: S.text,
      boxShadow: '0 1px 2px rgba(20,20,20,0.06), 0 30px 60px -30px rgba(20,20,20,0.35)',
    },
    // The header: the brand left, the stress test this card measured on the right.
    row({
      flexShrink: 0, justifyContent: 'space-between', alignItems: 'center', height: 84, padding: '0 32px 0 36px',
      borderBottom: `1px solid ${S.hair}`, background: S.sheet,
    },
      row({ alignItems: 'center', gap: 12 },
        mark,
        row({ fontFamily: S.text, fontSize: 30, fontWeight: 600, letterSpacing: '-0.02em', color: S.ink }, 'Covered'),
      ),
      row({ alignItems: 'center', gap: 12 },
        card.mode === 'answer' && card.sample ? pill('Example wallet', S.page, S.ink, S.sky) : null,
        card.mode === 'answer'
          ? badge(days > 0 ? `${card.currency} · ${days}-day stress test` : `${card.currency} · past-year stress test`)
          : badge(currencyCount ? `Stress test · ${currencyCount} bill currencies` : 'Past-year stress test'),
      ),
    ),
    row({ flexDirection: 'column', justifyContent: 'center', gap: 12, flex: 1, padding: '0 44px' },
      status || billLine ? row({ alignItems: 'center', gap: 16 }, status, billLine) : null,
      center,
      card.mode === 'answer'
        ? sub(`if the worst stretch of the past year came back before ${formatDate(card.dueDate)}`)
        : null,
      stretchCountLine
        ? row({ alignItems: 'center', gap: 16 },
          meter,
          row({ fontFamily: S.text, fontSize: 20, color: S.ink }, stretchCountLine))
        : null,
    ),
    row({ flexShrink: 0, padding: '0 44px 24px' }, cue),
    row({
      flexShrink: 0, justifyContent: 'space-between', alignItems: 'center', height: 58, padding: '0 36px',
      borderTop: `1px solid ${S.hair}`, background: S.bar, fontFamily: S.text, fontSize: 18, color: S.inkDim,
    },
      row({ alignItems: 'center', gap: 14 },
        row({}, 'Data provided by'),
        markImg(marks?.coingecko, 'CoinGecko'),
        markImg(marks?.geckoterminal, 'GeckoTerminal'),
      ),
      row({}, 'Historical replay · not financial advice'),
    ),
  ));
}

export async function GET(request) {
  const url = new URL(request.url);
  const parsed = parseCardQuery(url.searchParams);
  if (!parsed.ok) {
    return Response.json({ message: parsed.message }, {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const image = new ImageResponse(buildCardTree(parsed.card, { site: publicHost(), marks: loadMarks(), currencyCount: CURRENCIES.length }), {
    width: 1200,
    height: 630,
    fonts: loadFonts(),
    headers: {
      'Cache-Control': 'public, max-age=300',
    },
  });
  return image;
}
