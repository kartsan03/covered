// Share card image generator (/card): 1200x630 PNG via next/og ImageResponse.
// Retains the share-image layout and type scale on a soft charcoal card.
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
  // Static 400/500 files: the image renderer cannot read the variable font's weight axis.
  const dir = join(process.cwd(), 'public', 'fonts');
  const ui400 = readFileSync(join(dir, 'SpaceGrotesk-Regular.ttf'));
  const ui500 = readFileSync(join(dir, 'SpaceGrotesk-Medium.ttf'));
  const mono400 = readFileSync(join(dir, 'SpaceMono-Regular.ttf'));

  cachedFonts = [
    { name: 'Space Grotesk', data: ui400, weight: 400, style: 'normal' },
    { name: 'Space Grotesk', data: ui500, weight: 500, style: 'normal' },
    { name: 'Space Mono', data: mono400, weight: 400, style: 'normal' },
  ];
  return cachedFonts;
}

function buildCardTree(card) {
  const shortLine = `${formatMoney(card.shortBy, card.currency)} short`;
  const shortFontSize = shortLine.length > 17 ? 44 : 120;
  // The replay checks 365 - D calendar windows, so m also preserves the original D.
  const countLine = formatStretchCount(card.verdict, card.shortStretches, card.windowsChecked, 365 - card.windowsChecked, card.drops);
  // Say how many drops show in real prices when some appear only through a stand-in price.
  const stretchCountLine = countLine && Number.isInteger(card.observedDrops) && card.observedDrops < card.drops
    ? `${countLine.replace(/\.$/, '')}; ${card.observedDrops} ${card.observedDrops === 1 ? 'shows' : 'show'} in real prices.` : countLine;
  const headerRight = card.mode === 'answer'
    ? `${card.sample ? 'Example wallet \u00b7 ' : ''}Bill ${formatMoney(card.bill, card.currency)} \u00b7 due ${formatDate(card.dueDate)}`
    : 'Bill protection on Solana';

  let center;
  if (card.mode === 'default') {
    center = h('div', { style: { display: 'flex', flexDirection: 'column', gap: 28 } },
      h('div', {
        style: {
          display: 'flex',
          fontSize: 120,
          fontWeight: 500,
          lineHeight: 1,
          letterSpacing: '-0.02em',
          color: '#ffffff',
        },
      }, 'Covered'),
      h('div', {
        style: {
          display: 'flex',
          fontSize: 44,
          fontWeight: 400,
          lineHeight: 1.2,
          color: '#b2b2b2',
        },
      }, 'Would your crypto still pay the bill if the worst stretch came back?'),
    );
  } else if (card.beforeShort != null) {
    const nowLine = card.verdict === 'short'
      ? h('div', {
        style: {
          display: 'flex',
          flexWrap: 'wrap',
          maxWidth: '100%',
          alignSelf: 'flex-start',
          color: '#ffffff',
          padding: '6px 20px',
          fontSize: shortFontSize,
          fontWeight: 500,
          lineHeight: 1,
          letterSpacing: '-0.02em',
        },
      }, h('span', { style: { color: '#f2ff66' } }, formatMoney(card.shortBy, card.currency)), h('span', { style: { marginLeft: '0.25em' } }, 'short'))
      : h('div', {
        style: {
          display: 'flex',
          fontSize: 120,
          fontWeight: 500,
          lineHeight: 1,
          letterSpacing: '-0.02em',
          color: '#ffffff',
        },
      }, card.partial ? 'Covered' : 'Now covered');

    center = h('div', { style: { display: 'flex', flexDirection: 'column', gap: 16 } },
      h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 12 } },
        h('div', { style: { display: 'flex', fontSize: 24, fontWeight: 400, color: '#b2b2b2' } }, 'Before'),
        h('div', { style: { display: 'flex', fontSize: 30, fontWeight: 500, color: '#b2b2b2' } },
          `${formatMoney(card.beforeShort, card.currency)} short`),
      ),
      h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
        card.verdict === 'short'
          ? h('div', { style: { display: 'flex', fontSize: 24, fontWeight: 400, color: '#b2b2b2' } }, 'Now')
          : null,
        nowLine,
        card.partial
          ? h('div', { style: { display: 'flex', fontSize: 30, fontWeight: 400, color: '#b2b2b2' } }, 'On a partial check')
          : null,
        card.verdict === 'covered' && card.spare > 0
          ? h('div', { style: { display: 'flex', fontSize: 30, fontWeight: 400, color: '#ffffff' } },
            `${formatMoney(card.spare, card.currency)} to spare`)
          : null,
      ),
    );
  } else if (card.verdict === 'short') {
    center = h('div', { style: { display: 'flex', flexDirection: 'column', gap: 24 } },
      h('div', {
        style: {
          display: 'flex',
          flexWrap: 'wrap',
          maxWidth: '100%',
          alignSelf: 'flex-start',
          color: '#ffffff',
          padding: '8px 22px',
          fontSize: shortFontSize,
          fontWeight: 500,
          lineHeight: 1,
          letterSpacing: '-0.02em',
        },
      }, h('span', { style: { color: '#f2ff66' } }, formatMoney(card.shortBy, card.currency)), h('span', { style: { marginLeft: '0.25em' } }, 'short')),
    );
  } else {
    center = h('div', { style: { display: 'flex', flexDirection: 'column', gap: 20 } },
      h('div', {
        style: {
          display: 'flex',
          fontSize: 120,
          fontWeight: 500,
          lineHeight: 1,
          letterSpacing: '-0.02em',
          color: '#ffffff',
        },
      }, 'Covered'),
      card.partial
        ? h('div', { style: { display: 'flex', fontSize: 30, fontWeight: 400, color: '#b2b2b2' } }, 'On a partial check')
        : null,
      card.spare > 0
        ? h('div', { style: { display: 'flex', fontSize: 44, fontWeight: 400, color: '#ffffff' } },
          `${formatMoney(card.spare, card.currency)} to spare`)
        : null,
    );
  }

  return h('div', { style: { display: 'flex', width: 1200, height: 630, padding: 20, background: '#0A0C10' } }, h('div', {
    style: {
      width: '100%',
      height: '100%',
      background: '#11141A',
      border: '1px solid rgba(255,255,255,0.08)',
      borderRadius: 8,
      color: '#ffffff',
      fontFamily: 'Space Grotesk',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      padding: '23px 35px',
    },
  },
    h('div', {
      style: {
        display: 'flex',
        flexShrink: 0,
        justifyContent: 'space-between',
        alignItems: 'center',
        borderBottom: '1px solid rgba(255,255,255,0.08)',
        paddingBottom: 16,
        fontSize: 24,
        fontWeight: 400,
        color: '#b2b2b2',
      },
    },
      h('div', { style: { display: 'flex', color: '#ffffff', fontWeight: 500 } }, 'Covered'),
      h('div', { style: { display: 'flex' } }, headerRight),
    ),
    h('div', { style: { display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 12, flex: 1 } },
      center,
      card.mode === 'answer'
        ? h('div', { style: { display: 'flex', fontSize: 30, fontWeight: 400, color: '#b2b2b2' } },
          `if the worst stretch of the past year came back before ${formatDate(card.dueDate)}`)
        : null,
      stretchCountLine
        ? h('div', { style: { display: 'flex', fontSize: 24, fontWeight: 400, color: '#b2b2b2' } }, stretchCountLine)
        : null,
    ),
    h('div', {
      style: {
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        gap: 6,
        borderTop: '1px solid rgba(255,255,255,0.08)',
        paddingTop: 14,
        fontSize: 24,
        fontWeight: 400,
        color: '#b2b2b2',
      },
    },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
        h('div', { style: { display: 'flex' } }, 'Data provided by CoinGecko'),
        h('div', { style: { display: 'flex' } }, 'History, not a forecast.'),
      ),
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
        h('div', { style: { display: 'flex' } }, 'On-chain data provided by GeckoTerminal'),
        h('div', { style: { display: 'flex' } }, 'Not financial advice.'),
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
