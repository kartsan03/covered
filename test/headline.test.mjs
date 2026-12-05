import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateHeadline, headlineLines } from '../lib/ui/headline.mjs';
import { getHeadline } from '../lib/server/check.mjs';

const data = JSON.parse(readFileSync(new URL('../data/headline.json', import.meta.url), 'utf8'));

test('headline.json is aggregates only and every headline number comes from its real-price set', () => {
  assert.doesNotMatch(JSON.stringify(data), /[1-9A-HJ-NP-Za-km-z]{32,44}/);
  const h = getHeadline(), r = h.realPriceSet;
  const lines = headlineLines(h);
  assert.equal(lines.key, `${r.short['1.5']} of ${r.wallets}`);
  assert.ok(lines.lead.startsWith("Holding 1.5 times the bill, about half of the wallets trading on Solana's busiest pools would have come up short if January 2026 came back"));
  assert.ok(r.short['1.5'] / r.wallets >= 0.45 && r.short['1.5'] / r.wallets <= 0.55);
  // "mostly from SOL's own fall" only while SOL is most of the loss on the same wallets.
  assert.equal(lines.lead.endsWith(", mostly from SOL's own fall."), r.solShareOfShortfallPct > 50);
  assert.equal(lines.second, `Counting every token as if it fell like SOL marks all ${r.wallets} short; replaying each token finds ${r.short['1.5']}.`);
  assert.ok(lines.detail.startsWith(`${r.wallets} of ${h._meta.walletsKept} wallets read on 5 Dec 2026 had a real CoinGecko price for every token in January 2026`));
  assert.ok(lines.detail.includes(`${r.short['2']} of ${r.wallets} short at 2 times, ${r.short['1.5']} at 1.5 times, ${r.short['1.25']} at 1.25 times`));
});

test('headline wording follows the data: share words, SOL clause and the SOL-only count change when the numbers do', () => {
  const h = structuredClone(data), r = h.realPriceSet;
  r.short['1.5'] = r.solOnlyRule.replayShortAt15 = Math.round(r.wallets * 0.6); r.solShareOfShortfallPct = 40;
  assert.ok(headlineLines(h).lead.includes(' more than half of the wallets ')); assert.ok(headlineLines(h).lead.endsWith('came back.'));
  r.short['1.5'] = r.solOnlyRule.replayShortAt15 = Math.round(r.wallets * 0.3);
  assert.ok(headlineLines(h).lead.includes(` ${Math.round(r.short['1.5'] / r.wallets * 100)}% of the wallets `));
  r.solOnlyRule.flaggedAt15 = 10;
  assert.ok(headlineLines(h).second.includes(`marks 10 of ${r.wallets} short`));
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
  for (const broken of [r => { delete r.realPriceSet; }, r => { r.realPriceSet.of = 1; }, r => { r.realPriceSet.short['1.5'] = 0; },
    r => { r.realPriceSet.solOnlyRule.replayShortAt15 = 1; }, r => { r.realPriceSet.wallets = 500; }]) {
    const h = structuredClone(data); broken(h); assert.equal(getHeadline(h), null);
  }
});
