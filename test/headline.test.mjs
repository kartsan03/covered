import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateHeadline, headlineLines } from '../lib/ui/headline.mjs';
import { getHeadline } from '../lib/server/check.mjs';

const data = JSON.parse(readFileSync(new URL('../data/headline.json', import.meta.url), 'utf8'));

test('headline.json is aggregates only and every headline number comes from it', () => {
  assert.doesNotMatch(JSON.stringify(data), /[1-9A-HJ-NP-Za-km-z]{32,44}/);
  const h = getHeadline();
  const at = t => h.sensitivity.find(s => s.holdingsToBill === t);
  const lines = headlineLines(h);
  assert.equal(lines.key, `1 in ${Math.round(h._meta.walletsKept / at(2).januaryShort)}`);
  assert.ok(lines.lead.startsWith('Even holding twice the bill, about ' + lines.key + " wallets trading on Solana's busiest pools"));
  assert.ok(lines.detail.includes(`${at(2).januaryShort} of ${h._meta.walletsKept} short at 2 times, ${at(1.5).januaryShort} of ${h._meta.walletsKept} at 1.5 times`));
});

test('headline wording follows the data: share and SOL clause change when the numbers do', () => {
  const h = structuredClone(data);
  const s15 = h.sensitivity.find(s => s.holdingsToBill === 1.5);
  s15.januaryShort = Math.floor(h._meta.walletsKept * 0.4);
  h.solShareOfShortfallPct = 40;
  assert.equal(headlineLines(h).second, `At 1.5 times, ${Math.round(s15.januaryShort / h._meta.walletsKept * 100)}% would.`);
});

test('malformed or inconsistent headline data is rejected', () => {
  assert.equal(validateHeadline(null), null);
  const zero = structuredClone(data); zero.sensitivity.find(s => s.holdingsToBill === 2).januaryShort = 0;
  assert.equal(getHeadline(zero), null);
  const mismatch = structuredClone(data); mismatch.sensitivity[0].walletsChecked = 1;
  assert.equal(getHeadline(mismatch), null);
  const tooMany = structuredClone(data); tooMany.sensitivity[0].januaryShort = tooMany.sensitivity[0].walletsShort + 1;
  assert.equal(getHeadline(tooMany), null);
  const a = getHeadline(); a._meta.walletsKept = -1; assert.equal(getHeadline()._meta.walletsKept, data._meta.walletsKept);
});
