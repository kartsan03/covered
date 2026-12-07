// Reads one finalized swap from Solana and prints what it did, for docs/SWAP-PROOF.md: the token sold, the stablecoin
// received, the network fee, any new token account deposit, and whether Jupiter ran it.
// Usage: node scripts/swap-proof.mjs <signature> [--wallet <address>] [--json] [--rpc <url>]
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { DEFAULT_RPC_URL, readSwap, summariseSwap } from '../lib/server/swap-read.mjs';

export { readSwap, summariseSwap };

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
