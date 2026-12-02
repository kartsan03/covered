import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import example from '../data/fixtures/answer-example.json' with { type: 'json' };
import { buildReminderIcs, escapeIcalText, foldIcalLine, formatReminderMessage } from '../lib/ui/ical.mjs';
import { buildCardPath, parseCardQuery } from '../lib/ui/card-query.mjs';
import * as reminderRoute from '../app/api/reminder.ics/route.js';
import * as cardRoute from '../app/card/route.js';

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
  assert.equal(cardPath, '/card?c=ARS&b=450000&d=2026-12-23&short=62000&before=62000');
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
    '/card?c=ARS&b=450000&d=2026-12-23&short=62000',
    '/card?c=ARS&b=450000&d=2026-12-23&spare=12000',
    '/card?c=ARS&b=450000&d=2026-12-23&spare=2000&before=62000',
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
