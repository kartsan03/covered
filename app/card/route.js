// Share card image generator (/card): 1200x630 PNG via next/og ImageResponse.
// Uses rails-ui "Article image" medium strictly: sizes 24/30/44/120, weights 400/500, 0 radius.
import { createElement as h } from 'react';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ImageResponse } from 'next/og.js';
import { parseCardQuery } from '../../lib/ui/card-query.mjs';
import { formatDate, formatMoney } from '../../lib/ui/format.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Strip the OpenType `fvar` table record from a variable TTF copy in memory.
 * Satori's bundled opentype.js throws in parseFvarAxis on SpaceGrotesk-wght.ttf
 * because font.names is undefined when parsing fvar; removing the directory entry
 * lets Satori read the font's outlines cleanly without touching the file on disk.
 */
function stripFvarTable(buf) {
  if (!buf || buf.length < 12) return buf;
  const numTables = buf.readUInt16BE(4);
  const kept = [];
  for (let i = 0; i < numTables; i++) {
    const offset = 12 + i * 16;
    if (offset + 16 > buf.length) return buf;
    const tag = buf.toString('ascii', offset, offset + 4);
    if (tag !== 'fvar') kept.push(buf.subarray(offset, offset + 16));
  }
  if (kept.length === numTables) return buf;
  const out = Buffer.from(buf);
  const n = kept.length;
  out.writeUInt16BE(n, 4);
  const pow2 = Math.pow(2, Math.floor(Math.log2(n)));
  const searchRange = 16 * pow2;
  out.writeUInt16BE(searchRange, 6);
  out.writeUInt16BE(Math.floor(Math.log2(n)), 8);
  out.writeUInt16BE(n * 16 - searchRange, 10);
  kept.forEach((rec, idx) => rec.copy(out, 12 + idx * 16));
  out.fill(0, 12 + n * 16, 12 + numTables * 16);
  return out;
}

let cachedFonts;
function loadFonts() {
  if (cachedFonts) return cachedFonts;
  const dir = join(process.cwd(), 'public', 'fonts');
  const staticReg = join(dir, 'SpaceGrotesk-Regular.ttf');
  const staticMed = join(dir, 'SpaceGrotesk-Medium.ttf');
  const varFont = join(dir, 'SpaceGrotesk-wght.ttf');

  const ui400 = existsSync(staticReg)
    ? readFileSync(staticReg)
    : stripFvarTable(readFileSync(varFont));
  const ui500 = existsSync(staticMed)
    ? readFileSync(staticMed)
    : ui400;
  const mono400 = readFileSync(join(dir, 'SpaceMono-Regular.ttf'));

  cachedFonts = [
    { name: 'Space Grotesk', data: ui400, weight: 400, style: 'normal' },
    { name: 'Space Grotesk', data: ui500, weight: 500, style: 'normal' },
    { name: 'Space Mono', data: mono400, weight: 400, style: 'normal' },
  ];
  return cachedFonts;
}

function buildCardTree(card) {
  const headerRight = card.mode === 'answer'
    ? `Bill ${formatMoney(card.bill, card.currency)} \u00b7 due ${formatDate(card.dueDate)}`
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
          background: '#f2ff66',
          color: '#191314',
          padding: '6px 20px',
          fontSize: 120,
          fontWeight: 500,
          lineHeight: 1,
          letterSpacing: '-0.02em',
        },
      }, `${formatMoney(card.shortBy, card.currency)} short`)
      : h('div', {
        style: {
          display: 'flex',
          fontSize: 120,
          fontWeight: 500,
          lineHeight: 1,
          letterSpacing: '-0.02em',
          color: '#ffffff',
        },
      }, 'Now covered');

    center = h('div', { style: { display: 'flex', flexDirection: 'column', gap: 24 } },
      h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
        h('div', { style: { display: 'flex', fontSize: 24, fontWeight: 400, color: '#b2b2b2' } }, 'Before'),
        h('div', { style: { display: 'flex', fontSize: 44, fontWeight: 500, color: '#b2b2b2' } },
          `${formatMoney(card.beforeShort, card.currency)} short`),
      ),
      h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
        h('div', { style: { display: 'flex', fontSize: 24, fontWeight: 400, color: '#b2b2b2' } }, 'Now'),
        nowLine,
        card.verdict === 'covered' && card.spare > 0
          ? h('div', { style: { display: 'flex', fontSize: 44, fontWeight: 400, color: '#ffffff' } },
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
          background: '#f2ff66',
          color: '#191314',
          padding: '8px 22px',
          fontSize: 120,
          fontWeight: 500,
          lineHeight: 1,
          letterSpacing: '-0.02em',
        },
      }, `${formatMoney(card.shortBy, card.currency)} short`),
      h('div', { style: { display: 'flex', fontSize: 30, fontWeight: 400, color: '#b2b2b2' } },
        `if the worst stretch of the past year came back before ${formatDate(card.dueDate)}`),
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
      card.spare > 0
        ? h('div', { style: { display: 'flex', fontSize: 44, fontWeight: 400, color: '#ffffff' } },
          `${formatMoney(card.spare, card.currency)} to spare`)
        : null,
      h('div', { style: { display: 'flex', fontSize: 30, fontWeight: 400, color: '#b2b2b2' } },
        `if the worst stretch of the past year came back before ${formatDate(card.dueDate)}`),
    );
  }

  return h('div', {
    style: {
      width: 1200,
      height: 630,
      background: '#000000',
      color: '#ffffff',
      fontFamily: 'Space Grotesk',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      padding: '44px 56px',
    },
  },
    h('div', {
      style: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderBottom: '1px solid rgba(255,255,255,0.2)',
        paddingBottom: 16,
        fontSize: 24,
        fontWeight: 400,
        color: '#b2b2b2',
      },
    },
      h('div', { style: { display: 'flex', color: '#ffffff', fontWeight: 500 } }, 'Covered'),
      h('div', { style: { display: 'flex' } }, headerRight),
    ),
    h('div', { style: { display: 'flex', flexDirection: 'column', justifyContent: 'center', flex: 1 } }, center),
    h('div', {
      style: {
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        borderTop: '1px solid rgba(255,255,255,0.2)',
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
      h('div', { style: { display: 'flex' } }, 'On-chain data provided by GeckoTerminal'),
    ),
  );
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
