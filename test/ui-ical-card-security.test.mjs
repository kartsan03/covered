import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { runInNewContext } from 'node:vm';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';
import example from '../data/fixtures/answer-example.json' with { type: 'json' };
import { buildReminderIcs, escapeIcalText, foldIcalLine, formatReminderMessage } from '../lib/ui/ical.mjs';
import { buildCardPath, parseCardQuery } from '../lib/ui/card-query.mjs';
import { formatDate, formatMoney, formatStretchCount } from '../lib/ui/format.mjs';
import * as reminderRoute from '../app/api/reminder.ics/route.js';
import * as cardRoute from '../app/card/route.js';
import { getSamples, getStretchWave } from '../lib/server/check.mjs';
import { DrawdownPlot } from '../lib/ui/drawdown.mjs';

const ORIGIN = 'https://covered.example';
const ACCOUNT = '11111111111111111111111111111111';
const PNG_MAGIC = '89504e470d0a1a0a';

test('iCalendar output uses CRLF, <=75-octet folding, weekly UNTIL, and escaped text', () => {
  assert.equal(escapeIcalText('a, b; c\\d\ne'), 'a\\, b\\; c\\\\d\\ne');

  const longLine = 'DESCRIPTION:' + 'A'.repeat(180);
  const folded = foldIcalLine(longLine);
  const encoder = new TextEncoder();
  for (const part of folded.split('\r\n')) {
    assert.ok(encoder.encode(part).length <= 75, `Line exceeded 75 octets: ${part.length}`);
  }
  assert.equal(folded.replace(/\r\n /g, ''), longLine);

  const res = buildReminderIcs({
    currency: 'ARS',
    bill: '450000',
    dueDate: '2026-12-23',
    wallet: ACCOUNT,
    origin: ORIGIN,
    now: () => Date.parse('2026-12-02T15:00:00Z'),
  });
  assert.equal(res.ok, true);

  // Strictly CRLF everywhere, no bare LF
  assert.ok(res.body.endsWith('\r\n'));
  const stripped = res.body.replace(/\r\n/g, '');
  assert.equal(stripped.includes('\n'), false);
  assert.equal(stripped.includes('\r'), false);

  // Every physical line <= 75 UTF-8 octets
  for (const line of res.body.split('\r\n').slice(0, -1)) {
    assert.ok(encoder.encode(line).length <= 75, `Folded ICS line > 75 octets: ${line}`);
  }

  // Unfold and verify properties
  const unfolded = res.body.replace(/\r\n /g, '').split('\r\n');
  assert.ok(unfolded.includes('BEGIN:VCALENDAR'));
  assert.ok(unfolded.includes('END:VCALENDAR'));
  assert.ok(unfolded.includes('DTSTART;VALUE=DATE:20261209'));
  assert.ok(unfolded.includes('DTEND;VALUE=DATE:20261210'));
  assert.ok(unfolded.includes('RRULE:FREQ=WEEKLY;UNTIL=20261223'));
  assert.ok(unfolded.includes('SUMMARY:Check my bill is still covered'));
  const expectedUrl = `${ORIGIN}/check?c=ARS&b=450000&d=2026-12-23&w=${ACCOUNT}`;
  assert.ok(unfolded.includes(`URL:${expectedUrl}`));
  assert.ok(unfolded.some(l => l.startsWith('DESCRIPTION:') && l.includes(expectedUrl)));

  // Due date within <7 days clamps start to due date
  const soon = buildReminderIcs({
    currency: 'EUR',
    bill: '800',
    dueDate: '2026-12-05',
    origin: ORIGIN,
    now: () => Date.parse('2026-12-02T15:00:00Z'),
  });
  assert.equal(soon.ok, true);
  assert.equal(soon.startDate, '2026-12-05');

  // Route response headers and 400 validation
  const routeOk = reminderRoute.GET(new Request(`${ORIGIN}/api/reminder.ics?c=ARS&b=450000&d=2026-12-23&w=${ACCOUNT}`));
  assert.equal(routeOk.status, 200);
  assert.equal(routeOk.headers.get('content-type'), 'text/calendar; charset=utf-8');
  assert.match(routeOk.headers.get('content-disposition'), /covered-reminder\.ics/);
  assert.match(routeOk.headers.get('x-reminder-start-date'), /^\d{4}-\d{2}-\d{2}$/);
  const routeBad = reminderRoute.GET(new Request(`${ORIGIN}/api/reminder.ics?c=BAD&b=0&d=nope`));
  assert.equal(routeBad.status, 400);
});

