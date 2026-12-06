// Rebuilds the proof swap's answers from the wallet's confirmed balances, so the second implementation can rerun them:
// it reads the finalized transaction, takes the signer's balances before and after it (SOL and every token it owns),
// runs the check on each set as stated holdings at one fixed time with the same bill and due date, and writes
// samples.json and recheck.json in the published format (no wallet address) to the output directory.
// Then: node scripts/recheck.mjs --data <dir> --sample before --sample after [--json]   (add a key to refetch prices)
// Usage: node --env-file=<key file> scripts/build-swap-recheck.mjs --signature <sig> --currency EUR --bill 12 --due 2026-12-27 --out <dir> [--rpc <url>]
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createClient } from '../lib/server/coingecko.mjs';
import { runCheck } from '../lib/server/check.mjs';
import { loadSaleQuotes } from '../lib/server/sale-quotes.mjs';
import { loadMintRules } from '../lib/server/token-accounts.mjs';
import { SOL } from '../lib/currencies.mjs';
import { recheckSample } from './build-derived.mjs';

const DEFAULT_RPC_URL = 'https://api.mainnet-beta.solana.com';

/** The signer's holdings before and after one transaction (jsonParsed getTransaction result). */
export function balancesAround(tx) {
  if (!tx?.meta || tx.meta.err) throw new Error('transaction not found, not finalized or failed');
  const keys = tx.transaction.message.accountKeys.map(k => (typeof k === 'string' ? k : k.pubkey));
  const signer = keys[0];
  const side = (lamports, tokens) => {
    const holdings = [{ mint: SOL.mint, amount: lamports[0] / 1e9 }];
    for (const b of tokens || []) {
      if (b.owner !== signer) continue;
      const amount = Number(b.uiTokenAmount?.uiAmountString ?? 0);
      if (amount > 0) holdings.push({ mint: b.mint, amount });
    }
    return holdings;
  };
  return { signer, before: side(tx.meta.preBalances, tx.meta.preTokenBalances), after: side(tx.meta.postBalances, tx.meta.postTokenBalances) };
}

async function main() {
  const { values } = parseArgs({ options: {
    signature: { type: 'string' }, currency: { type: 'string' }, bill: { type: 'string' }, due: { type: 'string' },
    out: { type: 'string' }, rpc: { type: 'string', default: DEFAULT_RPC_URL },
  } });
  if (!values.signature || !values.currency || !values.bill || !values.due || !values.out) {
    throw new Error('need --signature, --currency, --bill, --due and --out');
  }
  const res = await fetch(values.rpc, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'getTransaction',
    params: [values.signature, { encoding: 'jsonParsed', commitment: 'finalized', maxSupportedTransactionVersion: 0 }] }) });
  const { before, after } = balancesAround((await res.json()).result);

  const time = Date.now();
  const deps = { now: () => time, cache: new Map() };
  const client = createClient(deps);
  const samples = [], recheck = {};
  for (const [id, holdings] of [['before', before], ['after', after]]) {
    let captured = null;
    const answer = await runCheck({ currency: values.currency, bill: Number(values.bill), dueDate: values.due, holdings, sampleId: id },
      { ...deps, client, loadSaleQuotes, loadMintRules, onReplay: r => { captured = r; } });
    samples.push(answer);
    recheck[id] = recheckSample(answer, captured, samples.length - 1);
    console.log(JSON.stringify({ id, holdings, verdict: answer.verdict, shortBy: answer.shortBy, spare: answer.spare,
      worstStretch: answer.funnel.worstStretch, worstWindow: answer.funnel.worstWindow }));
  }
  const out = resolve(values.out);
  await mkdir(out, { recursive: true });
  await writeFile(resolve(out, 'samples.json'), JSON.stringify(samples, null, 2) + '\n');
  await writeFile(resolve(out, 'recheck.json'), JSON.stringify({ _meta: { built: new Date(time).toISOString(), tolerancePct: 0.5,
    signature: values.signature, note: 'The proof swap: the check on the wallet\'s confirmed balances before and after it. Derived numbers only: no price series, no wallet address.' },
  samples: recheck }, null, 1) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(`build-swap-recheck: ${error.message}`); process.exitCode = 1; });
}
