// Reads one finalized swap from Solana and prints what it did, for docs/SWAP-PROOF.md: the token sold, the stablecoin
// received, the network fee, any new token account deposit, and whether Jupiter ran it.
// Usage: node scripts/swap-proof.mjs <signature> [--wallet <address>] [--json] [--rpc <url>]
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_RPC_URL = 'https://api.mainnet-beta.solana.com';
const JUPITER = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const LAMPORTS = 1e9;

/** Per-owner token balance changes from a jsonParsed transaction's meta. */
function tokenChanges(meta, owner) {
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
  return [...mints].map(mint => ({ mint, change: (post.get(mint) || 0) - (pre.get(mint) || 0) })).filter(c => Math.abs(c.change) > 0);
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

export function formatSwap(s, symbols = {}) {
  const name = mint => symbols[mint] || mint;
  const lines = [
    `Signature: ${s.signature} (https://solscan.io/tx/${s.signature})`,
    `Finalized: slot ${s.slot}, ${s.time ?? 'time not reported'}; ${s.succeeded ? 'succeeded' : 'FAILED'}; ${s.viaJupiter ? 'routed by Jupiter' : 'no Jupiter instruction'}`,
    `Wallet: ${s.wallet}`,
    ...s.tokens.map(t => `${t.change < 0 ? 'Sold' : 'Received'}: ${Math.abs(t.change)} ${name(t.mint)}`),
    `SOL change in the wallet: ${s.solChange.toFixed(9)} SOL (network fee ${s.networkFeeSol.toFixed(9)} SOL; new token account deposit ${s.newAccountDepositSol.toFixed(9)} SOL)`,
  ];
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const get = flag => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };
  const signature = args.find((a, i) => !a.startsWith('--') && !['--wallet', '--rpc'].includes(args[i - 1]));
  if (!signature) { console.error('Usage: node scripts/swap-proof.mjs <signature> [--wallet <address>] [--json] [--rpc <url>]'); process.exit(2); }
  const summary = await readSwap(signature, { rpcUrl: get('--rpc') || DEFAULT_RPC_URL, wallet: get('--wallet') });
  const symbols = { EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC', HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr: 'EURC', So11111111111111111111111111111111111111112: 'wrapped SOL' };
  console.log(args.includes('--json') ? JSON.stringify(summary, null, 2) : formatSwap(summary, symbols));
}