test('each bill gets its own stable calendar UID and the reminder keeps the exchange fee in its links', () => {
  const wallet = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  const now = () => Date.parse('2026-12-02T15:00:00Z');
  const ics = input => buildReminderIcs({ currency: 'EUR', bill: '12', dueDate: '2026-12-23', wallet, origin: ORIGIN, now, ...input });
  const lines = result => result.body.replace(/\r\n /g, '').split('\r\n');
  const uid = result => lines(result).find(l => l.startsWith('UID:'));

  // EUR 12 and EUR 250 on the same wallet and date are two events; saving the same check again keeps its UID.
  assert.notEqual(uid(ics({})), uid(ics({ bill: '250' })));
  assert.equal(uid(ics({})), uid(ics({})));
  assert.equal(uid(ics({ bill: '12' })), uid(ics({ bill: '12.00' })));
  assert.match(uid(ics({})), /^UID:covered-eur-20261223-[0-9a-f]{16}@covered\.example$/);
  // Every other check parameter moves it too, the whole address included (two addresses sharing their first 12 characters).
  const twin = '11111111111111111111111111111111';
  const twin2 = '11111111111111111111111111111112';
  assert.equal(twin.slice(0, 12), twin2.slice(0, 12));
  const ids = [ics({}), ics({ currency: 'GBP' }), ics({ dueDate: '2026-12-24' }), ics({ exchangeFeePct: '1.5' }),
    ics({ wallet: twin }), ics({ wallet: twin2 }), ics({ wallet: '' })].map(uid);
  assert.equal(new Set(ids).size, ids.length);

  // The fee reaches both re-check links in the calendar file.
  const withFee = ics({ exchangeFeePct: '1.5' });
  const expectedUrl = `${ORIGIN}/check?c=EUR&b=12&d=2026-12-23&w=${wallet}&x=1.5`;
  assert.equal(withFee.checkUrl, expectedUrl);
  assert.ok(lines(withFee).includes(`URL:${expectedUrl}`));
  assert.ok(lines(withFee).some(l => l.startsWith('DESCRIPTION:') && l.includes(expectedUrl)));
  assert.doesNotMatch(ics({ exchangeFeePct: '0' }).checkUrl, /x=/);
  for (const bad of ['11', '-1', '1.234', 'abc']) assert.equal(ics({ exchangeFeePct: bad }).status, 400, bad);

  // Through the route, as the result screens link to it.
  const res = reminderRoute.GET(new Request(`${ORIGIN}/api/reminder.ics?c=EUR&b=12&d=2027-01-05&w=${wallet}&x=2.5`));
  assert.equal(res.status, 200);
  return res.text().then(body => assert.ok(body.replace(/\r\n /g, '').includes(`URL:${ORIGIN}/check?c=EUR&b=12&d=2027-01-05&w=${wallet}&x=2.5`)));
});

test('reminder confirmation names the downloaded calendar weekday including a due date within a week', () => {
  for (const [dueDate, weekday, date] of [
    ['2026-12-30', 'Wednesday', '30 Dec'],
    ['2026-12-05', 'Saturday', '5 Dec'],
    ['2026-12-02', 'Wednesday', '2 Dec'],
    ['2027-01-10', 'Wednesday', '10 Jan'],
  ]) {
    const result = buildReminderIcs({ currency: 'PHP', bill: '15000', dueDate, origin: ORIGIN, now: () => Date.parse('2026-12-02T23:59:59Z') });
    assert.equal(result.ok, true);
    assert.equal(formatReminderMessage(result.startDate, result.dueDate), `Saved covered-reminder.ics. Open it to add a reminder every ${weekday} until ${date}. It includes a link back to this check.`);
    assert.match(result.body, new RegExp(`DTSTART;VALUE=DATE:${result.startDate.replaceAll('-', '')}`));
  }
  assert.equal(formatReminderMessage(null, '2026-12-30'), '');
  assert.equal(formatReminderMessage('2026-12-09', '2026-02-30'), '');
});

