// Share card image generator (/card): 1200x630 PNG via next/og ImageResponse.
// Studio system: warm bone paper inside a 2px ink frame, Signal Orange for a shortfall, Emerald-Teal for covered,
// Saffron as the one highlight, Atkinson Hyperlegible Next for words and Geist Mono for figures.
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
  // Static 400/700 cuts of the page's variable text face: the image renderer cannot read a weight axis.
  const text = join(process.cwd(), 'app', 'fonts');
  // Geist Mono, the page's figure face, from the geist package's static files.
  const mono = join(process.cwd(), 'node_modules', 'geist', 'dist', 'fonts', 'geist-mono');
  cachedFonts = [
    { name: 'Atkinson Hyperlegible Next', data: readFileSync(join(text, 'AtkinsonHyperlegibleNext-Regular.ttf')), weight: 400, style: 'normal' },
    { name: 'Atkinson Hyperlegible Next', data: readFileSync(join(text, 'AtkinsonHyperlegibleNext-Bold.ttf')), weight: 700, style: 'normal' },
    { name: 'Geist Mono', data: readFileSync(join(mono, 'GeistMono-Regular.ttf')), weight: 400, style: 'normal' },
    { name: 'Geist Mono', data: readFileSync(join(mono, 'GeistMono-SemiBold.ttf')), weight: 600, style: 'normal' },
  ];
  return cachedFonts;
}

