// Reads one finalized swap from Solana (server side only: the public RPC refuses browser requests that carry an Origin).
// Used by scripts/swap-proof.mjs and by /api/swap-proof.
export const DEFAULT_RPC_URL = 'https://api.mainnet-beta.solana.com';
const JUPITER = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const LAMPORTS = 1e9;

/** Per-owner token balances before and after, from a jsonParsed transaction's meta. */
function tokenBalances(meta, owner) {
  const sum = list => {
    const m = new Map();
    for (const b of list || []) {
      if (b.owner !== owner) continue;
      const amount = Number(b.uiTokenAmount?.uiAmountString ?? 0);
      m.set(b.mint, (m.get(b.mint) || 0) + amount);
    }
    return m;
  };
  const pre = sum(meta.preTokenBalances), post = sum(meta.postTokenBalances);
  const mints = new Set([...pre.keys(), ...post.keys()]);
  return [...mints].map(mint => ({ mint, before: pre.get(mint) || 0, after: post.get(mint) || 0 }));
}

function tokenChanges(meta, owner) {
  return tokenBalances(meta, owner).map(b => ({ mint: b.mint, change: b.after - b.before })).filter(c => Math.abs(c.change) > 0);
}

/** Summarise a getTransaction (jsonParsed) result for one wallet: the signer unless another is given. */
export function summariseSwap(tx, wallet) {
  if (!tx?.meta || !tx?.transaction) throw new Error('transaction not found or not finalized');
  const keys = tx.transaction.message.accountKeys.map(k => (typeof k === 'string' ? k : k.pubkey));
  const signer = wallet || keys[0];
  const i = keys.indexOf(signer);
  if (i < 0) throw new Error('wallet is not part of this transaction');
  const solChange = (tx.meta.postBalances[i] - tx.meta.preBalances[i]) / LAMPORTS;
  // New token accounts: zero lamports before, some after, owned by the token programs (their deposit is the "rent").
  const created = keys.map((key, k) => ({ key, before: tx.meta.preBalances[k], after: tx.meta.postBalances[k] }))
    .filter(a => a.before === 0 && a.after > 0);
  const tokens = tokenChanges(tx.meta, signer);
  const programs = new Set([
    ...tx.transaction.message.instructions.map(ix => ix.programId),
    ...(tx.meta.innerInstructions || []).flatMap(g => g.instructions.map(ix => ix.programId)),
  ]);
  return {
    signature: tx.transaction.signatures[0],
    slot: tx.slot,
    time: tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null,
    succeeded: tx.meta.err === null,
    wallet: signer,
    networkFeeSol: tx.meta.fee / LAMPORTS,
    newAccountDepositSol: created.reduce((s, a) => s + a.after, 0) / LAMPORTS,
    // The wallet's SOL change includes the fee and any deposit; a SOL sale shows up here too.
    solChange,
    tokens,
    // The wallet's balances just before and just after, to compare with the balances an answer was built from.
    balances: { solBefore: tx.meta.preBalances[i] / LAMPORTS, solAfter: tx.meta.postBalances[i] / LAMPORTS,
      tokens: tokenBalances(tx.meta, signer) },
    viaJupiter: programs.has(JUPITER),
  };
}

export async function readSwap(signature, { rpcUrl = DEFAULT_RPC_URL, fetchImpl = globalThis.fetch, wallet } = {}) {
  const response = await fetchImpl(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction',
      params: [signature, { encoding: 'jsonParsed', commitment: 'finalized', maxSupportedTransactionVersion: 1 }] }),
  });
  if (!response.ok) throw new Error(`Solana answered ${response.status}`);
  const body = await response.json();
  if (body.error) throw new Error(`Solana: ${body.error.message}`);
  return summariseSwap(body.result, wallet);
}

