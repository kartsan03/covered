// Engine entry points used by pages and API routes. STUB: returns the example answer until the engine lands.
// Contract: data/fixtures/answer-example.json (shape of every answer).
import example from '../../data/fixtures/answer-example.json' with { type: 'json' };

/**
 * @param {{ currency: string, bill: number, dueDate: string,
 *           wallet?: string, holdings?: { mint: string, amount: number }[], sampleId?: string,
 *           fresh?: boolean }} input  wallet XOR holdings; dueDate = YYYY-MM-DD (UTC)
 * @param {object} [deps] injectable fetch, key lookup, clock, cache (tests never touch the network)
 * @returns {Promise<object>} an answer (see the contract)
 */
export async function runCheck(input, deps = {}) {
  return structuredClone(example);
}

/** Precomputed sample answers for the landing page, in display order (ARS first). */
export function getSamples() {
  return [structuredClone(example)];
}

/** Savings note rows for one currency (precomputed). */
export function getSavings(code) {
  return structuredClone(example.savings);
}