test('card query validation bounds inputs, ignores wallets, and /card renders valid PNGs', async () => {
  // Default empty query (Blink icon)
  const def = parseCardQuery('');
  assert.equal(def.ok, true);
  assert.equal(def.card.mode, 'default');

  // Valid short query (wallet param ignored)
  const shortQ = parseCardQuery(`c=ARS&b=450000&d=2026-12-23&short=62000&w=${ACCOUNT}`);
  assert.equal(shortQ.ok, true);
  assert.equal(shortQ.card.verdict, 'short');
  assert.equal(shortQ.card.shortBy, 62000);
  assert.equal('wallet' in shortQ.card, false);

  // Valid Before / Now query
  const beforeNow = parseCardQuery('c=ARS&b=450000&d=2026-12-23&spare=2000&before=62000');
  assert.equal(beforeNow.ok, true);
  assert.equal(beforeNow.card.verdict, 'covered');
  assert.equal(beforeNow.card.spare, 2000);
  assert.equal(beforeNow.card.beforeShort, 62000);

  // buildCardPath never puts wallet in query
  const cardPath = buildCardPath(example, { beforeShort: 62000 });
  assert.equal(cardPath, '/card?c=ARS&b=450000&d=2026-12-23&short=62000&before=62000&drops=1&od=1&ex=1');
  assert.equal(cardPath.includes('w='), false);

  // Invalid queries rejected
  for (const qs of [
    'c=XXX&b=100&d=2026-12-23&short=10',
    'c=ARS&b=-5&d=2026-12-23&short=10',
    'c=ARS&b=100&d=2026-02-30&short=10',
    'c=ARS&b=100&d=2026-12-23&short=10&spare=5',
    'c=ARS&b=100&d=2026-12-23',
    'c=ARS&b=100&d=2026-12-23&short=10&before=' + '9'.repeat(25),
    'c=ARS&c=EUR&b=100&d=2026-12-23&short=10',
  ]) {
    assert.equal(parseCardQuery(qs).ok, false, qs);
  }

  // Live ImageResponse PNG rendering via /card route
  for (const path of [
    '/card',
    buildCardPath(getSamples()[0], { wave: getStretchWave('ars') }),
    '/card?c=ARS&b=450000&d=2026-12-23&short=62000',
    '/card?c=ARS&b=450000&d=2026-12-23&spare=12000',
    '/card?c=ARS&b=450000&d=2026-12-23&spare=2000&before=62000',
    '/card?c=ARS&b=450000&d=2026-12-23&short=62000&n=1&m=344',
    '/card?c=ARS&b=450000&d=2026-12-23&spare=2000&before=62000&n=0&m=344',
    '/card?c=VND&b=26000000&d=2026-12-23&short=26000000&n=78&m=344',
    '/card?c=VND&b=26000000&d=2026-12-23&short=26000000&before=26000000&n=78&m=344',
    '/card?c=KWD&b=1234.567&d=2026-12-23&short=0.001&n=1&m=344',
  ]) {
    const res = await cardRoute.GET(new Request(`${ORIGIN}${path}`));
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get('content-type') || '', /^image\/png/);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.equal(buf.subarray(0, 8).toString('hex'), PNG_MAGIC, path);
    assert.ok(buf.byteLength > 5000, path);
  }

  const invalidCard = await cardRoute.GET(new Request(`${ORIGIN}/card?c=INVALID&b=100&d=2026-12-23&short=10`));
  assert.equal(invalidCard.status, 400);
});

