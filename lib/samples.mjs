import { SOL, TARGETS } from './currencies.mjs';
import { DAY, utcDay } from './engine/time.mjs';

const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const HUAHUA = '77RBCP95AFT9XRsx4xuGUHjBQsjcatGYCZ2VXx8Epump';
export const SAMPLES = Object.freeze([
  // HUAHUA is a thinly traded long-tail token: Jupiter pays about a tenth less than its price for this many.
  { id: 'ars', currency: 'ARS', bill: 450_000, days: 21, holdings: [{ mint: SOL.mint, amount: 1.5 }, { mint: HUAHUA, amount: 6_000_000 }, { mint: TARGETS.USDC.mint, amount: 60 }] },
  { id: 'try', currency: 'TRY', bill: 12_000, days: 14, holdings: [{ mint: SOL.mint, amount: 4 }, { mint: BONK, amount: 2_000_000 }, { mint: TARGETS.USDC.mint, amount: 25 }] },
  { id: 'php', currency: 'PHP', bill: 12_000, days: 30, holdings: [{ mint: SOL.mint, amount: 1.2 }, { mint: TARGETS.USDC.mint, amount: 120 }] },
]);

export function sampleInput(sample, now = Date.now()) {
  return { currency: sample.currency, bill: sample.bill, dueDate: utcDay(Number(now) + sample.days * DAY), holdings: structuredClone(sample.holdings), sampleId: sample.id };
}
