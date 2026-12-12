import 'node:buffer'; // Server only, like check.mjs.
// The one real Protect swap (docs/SWAP-PROOF.md): both answers rebuilt from the chain's balances, and a re-read of the
// transaction from Solana on demand, compared with the balances those answers were built from.
import proofAnswers from '../../data/swap-proof/samples.json' with { type: 'json' };
import proofRecheck from '../../data/swap-proof/recheck.json' with { type: 'json' };
import { DEFAULT_RPC_URL, readSwap } from './swap-read.mjs';

// The proof run's second quote, held 35.5 s and then refused (docs/SWAP-PROOF.md, "A quote that was too old, refused").
export const STALE_QUOTE = Object.freeze({ quotedAt: '2026-12-06T18:36:25.000Z', heldMs: 35_500, inputSol: 0.0406, outAmount: 2.32, target: 'EURC', bill: 13 });

// The slot Solana finalized the proof transaction in, as read back by scripts/swap-proof.mjs (docs/SWAP-PROOF.md); the
// card's re-read shows the slot Solana answers with now.
export const PROOF_SLOT = 478_283_730;

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const SAME = 1e-9;

function side(answer) {
  const f = answer.funnel;
  return { verdict: answer.verdict, shortBy: answer.shortBy, spare: answer.spare, worstStretch: f.worstStretch,
    shortMap: f.shortMap, shortStretches: f.shortStretches, windowsChecked: f.windowsChecked,
    holdings: answer.holdings.map(h => ({ symbol: h.symbol, mint: h.mint, amount: h.amount })) };
}

// Every window of the year for the same wallet before and after the swap, for the card's chart; null when the rebuilt
// values do not end at the published worst window.
function proofWave(before, after) {
  const n = before.funnel.windowsChecked;
  const valid = (r, f) => Array.isArray(r?.stretchValues) && r.stretchValues.length === n
    && Math.abs(Math.min(...r.stretchValues) - f.worstStretch) <= 1e-6 * Math.max(1, Math.abs(f.worstStretch));
  const b = proofRecheck?.samples?.before;
  const a = proofRecheck?.samples?.after;
  if (!valid(b, before.funnel) || !valid(a, after.funnel)) return null;
  const round = v => Math.round(v * 1e4) / 1e4;
  const fill = r => typeof r.fillMap === 'string' && r.fillMap.length === n ? r.fillMap : null;
  return { values: b.stretchValues.map(round), after: a.stretchValues.map(round), fillMap: fill(b), afterFillMap: fill(a) };
}

/** What the page shows without any network: the two answers, the transaction and the refused quote. */
export function getSwapProof() {
  const list = Array.isArray(proofAnswers) ? proofAnswers : proofAnswers?.samples;
  const before = list?.find(a => a.inputs?.sampleId === 'before');
  const after = list?.find(a => a.inputs?.sampleId === 'after');
  const signature = proofRecheck?._meta?.signature;
  if (!before || !after || typeof signature !== 'string') return null;
  const { currency, bill, dueDate, window } = before.inputs;
  return { signature, slot: PROOF_SLOT, builtAt: proofRecheck._meta.built, currency, bill, dueDate, window,
    firstStart: before.funnel.firstStart, lastStart: before.funnel.lastStart,
    before: side(before), after: side(after), wave: proofWave(before, after), staleQuote: STALE_QUOTE };
}

/** The checker preset uses the executed swap's replay and balances from both sides of the transaction. */
export function getSwapProofPreset() {
  const proof = getSwapProof();
  if (!proof) return null;
  const list = Array.isArray(proofAnswers) ? proofAnswers : proofAnswers?.samples;
  const answer = list.find(a => a.inputs?.sampleId === 'before');
  const after = list.find(a => a.inputs?.sampleId === 'after');
  return {
    id: 'eur',
    label: 'EUR',
    signature: proof.signature,
    answer: {
      ...answer,
      funnel: { ...answer.funnel, stretchValues: proofRecheck.samples?.before?.stretchValues },
      protect: {
        ...answer.protect,
        after: { ...proof.after, stretchValues: proofRecheck.samples?.after?.stretchValues, holdings: after.holdings },
      },
    },
  };
}

/** True when the chain's balances (SOL and every token) equal the holdings an answer was built from. */
export function sameBalances(holdings, sol, tokens) {
  const built = new Map(holdings.map(h => [h.mint, h.amount]));
  if (Math.abs((built.get(SOL_MINT) || 0) - sol) > SAME) return false;
  const mints = new Set([...built.keys(), ...tokens.keys()]);
  mints.delete(SOL_MINT);
  return [...mints].every(mint => Math.abs((built.get(mint) || 0) - (tokens.get(mint) || 0)) <= SAME);
}

/** Re-reads the proof transaction from Solana and checks it against both published answers. */
export async function verifySwapProof({ proof = getSwapProof(), rpcUrl = process.env.SOLANA_RPC_URL?.trim() || DEFAULT_RPC_URL, fetchImpl } = {}) {
  if (!proof) throw new Error('no swap proof published');
  const read = await readSwap(proof.signature, { rpcUrl, ...(fetchImpl ? { fetchImpl } : {}) });
  const b = read.balances;
  const pre = new Map(b.tokens.map(t => [t.mint, t.before]));
  const post = new Map(b.tokens.map(t => [t.mint, t.after]));
  return {
    signature: read.signature, slot: read.slot, time: read.time, succeeded: read.succeeded, viaJupiter: read.viaJupiter,
    networkFeeSol: read.networkFeeSol, solBefore: b.solBefore, solAfter: b.solAfter,
    tokens: b.tokens.map(t => ({ mint: t.mint, symbol: proof.after.holdings.find(h => h.mint === t.mint)?.symbol || null, before: t.before, after: t.after })),
    matches: { before: sameBalances(proof.before.holdings, b.solBefore, pre), after: sameBalances(proof.after.holdings, b.solAfter, post) },
    readAt: new Date().toISOString(),
  };
}

/** GET handler: one fixed signature from the published data, never a user's input; one Solana read per 5 minutes. */
export function createSwapProofHandler({ verify = verifySwapProof, now = () => Date.now(), ttlMs = 300_000 } = {}) {
  let cached = null;
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  return {
    async GET() {
      if (cached && now() - cached.at < ttlMs) return json(cached.body);
      try {
        const body = await verify();
        cached = { at: now(), body };
        return json(body);
      } catch {
        return json({ message: 'Solana did not answer just now. The record above is unchanged; try again in a minute.' }, 502);
      }
    },
  };
}
