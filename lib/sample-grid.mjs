// The example wallets' answers at other bills and due dates, run by the same engine as the samples (scripts/build-derived.mjs),
// so the home page's bill slider and due-date buttons only ever show numbers the engine computed.

export const GRID_DAYS = Object.freeze([7, 14, 21, 30]);
const STEP_UNITS = [1, 2, 2.5, 5];
const TARGET_STEPS = 30;

/** Round bill amounts from one step up to a little past what the wallet could sell, always including the sample's own bill. */
export function billSteps(couldSellNow, bill) {
  const top = Math.max(couldSellNow * 1.1, bill);
  const power = 10 ** Math.floor(Math.log10(top / TARGET_STEPS));
  // The round step whose count lands closest to TARGET_STEPS.
  const step = [...STEP_UNITS, 10].map(u => u * power)
    .reduce((best, s) => (Math.abs(top / s - TARGET_STEPS) < Math.abs(top / best - TARGET_STEPS) ? s : best));
  const steps = [];
  for (let value = step; value <= Math.ceil(top / step) * step + step / 2; value += step) steps.push(Math.round(value));
  if (!steps.includes(bill)) steps.push(bill);
  return steps.sort((a, b) => a - b);
}

/** The parts of one answer the slider shows. */
export function summarisePoint(answer) {
  const p = answer.protect;
  return {
    bill: answer.inputs.bill,
    days: answer.inputs.window,
    dueDate: answer.inputs.dueDate,
    verdict: answer.verdict,
    shortBy: answer.shortBy,
    spare: answer.spare,
    worstStretch: answer.funnel.worstStretch,
    worstWindow: answer.funnel.worstWindow,
    protect: p ? {
      possible: p.possible,
      fromSymbol: p.fromSymbol,
      inputEstimate: p.inputEstimate,
      target: p.target,
      outAmount: p.outAmount,
      localAmount: p.localAmount,
      after: p.after,
      limitReason: p.limitReason,
    } : null,
  };
}

/** The grid point for one due date and bill, or null. */
export function gridPoint(grid, days, bill) {
  return grid?.points?.find(point => point.days === days && point.bill === bill) ?? null;
}

/** Throws unless the grid point at the sample's own bill and due date says exactly what the sample answer says. */
export function assertGridMatchesAnswer(grid, answer) {
  const point = gridPoint(grid, answer.inputs.window, answer.inputs.bill);
  const own = summarisePoint(answer);
  if (!point || JSON.stringify(point) !== JSON.stringify(own)) {
    throw new Error(`sample grid for ${answer.inputs.sampleId} does not match its answer at bill ${answer.inputs.bill}, ${answer.inputs.window} days`);
  }
}