function buildCardTree(card) {
  // Studio tokens, the same values as app/globals.css. Text on paper uses ink or ink-dim; orange and teal fill the
  // status pill and colour the large figures only.
  const S = {
    paper: '#f3eee2', paperHi: '#fbf7ec', ink: '#151412', inkDim: '#4a463f',
    orange: '#e04a1b', teal: '#177e68', saffron: '#eab624',
    text: 'Atkinson Hyperlegible Next', mono: 'Geist Mono',
  };
  const isShort = card.verdict === 'short';
  const moneyShort = formatMoney(card.shortBy, card.currency);
  // Long amounts (VND, IDR) step down so the figure and its word stay on one line.
  const figureSize = moneyShort.length <= 10 ? 132 : moneyShort.length <= 14 ? 100 : 76;
  // The replay checks 365 - D calendar windows, so m also preserves the original D.
  const countLine = formatStretchCount(card.verdict, card.shortStretches, card.windowsChecked, 365 - card.windowsChecked, card.drops);
  // Say how many drops show in real prices when some appear only through a stand-in price.
  const stretchCountLine = countLine && Number.isInteger(card.observedDrops) && card.observedDrops < card.drops
    ? `${countLine.replace(/\.$/, '')}; ${card.observedDrops} ${card.observedDrops === 1 ? 'shows' : 'show'} in real prices.` : countLine;
  const hasCounts = Number.isInteger(card.shortStretches) && Number.isInteger(card.windowsChecked) && card.windowsChecked > 0;

  const row = (style, ...children) => h('div', { style: { display: 'flex', ...style } }, ...children);
  const pill = (label, background, color) => row({
    alignItems: 'center', gap: 8, padding: '5px 12px', border: `2px solid ${S.ink}`, background, color,
    fontFamily: S.mono, fontSize: 17, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase',
  }, row({ width: 9, height: 9, background: color }), label);
  const figure = (amount, word, color) => row({ alignItems: 'baseline', flexWrap: 'wrap', color },
    row({ fontFamily: S.text, fontSize: figureSize, fontWeight: 700, lineHeight: 1, letterSpacing: '-0.025em' }, amount),
    row({ marginLeft: 20, fontFamily: S.text, fontSize: Math.round(figureSize * 0.42), fontWeight: 700, lineHeight: 1 }, word));
  const bigWord = (word, color) => row({ fontFamily: S.text, fontSize: 120, fontWeight: 700, lineHeight: 1, letterSpacing: '-0.025em', color }, word);
  const sub = (text, size = 30, color = S.inkDim) => row({ fontFamily: S.text, fontSize: size, fontWeight: 400, lineHeight: 1.25, color }, text);

  let status = null;
  let center;
  if (card.mode === 'default') {
    center = row({ flexDirection: 'column', gap: 26 },
      bigWord('Covered', S.ink),
      row({ width: 132, height: 10, background: S.saffron }),
      sub('Would your crypto still pay the bill if the worst stretch came back?', 44, S.ink),
    );
  } else if (card.beforeShort != null) {
    status = isShort ? pill('Still short', S.orange, S.paperHi)
      : card.partial ? pill('Partial check', S.saffron, S.ink) : pill('Protected', S.teal, S.paperHi);
    center = row({ flexDirection: 'column', gap: 14 },
      row({ alignItems: 'baseline', gap: 14, fontFamily: S.mono, fontSize: 24, color: S.inkDim },
        row({ fontWeight: 600, letterSpacing: '0.08em' }, 'BEFORE'),
        row({}, `${formatMoney(card.beforeShort, card.currency)} short`),
      ),
      isShort
        ? row({ flexDirection: 'column', gap: 8 },
          row({ fontFamily: S.mono, fontSize: 24, fontWeight: 600, letterSpacing: '0.08em', color: S.inkDim }, 'NOW'),
          figure(moneyShort, 'short', S.orange))
        : bigWord(card.partial ? 'Covered' : 'Now covered', S.teal),
      card.partial ? sub('On a partial check') : null,
      !isShort && card.spare > 0 ? sub(`${formatMoney(card.spare, card.currency)} to spare`, 34, S.ink) : null,
    );
  } else if (isShort) {
    status = pill('Shortfall', S.orange, S.paperHi);
    center = figure(moneyShort, 'short', S.orange);
  } else {
    status = card.partial ? pill('Partial check', S.saffron, S.ink) : pill('Covered', S.teal, S.paperHi);
    center = row({ flexDirection: 'column', gap: 14 },
      bigWord('Covered', S.teal),
      card.partial ? sub('On a partial check') : null,
      card.spare > 0 ? sub(`${formatMoney(card.spare, card.currency)} to spare`, 40, S.ink) : null,
    );
  }

  // Share of the year's stretches that came up short, drawn to scale: orange short, teal covered.
  const meter = hasCounts ? row({ width: 240, height: 16, flexShrink: 0, border: `2px solid ${S.ink}`, background: S.teal },
    card.shortStretches > 0
      ? row({ width: Math.max(4, Math.round(236 * card.shortStretches / card.windowsChecked)), height: '100%', background: S.orange })
      : null,
  ) : null;

  return row({ width: 1200, height: 630, padding: 22, background: S.paper },
    row({
      width: '100%', height: '100%', flexDirection: 'column', justifyContent: 'space-between',
      border: `2px solid ${S.ink}`, background: S.paper, color: S.ink, fontFamily: S.text,
    },
    // Studio bar: brand left, the bill on the right in figures.
    row({ flexShrink: 0, justifyContent: 'space-between', alignItems: 'center', height: 66, padding: '0 30px', borderBottom: `2px solid ${S.ink}` },
      row({ alignItems: 'center', gap: 12 },
        row({ width: 22, height: 22, background: S.saffron, border: `2px solid ${S.ink}` }),
        row({ fontFamily: S.text, fontSize: 28, fontWeight: 700, color: S.ink }, 'Covered'),
      ),
      card.mode === 'answer'
        ? row({ alignItems: 'center', gap: 16, fontFamily: S.mono, fontSize: 20, color: S.ink },
          card.sample ? row({ padding: '3px 10px', background: S.saffron, border: `2px solid ${S.ink}`, fontWeight: 600, fontSize: 16, letterSpacing: '0.08em', textTransform: 'uppercase' }, 'Example wallet') : null,
          row({}, `Bill ${formatMoney(card.bill, card.currency)} · due ${formatDate(card.dueDate)}`))
        : row({ fontFamily: S.mono, fontSize: 18, fontWeight: 600, letterSpacing: '0.08em', color: S.ink }, 'BILL PROTECTION ON SOLANA'),
    ),
    row({ flexDirection: 'column', justifyContent: 'center', gap: 16, flex: 1, padding: '0 36px' },
      status ? row({}, status) : null,
      center,
      card.mode === 'answer'
        ? sub(`if the worst stretch of the past year came back before ${formatDate(card.dueDate)}`, 28)
        : null,
      stretchCountLine
        ? row({ alignItems: 'center', gap: 16 },
          meter,
          row({ fontFamily: S.mono, fontSize: 20, color: S.ink }, stretchCountLine))
        : null,
    ),
    row({
      flexDirection: 'column', flexShrink: 0, gap: 6, padding: '12px 30px 14px', borderTop: `2px solid ${S.ink}`,
      fontFamily: S.mono, fontSize: 19, color: S.inkDim,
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