test('/card uses the stone palette and bill-card frame, credits CoinGecko, and leaks no wallet address', async () => {
  const source = readFileSync(new URL('../app/card/route.js', import.meta.url), 'utf8');
  const buildTree = runInNewContext(`(${source.slice(source.indexOf('function buildCardTree'), source.indexOf('export async function GET')).trim()})`,
    { h, formatDate, formatMoney, formatStretchCount });
  const markup = query => renderToStaticMarkup(buildTree(parseCardQuery(query).card));
  // Real-looking Solana addresses in every parameter a caller might try, plus the signature of the proof swap.
  const pubkey = 'BiwemDUkLiieHqqyKJDsmsRyt8x4JeLs1TDNf9JEDFfh';
  const wallets = [pubkey, ACCOUNT, 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'];
  const leak = wallets.map(w => `&w=${w}&wallet=${w}&address=${w}&owner=${w}&pubkey=${w}`).join('');
  const queries = [
    '',
    'c=ARS&b=450000&d=2026-12-23&short=20068&n=1&m=344&drops=1&od=1&ex=1',
    'c=ARS&b=450000&d=2026-12-23&spare=12000&n=0&m=344',
    'c=EUR&b=12&d=2026-12-27&spare=0.21&before=4.26&n=0&m=344',
    'c=ARS&b=450000&d=2026-12-23&spare=12000&pc=1',
  ];
  for (const query of queries) {
    const parsed = parseCardQuery(`${query}${leak}`);
    assert.equal(parsed.ok, true, query);
    assert.deepEqual(parsed.card, parseCardQuery(query).card, `wallet params change nothing: ${query}`);
    const html = renderToStaticMarkup(buildTree(parsed.card));
    for (const w of wallets) assert.ok(!html.includes(w), `no wallet in card markup: ${query}`);
    assert.doesNotMatch(html, /[1-9A-HJ-NP-Za-km-z]{32,44}/, 'nothing address-shaped on the card');
    // Stone frame: a white bill card with a warm hairline, a 16px radius and soft depth on warm stone with the dot grid,
    // Inter only.
    assert.match(html, /^<div style="display:flex;width:1200px;height:630px;padding:28px;background-color:#f5f4f0;background-image:radial-gradient\(circle at 1px 1px, rgba\(20,20,20,0\.16\) 1px, transparent 0\);background-size:24px 24px">/);
    assert.match(html, /border-radius:16px;overflow:hidden;border:1px solid #e4e1da;background:#ffffff;color:#141414;font-family:Inter;box-shadow:/);
    assert.match(html, /font-family:Inter/);
    assert.doesNotMatch(html, /Atkinson|Geist Mono|Caveat|#eab624|#f3eee2|#151412|#f7fafc|#d9e6f2|#f05434/, 'nothing left of the old paper or sky card');
    // One attribution bar: both sources (as wordmarks in the PNG) and one caveat.
    assert.match(html, /Data provided by<\/div>.*CoinGecko.*GeckoTerminal/);
    assert.equal(html.split('Historical replay · not financial advice').length - 1, 1);
    assert.doesNotMatch(html, /Bill protection on Solana|History, not a forecast/);
  }
  // The wordmarks are the grey lockups, drawn as images with their names as alt text.
  const marks = { coingecko: { src: 'data:image/svg+xml;base64,Q0c=', ratio: 1000 / 219 }, geckoterminal: { src: 'data:image/svg+xml;base64,R1Q=', ratio: 1002 / 190 } };
  const branded = renderToStaticMarkup(buildTree(parseCardQuery(queries[1]).card, { marks }));
  assert.match(branded, /<img src="data:image\/svg\+xml;base64,Q0c=" alt="CoinGecko" width="110" height="24"/);
  assert.match(branded, /<img src="data:image\/svg\+xml;base64,R1Q=" alt="GeckoTerminal" width="127" height="24"/);
  // Concrete header badges: the bill currency and the stress window, or the currency count on the default card; the
  // read-only promise is a solid, legible pill.
  assert.match(markup(queries[1]), /ARS · 21-day stress test/);
  assert.match(markup('c=ARS&b=450000&d=2026-12-23&short=62000'), /ARS · past-year stress test/);
  const plain = renderToStaticMarkup(buildTree(parseCardQuery('').card, { currencyCount: 44 }));
  assert.match(plain, /Stress test · 44 bill currencies/);
  assert.match(plain, /background:#0a68b8;color:#ffffff[^>]*>.*Read-only check on Solana/);
  // The cue names the site only when given a public host, and never a wallet.
  assert.match(markup(queries[1]), /Check your own wallet.*Read-only · nothing to sign/);
  assert.match(plain, /Check my wallet.*Paste any Solana address · nothing to sign/);
  const hosted = renderToStaticMarkup(buildTree(parseCardQuery(queries[1]).card, { site: 'covered.example' }));
  assert.match(hosted, />covered\.example<\/div>/);
  const publicHost = runInNewContext(`(${source.slice(source.indexOf('function publicHost'), source.indexOf('function buildCardTree')).trim()})`,
    { URL, process: { env: {} } });
  assert.equal(publicHost(), '');
  for (const [value, host] of [['https://covered.example', 'covered.example'], ['https://covered.example/', 'covered.example'],
    ['http://covered.example', ''], ['http://localhost:3000', ''], ['https://localhost', ''], ['https://127.0.0.1:3000', ''], ['not a url', '']]) {
    const read = runInNewContext(`(${source.slice(source.indexOf('function publicHost'), source.indexOf('function buildCardTree')).trim()})`,
      { URL, process: { env: { NEXT_PUBLIC_SITE_URL: value } } });
    assert.equal(read(), host, value);
  }
  // Each status is a soft pill on its hue's tint: shortfall in brick, covered in emerald, a partial check in quiet stone.
  assert.match(markup(queries[1]), /background:#fef2f0;color:#b42318;border:1px solid #f9d4ce[^>]*>.*Short/);
  assert.match(markup(queries[2]), /background:#e3f4ee;color:#0b7a5c[^>]*>.*Covered/);
  assert.match(markup(queries[3]), /background:#e3f4ee;color:#0b7a5c[^>]*>.*Protected/);
  assert.match(markup(queries[4]), /background:#eceae4;color:#4b4f57[^>]*>.*Partial check/);
  // The PNG itself is identical with or without wallet parameters: nothing from them reaches the image.
  for (const query of queries.slice(0, 3)) {
    const bytes = async qs => Buffer.from(await (await cardRoute.GET(new Request(`${ORIGIN}/card?${qs}`))).arrayBuffer());
    const [clean, withWallet] = await Promise.all([bytes(query), bytes(`${query}${leak}`.replace(/^&/, ''))]);
    assert.ok(clean.equals(withWallet), `same PNG bytes: ${query}`);
  }
  // Painted as the pages are: the corner is warm stone (red at least blue, no cool cast) and the card inside it is white.
  const res = await cardRoute.GET(new Request(`${ORIGIN}/card?${queries[1]}`));
  const { data, info } = await sharp(Buffer.from(await res.arrayBuffer())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = (x, y) => [...data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3)];
  const [r, , b] = px(5, 5);
  assert.ok(r >= b && r > 235 && r < 252, `stone corner: ${px(5, 5)}`);
  assert.deepEqual(px(1000, 300), [0xff, 0xff, 0xff]);
});

test('share cards round-trip replay geometry and draw the shared SVG with an obsidian figure', () => {
  const source = readFileSync(new URL('../app/card/route.js', import.meta.url), 'utf8');
  const buildTree = runInNewContext(`(${source.slice(source.indexOf('function buildCardTree'), source.indexOf('export async function GET')).trim()})`,
    { h, DrawdownPlot, formatDate, formatMoney, formatStretchCount });
  const answer = getSamples()[0];
  const wave = getStretchWave('ars');
  const params = new URL(buildCardPath(answer, { wave }), ORIGIN).searchParams;
  const { card } = parseCardQuery(params);
  assert.equal(card.chart.points.length, 344);
  assert.equal(card.chart.points.filter(([, y]) => y > card.chart.billY).length, answer.funnel.shortStretches);
  assert.equal(params.has('w'), false);
  const html = renderToStaticMarkup(buildTree(card));
  assert.match(html, /<svg viewBox="0 0 640 200"/);
  assert.match(html, /stroke="#0A68B8" stroke-width="2"/);
  assert.match(html, /font-variant-numeric:tabular-nums;color:#141414[^>]*>ARS 20,068<\/div>/);
  for (const invalid of ['x'.repeat(800), 'x', '#'.repeat(params.get('v').length)]) {
    params.set('v', invalid);
    assert.equal(parseCardQuery(params).card.chart, undefined);
  }
});

test('card counts round-trip from answers and invalid optional counts are ignored', () => {
  const answer = structuredClone(example);
  Object.assign(answer.funnel, { shortStretches: 7, windowsChecked: 344 });
  const query = buildCardPath(answer).split('?')[1];
  assert.match(query, /n=7&m=344&ex=1$/);
  const parsed = parseCardQuery(query);
  assert.equal(parsed.card.shortStretches, 7);
  assert.equal(parsed.card.windowsChecked, 344);
  const base = 'c=ARS&b=450000&d=2026-12-23&short=62000';
  for (const suffix of ['n=0&m=0', 'n=0&m=365', 'n=365&m=365']) {
    const result = parseCardQuery(`${base}&${suffix}`);
    assert.equal(result.ok, true);
    assert.equal(result.card.windowsChecked, Number(new URLSearchParams(suffix).get('m')));
  }
  for (const suffix of ['n=1', 'm=344', 'n=-1&m=344', 'n=345&m=344', 'n=0&m=366', 'n=1.5&m=344',
    'n=NaN&m=344', 'n=1e2&m=344', 'n=&m=344', 'n=1&n=2&m=344', 'n=1&m=344&m=344', `n=${'9'.repeat(30)}&m=344`]) {
    const result = parseCardQuery(`${base}&${suffix}`);
    assert.equal(result.ok, true, suffix);
    assert.equal(result.card.shortStretches, undefined, suffix);
    assert.equal(result.card.windowsChecked, undefined, suffix);
  }
});

test('share cards show the exact count below the scope and keep both sources and the one caveat in the attribution bar', () => {
  const source = readFileSync(new URL('../app/card/route.js', import.meta.url), 'utf8');
  const buildTree = runInNewContext(`(${source.slice(source.indexOf('function buildCardTree'), source.indexOf('export async function GET')).trim()})`,
    { h, formatDate, formatMoney, formatStretchCount });
  for (const [verdict, count, text] of [
    ['short', 1, 'Short in 1 of the past year&#x27;s 344 stretches of 21 days.'],
    ['covered', 0, 'Covered in all 344 stretches of 21 days in the past year.'],
  ]) {
    const card = parseCardQuery(`c=ARS&b=450000&d=2026-12-23&${verdict === 'short' ? 'short=62000' : 'spare=2000'}&n=${count}&m=344`).card;
    for (const beforeShort of [null, 62000]) {
      const html = renderToStaticMarkup(buildTree({ ...card, beforeShort }));
      // Stone frame: a white card with a warm hairline and rounded corners; brick marks a shortfall, emerald covered.
      assert.match(html, /#f5f4f0/);
      assert.match(html, /border-radius:16px;overflow:hidden;border:1px solid #e4e1da/);
      assert.doesNotMatch(html, /#0A0C10|#11141A|#f2ff66|#eab624/i);
      if (verdict === 'covered') { assert.doesNotMatch(html, /#b42318/); assert.match(html, /color:#0b7a5c/); }
      else { assert.match(html, /color:#b42318/); assert.doesNotMatch(html, /color:#0b7a5c/); }
      assert.ok(html.includes(text));
      assert.ok(html.indexOf('if the worst stretch') < html.indexOf(text));
      assert.ok(html.indexOf(text) < html.indexOf('Data provided by'));
      assert.ok(html.indexOf('Data provided by') < html.indexOf('CoinGecko'));
      assert.ok(html.indexOf('CoinGecko') < html.indexOf('GeckoTerminal'));
      assert.equal(html.split('Historical replay · not financial advice').length - 1, 1);
    }
    for (const counts of [{ shortStretches: undefined }, { windowsChecked: 0 }]) {
      assert.ok(!renderToStaticMarkup(buildTree({ ...card, ...counts })).includes(text));
    }
  }
});

test('large bill cards keep the header, the cue and the attribution bar visible with space between them', async () => {
  for (const query of [
    'c=VND&b=26000000&d=2026-12-23&short=26000000&before=26000000&n=78&m=344',
    'c=ARS&b=450000&d=2026-12-23&spare=2000&before=62000&n=0&m=344',
  ]) {
    const response = await cardRoute.GET(new Request(`${ORIGIN}/card?${query}`));
    const { data, info } = await sharp(Buffer.from(await response.arrayBuffer())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    function ink(left, top, width, height) {
      // Text on the white card (ink, and the grey of the footer): count pixels well below the card's brightness.
      let pixels = 0;
      for (let y = top; y < top + height; y++) for (let x = left; x < left + width; x++) {
        const i = (y * info.width + x) * info.channels;
        if (data[i] < 140 && data[i + 1] < 140 && data[i + 2] < 140) pixels++;
      }
      return pixels;
    }
    assert.ok(ink(86, 40, 140, 50) > 100, 'Brand is visible');
    assert.ok(ink(52, 560, 200, 30) > 300, 'Data provided by is visible');
    assert.ok(ink(220, 560, 300, 30) > 500, 'CoinGecko and GeckoTerminal wordmarks are visible');
    assert.ok(ink(800, 560, 348, 30) > 300, 'The caveat is visible');
    assert.ok(ink(72, 470, 280, 52) > 3000, 'The cue is visible');
    assert.equal(ink(52, 446, 1096, 22), 0, 'Context stays above the cue');
    assert.equal(ink(52, 524, 1096, 34), 0, 'The cue stays above the attribution bar');
  }
});

test('KWD and BHD bills retain three decimals in share cards and calendar reminders', () => {
  for (const currency of ['KWD', 'BHD']) {
    const answer = structuredClone(example);
    answer.inputs.currency = currency; answer.inputs.bill = 1234.567; answer.shortBy = 0.001;
    const path = buildCardPath(answer, { beforeShort: 0.001 });
    assert.match(path, /b=1234.567/); assert.match(path, /short=0.001&before=0.001/);
    const parsed = parseCardQuery(path.split('?')[1]);
    assert.equal(parsed.ok, true); assert.equal(parsed.card.shortBy, 0.001);
    const reminder = buildReminderIcs({ currency, bill: '1234.567', dueDate: '2026-12-23', origin: ORIGIN,
      now: () => Date.parse('2026-12-02T15:00:00Z') });
    assert.equal(reminder.ok, true);
    assert.match(reminder.body.replace(/\r\n /g, ''), new RegExp(`${currency} 1[\\\\],234\\.567`));
  }
});

function walkFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...walkFiles(full));
    } else if (/\.(?:mjs|js|jsx)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

test('client files never import lib/server or node: modules or reference COINGECKO or non-public process.env', () => {
  const root = process.cwd();
  const candidates = [
    ...walkFiles(join(root, 'lib', 'client')),
    ...walkFiles(join(root, 'app')).filter(file => {
      const src = readFileSync(file, 'utf8');
      return /^\s*['"]use client['"]/.test(src);
    }),
  ];

  assert.ok(candidates.length >= 6, `Expected client files to scan, found ${candidates.length}`);

  for (const file of candidates) {
    const rel = relative(root, file);
    const src = readFileSync(file, 'utf8');

    assert.doesNotMatch(src, /from\s+['"][^'"]*lib\/server/, `${rel} imports lib/server`);
    assert.doesNotMatch(src, /import\s*\([^)]*lib\/server/, `${rel} dynamically imports lib/server`);
    assert.doesNotMatch(src, /from\s+['"]node:/, `${rel} imports node: module`);
    assert.doesNotMatch(src, /import\s*\(\s*['"]node:/, `${rel} dynamically imports node: module`);
    assert.doesNotMatch(src, /COINGECKO/, `${rel} references COINGECKO`);

    const envMatches = [...src.matchAll(/process\.env(?:\.([A-Za-z0-9_]+)|\[['"]([^'"]+)['"]\])?/g)];
    for (const m of envMatches) {
      const name = m[1] || m[2] || '';
      assert.equal(name, 'NEXT_PUBLIC_SITE_URL', `${rel} accesses forbidden process.env.${name || '(bare)'}`);
    }
  }
});

test('share cards use separate-drop words and accept drop counts without legacy stretch parameters', () => {
  const source=readFileSync(new URL('../app/card/route.js',import.meta.url),'utf8');
  const buildTree=runInNewContext(`(${source.slice(source.indexOf('function buildCardTree'),source.indexOf('export async function GET')).trim()})`,{h,formatDate,formatMoney,formatStretchCount});
  for(const [drops,text] of [[1,'One drop in the past year would have left you short.'],[3,'3 separate drops in the past year would have left you short.']]) {
    const card=parseCardQuery(`c=ARS&b=450000&d=2026-12-23&short=62000&drops=${drops}`).card;
    const html=renderToStaticMarkup(buildTree(card));
    assert.ok(html.includes(text));assert.ok(html.indexOf('if the worst stretch')<html.indexOf(text));
    assert.ok(html.indexOf(text)<html.indexOf('Data provided by'));
  }
});

test('sample share cards keep the example-wallet label; own-wallet cards never carry it', () => {
  const source=readFileSync(new URL('../app/card/route.js',import.meta.url),'utf8');
  const buildTree=runInNewContext(`(${source.slice(source.indexOf('function buildCardTree'),source.indexOf('export async function GET')).trim()})`,{h,formatDate,formatMoney,formatStretchCount});
  const sample=structuredClone(example); sample.inputs={...sample.inputs,kind:'sample',sampleId:'ars',wallet:null};
  const own=structuredClone(example); own.inputs={...own.inputs,kind:'wallet'};
  const samplePath=buildCardPath(sample); const ownPath=buildCardPath(own);
  assert.match(samplePath,/&ex=1$/); assert.doesNotMatch(ownPath,/ex=/);
  const sampleCard=parseCardQuery(samplePath.split('?')[1]).card; const ownCard=parseCardQuery(ownPath.split('?')[1]).card;
  assert.equal(sampleCard.sample,true); assert.equal('sample' in ownCard,false);
  assert.ok(renderToStaticMarkup(buildTree(sampleCard)).includes('Example wallet'));
  assert.ok(!renderToStaticMarkup(buildTree(ownCard)).includes('Example wallet'));
  for (const bad of ['ex=0','ex=yes','ex=1&ex=1']) assert.equal('sample' in parseCardQuery(`c=ARS&b=450000&d=2026-12-23&short=62000&${bad}`).card,false);
});

test('share cards say how many drops show in real prices when some need a stand-in', () => {
  const source=readFileSync(new URL('../app/card/route.js',import.meta.url),'utf8');
  const buildTree=runInNewContext(`(${source.slice(source.indexOf('function buildCardTree'),source.indexOf('export async function GET')).trim()})`,{h,formatDate,formatMoney,formatStretchCount});
  const answer=structuredClone(example);
  answer.funnel.shortDrops=[{firstStart:'2026-01-16',lastStart:'2026-01-23',observed:true},{firstStart:'2026-05-16',lastStart:'2026-05-16',observed:false}];
  const path=buildCardPath(answer); assert.match(path,/drops=2&od=1/);
  const card=parseCardQuery(path.split('?')[1]).card; assert.equal(card.observedDrops,1);
  assert.ok(renderToStaticMarkup(buildTree(card)).includes('2 separate drops in the past year would have left you short; 1 shows in real prices.'));
  answer.funnel.shortDrops.forEach(d=>{d.observed=true;});
  const all=parseCardQuery(buildCardPath(answer).split('?')[1]).card;
  assert.ok(renderToStaticMarkup(buildTree(all)).includes('2 separate drops in the past year would have left you short.'));
  for (const bad of ['od=3','od=x','od=1&od=1']) assert.equal('observedDrops' in parseCardQuery(`c=ARS&b=450000&d=2026-12-23&short=62000&drops=2&${bad}`).card,false);
  // Old answers without the flag keep the plain count.
  delete answer.funnel.shortDrops[0].observed; assert.doesNotMatch(buildCardPath(answer),/od=/);
});

test('/card reads every face from app/fonts, so the fonts ship with the route', () => {
  const source = readFileSync(new URL('../app/card/route.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /node_modules/, 'no font read from node_modules at run time');
  const fonts = new URL('../app/fonts/', import.meta.url);
  for (const file of ['Inter-Regular.ttf', 'Inter-SemiBold.ttf']) {
    assert.ok(source.includes(`'${file}'`), file);
    assert.ok(statSync(new URL(file, fonts)).size > 20000, file);
  }
  assert.match(readFileSync(new URL('Inter-OFL.txt', fonts), 'utf8'), /SIL Open Font License, Version 1\.1/);
});

test('an example reminder names its preset first, keeps it in the UID, and refuses a malformed one', () => {
  const now = () => Date.parse('2026-12-10T12:00:00Z');
  const base = { currency: 'TRY', bill: '12000', dueDate: '2026-12-31', origin: ORIGIN, now };
  const tryIcs = buildReminderIcs({ ...base, preset: 'try' });
  assert.equal(tryIcs.ok, true);
  assert.equal(tryIcs.checkUrl, `${ORIGIN}/check?s=try&c=TRY&b=12000&d=2026-12-31`);
  assert.ok(tryIcs.body.replace(/\r\n /g, '').includes(`URL:${ORIGIN}/check?s=try&c=TRY&b=12000&d=2026-12-31\r\n`));
  // Upper case is read as the same preset; an own-wallet reminder keeps its old UID and link.
  assert.equal(buildReminderIcs({ ...base, preset: 'TRY' }).checkUrl, tryIcs.checkUrl);
  const plain = buildReminderIcs(base);
  assert.equal(plain.checkUrl, `${ORIGIN}/check?c=TRY&b=12000&d=2026-12-31`);
  const uid = ics => ics.body.match(/^UID:(.+)$/m)[1];
  assert.notEqual(uid(tryIcs), uid(plain));
  assert.equal(uid(buildReminderIcs(base)), uid(plain));
  for (const preset of ['tr y', '<b>', 'x'.repeat(25), '../php']) {
    assert.deepEqual(buildReminderIcs({ ...base, preset }), { ok: false, status: 400, message: 'Choose a valid example.' });
  }
});

test('the reminder route passes s through, so the TRY and PHP examples\' reminders open their own replay', async () => {
  const due = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  for (const [preset, currency] of [['try', 'TRY'], ['php', 'PHP']]) {
    const res = reminderRoute.GET(new Request(`${ORIGIN}/api/reminder.ics?s=${preset}&c=${currency}&b=12000&d=${due}`));
    assert.equal(res.status, 200);
    const body = (await res.text()).replace(/\r\n /g, '');
    assert.ok(body.includes(`URL:${ORIGIN}/check?s=${preset}&c=${currency}&b=12000&d=${due}\r\n`), body);
  }
  const bad = reminderRoute.GET(new Request(`${ORIGIN}/api/reminder.ics?s=%3Cb%3E&c=TRY&b=12000&d=${due}`));
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { message: 'Choose a valid example.' });
});
