import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { GRID_DAYS, billSteps, summarisePoint, gridPoint, assertGridMatchesAnswer } from '../lib/sample-grid.mjs';

const samples = JSON.parse(readFileSync(new URL('../data/samples.json', import.meta.url), 'utf8'));

test('bill steps are round, about thirty, reach past what the wallet could sell and include the sample bill', () => {
  for (const [couldSell, bill, step] of [[751585.68, 450000, 25000], [13088.4, 12000, 500], [12011.2, 12000, 500], [1234.5, 777, 50]]) {
    const steps = billSteps(couldSell, bill);
    assert.ok(steps.includes(bill), `${bill} on the grid`);
    assert.ok(steps.at(-1) >= couldSell * 1.1, 'reaches past could-sell');
    assert.ok(steps.length >= 20 && steps.length <= 45, `${steps.length} steps`);
    assert.equal(steps[0], step);
    assert.deepEqual([...steps].sort((a, b) => a - b), steps);
  }
});

test('a grid point carries what the slider shows and must match the sample answer at its own bill and due date', () => {
  for (const answer of samples) {
    const own = summarisePoint(answer);
    assert.equal(own.days, answer.inputs.window);
    assert.ok(GRID_DAYS.includes(own.days));
    const grid = { points: [own, { ...own, bill: own.bill + 1 }] };
    assert.equal(gridPoint(grid, own.days, own.bill), own);
    assert.doesNotThrow(() => assertGridMatchesAnswer(grid, answer));
    assert.throws(() => assertGridMatchesAnswer({ points: [{ ...own, shortBy: own.shortBy + 1 }] }, answer), /does not match/);
    assert.throws(() => assertGridMatchesAnswer({ points: [] }, answer), /does not match/);
  }
});

test('the committed grid, once built, matches every sample and covers every due date and bill step', { skip: !existsSync(new URL('../data/sample-grid.json', import.meta.url)) }, () => {
  const grid = JSON.parse(readFileSync(new URL('../data/sample-grid.json', import.meta.url), 'utf8'));
  for (const answer of samples) {
    const g = grid.samples[answer.inputs.sampleId];
    assert.equal(g.asOf, answer.asOf);
    assertGridMatchesAnswer(g, answer);
    for (const days of GRID_DAYS) {
      for (const bill of billSteps(answer.funnel.couldSellNow, answer.inputs.bill)) {
        const p = gridPoint(g, days, bill);
        assert.ok(p, `${answer.inputs.sampleId} ${days} d ${bill}`);
        assert.equal(p.shortBy, Math.max(0, bill - p.worstStretch));
        assert.equal(p.verdict, p.shortBy > 0 ? 'short' : 'covered');
      }
    }
  }
});
