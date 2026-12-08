// Share card image generator (/card): 1200x630 PNG via next/og ImageResponse.
// Sky system, the same as the pages: a white bill card with hairline rows and a 28px radius on the cool near-white page,
// Inter for every word and figure, coral for a shortfall, green for covered, sky blue for the stretches that hold.
// The card is built only from the parsed query (bill, due date, amounts, counts): no wallet address ever reaches it.
import { createElement as h } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ImageResponse } from 'next/og.js';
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

function buildCardTree(card) {
  // Sky tokens, the same values as app/globals.css. Words use ink or ink-dim; coral and green colour the status pill
  // and the large figure only, each on its own tint.
  const S = {
    page: '#f7fafc', sheet: '#ffffff', hair: '#ececee', line: '#e1e4e8', ink: '#1e1e1e', inkDim: '#686c73',
    sky: '#1a96f5', skyInk: '#0a68b8', skyTint: '#d8edfd', brand: '#0b84e3',
    coral: '#f05434', coralInk: '#bb3418', coralTint: '#fde3dc',
    greenInk: '#167a3a', greenTint: '#dcf4e4', goldInk: '#7a5500', goldTint: '#fcf0cc',
    text: 'Inter',
  };
  const isShort = card.verdict === 'short';
  const moneyShort = formatMoney(card.shortBy, card.currency);
  // Long amounts (VND, IDR) step down so the figure and its word stay on one line.
  const figureSize = moneyShort.length <= 10 ? 128 : moneyShort.length <= 14 ? 98 : 74;
  // The replay checks 365 - D calendar windows, so m also preserves the original D.
  const countLine = formatStretchCount(card.verdict, card.shortStretches, card.windowsChecked, 365 - card.windowsChecked, card.drops);
  // Say how many drops show in real prices when some appear only through a stand-in price.
  const stretchCountLine = countLine && Number.isInteger(card.observedDrops) && card.observedDrops < card.drops
    ? `${countLine.replace(/\.$/, '')}; ${card.observedDrops} ${card.observedDrops === 1 ? 'shows' : 'show'} in real prices.` : countLine;
  const hasCounts = Number.isInteger(card.shortStretches) && Number.isInteger(card.windowsChecked) && card.windowsChecked > 0;

  const row = (style, ...children) => h('div', { style: { display: 'flex', ...style } }, ...children);
  // A soft pill: a dot and a label on the hue's own tint, as on the pages.
  const pill = (label, background, color, dot = color) => row({
    alignItems: 'center', gap: 10, padding: '7px 16px', borderRadius: 100, background, color,
    fontFamily: S.text, fontSize: 19, fontWeight: 600, letterSpacing: '-0.005em',
  }, row({ width: 9, height: 9, borderRadius: 9, background: dot }), label);
  const label = text => row({ fontFamily: S.text, fontSize: 15, fontWeight: 600, letterSpacing: '0.09em', textTransform: 'uppercase', color: S.inkDim }, text);
  const figure = (amount, word, color) => row({ alignItems: 'baseline', flexWrap: 'wrap', color },
    row({ fontFamily: S.text, fontSize: figureSize, fontWeight: 600, lineHeight: 1, letterSpacing: '-0.04em' }, amount),
    row({ marginLeft: 18, fontFamily: S.text, fontSize: Math.round(figureSize * 0.36), fontWeight: 600, lineHeight: 1, letterSpacing: '-0.02em' }, word));
  const bigWord = (word, color) => row({ fontFamily: S.text, fontSize: 104, fontWeight: 600, lineHeight: 1, letterSpacing: '-0.04em', color }, word);
  const sub = (text, size = 28, color = S.inkDim) => row({ fontFamily: S.text, fontSize: size, fontWeight: 400, lineHeight: 1.3, letterSpacing: '-0.01em', color }, text);
  // Covered's mark: a sky tile with a white arc that covers a coral dot (the bill).
  const mark = h('svg', { width: 34, height: 34, viewBox: '0 0 32 32', fill: 'none' },
    h('rect', { x: 1, y: 1, width: 30, height: 30, rx: 9, fill: S.brand }),
    h('path', { d: 'M22.4 9.8a8.6 8.6 0 1 0 0 12.4', stroke: '#ffffff', strokeWidth: 4, strokeLinecap: 'round' }),
    h('circle', { cx: 20.4, cy: 16, r: 3.3, fill: '#ff6b4a' }));

  let status = null;
  let center;
  if (card.mode === 'default') {
    // The home page's question, with its read-only promise as the pill.
    center = row({ flexDirection: 'column', gap: 26 },
      row({}, pill('Read-only check on Solana', S.skyTint, S.skyInk, S.sky)),
      row({ maxWidth: 960, fontFamily: S.text, fontSize: 66, fontWeight: 600, lineHeight: 1.08, letterSpacing: '-0.035em', color: S.ink },
        'Will your crypto pay the bill if the worst weeks come back?'),
    );
  } else if (card.beforeShort != null) {
    status = isShort ? pill('Still short', S.coralTint, S.coralInk, S.coral)
      : card.partial ? pill('Partial check', S.goldTint, S.goldInk) : pill('Protected', S.greenTint, S.greenInk);
    center = row({ flexDirection: 'column', gap: 12 },
      row({ alignItems: 'baseline', gap: 14 },
        label('Before'),
        row({ fontFamily: S.text, fontSize: 24, color: S.inkDim }, `${formatMoney(card.beforeShort, card.currency)} short`),
      ),
      isShort
        ? row({ flexDirection: 'column', gap: 8 }, label('Now'), figure(moneyShort, 'short', S.coralInk))
        : bigWord(card.partial ? 'Covered' : 'Now covered', S.greenInk),
      card.partial ? sub('On a partial check') : null,
      !isShort && card.spare > 0 ? sub(`${formatMoney(card.spare, card.currency)} to spare`, 32, S.ink) : null,
    );
  } else if (isShort) {
    status = pill('Shortfall', S.coralTint, S.coralInk, S.coral);
    center = figure(moneyShort, 'short', S.coralInk);
  } else {
    status = card.partial ? pill('Partial check', S.goldTint, S.goldInk) : pill('Covered', S.greenTint, S.greenInk);
    center = row({ flexDirection: 'column', gap: 12 },
      bigWord('Covered', S.greenInk),
      card.partial ? sub('On a partial check') : null,
      card.spare > 0 ? sub(`${formatMoney(card.spare, card.currency)} to spare`, 36, S.ink) : null,
    );
  }

  // Share of the year's stretches that came up short, drawn to scale: coral short, sky blue where the wallet holds.
  const meter = hasCounts ? row({ width: 220, height: 12, flexShrink: 0, borderRadius: 12, background: S.sky, overflow: 'hidden' },
    card.shortStretches > 0
      ? row({ width: Math.max(6, Math.round(220 * card.shortStretches / card.windowsChecked)), height: '100%', background: S.coral })
      : null,
  ) : null;

  return row({ width: 1200, height: 630, padding: 28, background: S.page },
    row({
      width: '100%', height: '100%', flexDirection: 'column', justifyContent: 'space-between', borderRadius: 28,
      border: `1px solid ${S.line}`, background: S.sheet, color: S.ink, fontFamily: S.text,
      boxShadow: '0 1px 2px rgba(13,17,27,0.06), 0 24px 48px -12px rgba(13,17,27,0.10)',
    },
    // The bill's header row: the brand left, the bill on the right.
    row({ flexShrink: 0, justifyContent: 'space-between', alignItems: 'center', height: 84, padding: '0 36px', borderBottom: `1px solid ${S.hair}` },
      row({ alignItems: 'center', gap: 12 },
        mark,
        row({ fontFamily: S.text, fontSize: 30, fontWeight: 600, letterSpacing: '-0.02em', color: S.ink }, 'Covered'),
      ),
      card.mode === 'answer'
        ? row({ alignItems: 'center', gap: 16 },
          card.sample ? pill('Example wallet', S.skyTint, S.skyInk, S.sky) : null,
          row({ alignItems: 'baseline', gap: 10 },
            label('Bill'),
            row({ fontFamily: S.text, fontSize: 22, fontWeight: 600, letterSpacing: '-0.01em', color: S.ink }, `${formatMoney(card.bill, card.currency)} · due ${formatDate(card.dueDate)}`)))
        : label('Bill protection on Solana'),
    ),
    row({ flexDirection: 'column', justifyContent: 'center', gap: 16, flex: 1, padding: '0 44px' },
      status ? row({}, status) : null,
      center,
      card.mode === 'answer'
        ? sub(`if the worst stretch of the past year came back before ${formatDate(card.dueDate)}`, 27)
        : null,
      stretchCountLine
        ? row({ alignItems: 'center', gap: 16 },
          meter,
          row({ fontFamily: S.text, fontSize: 20, color: S.ink }, stretchCountLine))
        : null,
    ),
    row({
      flexDirection: 'column', flexShrink: 0, gap: 6, padding: '14px 36px 18px', borderTop: `1px solid ${S.hair}`,
      fontFamily: S.text, fontSize: 18, color: S.inkDim,
    },
      row({ justifyContent: 'space-between', alignItems: 'center' },
        row({}, 'Data provided by CoinGecko'),
        row({}, 'History, not a forecast.'),
      ),
      row({ justifyContent: 'space-between', alignItems: 'center' },
        row({}, 'On-chain data provided by GeckoTerminal'),
        row({}, 'Not financial advice.'),
      ),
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

  const image = new ImageResponse(buildCardTree(parsed.card), {
    width: 1200,
    height: 630,
    fonts: loadFonts(),
    headers: {
      'Cache-Control': 'public, max-age=300',
    },
  });
  return image;
}
