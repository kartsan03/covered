// Runs one Protect swap through the app's own routes, with a key file in place of a browser wallet, for
// docs/SWAP-PROOF.md. It calls the same client code the Protect button runs: a fresh /api/check, /api/protect for the
// unsigned Jupiter transaction (with the same SOL ceiling check), /api/tx until Solana confirms, then fresh checks
// until the stablecoin shows. Without --send it is a dry run: it signs and asks Solana to simulate; nothing is sent.
// Like the Protect button, it never sends a quote older than 30 seconds (--hold waits that long first, to show it).
// The secret key is read from the file only to sign; it is never printed or written anywhere.
// Usage: node scripts/swap-run.mjs --key <keypair.json> --currency EUR --bill 12 --due 2026-12-27
//          [--base http://127.0.0.1:4820] [--rpc <url>] [--send] [--hold <seconds>] [--out <report.json>]
import { readFileSync, writeFileSync } from 'node:fs';
import { createPrivateKey, sign } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { base64ToBytes, encodeBase58 } from '../lib/ui/base58.mjs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fetchFreshCheck, fetchProtectQuote, getTargetBalance, isQuoteStale, pollBalanceUpdate, pollTxConfirmation } from '../lib/client/protect.mjs';
import { SOL } from '../lib/currencies.mjs';

const DEFAULT_RPC_URL = 'https://api.mainnet-beta.solana.com';

/** Read a Solana CLI keypair file (64 numbers: seed, then public key). Returns the address and a signer only. */
export function loadKeypair(path) {
  const bytes = Buffer.from(JSON.parse(readFileSync(path, 'utf8')));
  if (bytes.length !== 64) throw new Error('keypair file must hold 64 bytes');
  const publicKey = bytes.subarray(32);
  const privateKey = createPrivateKey({
    key: { kty: 'OKP', crv: 'Ed25519', d: bytes.subarray(0, 32).toString('base64url'), x: publicKey.toString('base64url') },
    format: 'jwk',
  });
  const address = encodeBase58(publicKey);
  return { address, signMessage: message => new Uint8Array(sign(null, message, privateKey)) };
}

function readCompactU16(bytes, offset) {
  let value = 0;
  for (let shift = 0, i = offset; ; shift += 7) {
    const byte = bytes[i++];
    if (byte === undefined || shift > 14) throw new Error('bad transaction bytes');
    value |= (byte & 0x7f) << shift;
    if (!(byte & 0x80)) return [value, i];
  }
}

/** Sign a serialized transaction that needs exactly one signature, from this wallet as fee payer. */
export function signTransaction(txBytes, keypair) {
  const [sigCount, sigStart] = readCompactU16(txBytes, 0);
  const message = txBytes.subarray(sigStart + 64 * sigCount);
  const p = message[0] & 0x80 ? 1 : 0; // versioned messages start with a version byte
  if (sigCount !== 1 || message[p] !== 1) throw new Error('expected a transaction with exactly one signer');
  const [, keysStart] = readCompactU16(message, p + 3);
  if (encodeBase58(message.subarray(keysStart, keysStart + 32)) !== keypair.address) {
    throw new Error('the transaction is not paid by this wallet');
  }
  const signed = Uint8Array.from(txBytes);
  signed.set(keypair.signMessage(message), sigStart);
  return signed;
}

async function rpc(url, method, params) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const body = await res.json();
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result;
}

/** The parts of a check answer the proof quotes. */
export function summariseAnswer(answer) {
  return {
    asOf: answer.asOf,
    inputs: answer.inputs,
    verdict: answer.verdict,
    shortBy: answer.shortBy,
    spare: answer.spare,
    worstStretch: answer.funnel?.worstStretch,
    worstWindow: answer.funnel?.worstWindow,
    holdings: (answer.holdings || []).map(h => ({ symbol: h.symbol, mint: h.mint, amount: h.amount })),
    protect: answer.protect && {
      possible: answer.protect.possible,
      target: answer.protect.target,
      targetMint: answer.protect.targetMint,
      outAmount: answer.protect.outAmount,
      outAmountAtomic: answer.protect.outAmountAtomic,
      solEstimate: answer.protect.solEstimate,
      solLimit: answer.protect.solLimit,
      after: answer.protect.after,
    },
  };
}

async function main() {
  const { values } = parseArgs({
    options: {
      key: { type: 'string' }, currency: { type: 'string' }, bill: { type: 'string' }, due: { type: 'string' },
      base: { type: 'string', default: 'http://127.0.0.1:4820' }, rpc: { type: 'string', default: DEFAULT_RPC_URL },
      send: { type: 'boolean', default: false }, hold: { type: 'string', default: '0' }, out: { type: 'string' },
    },
  });
  if (!values.key || !values.currency || !values.bill || !values.due) throw new Error('need --key, --currency, --bill and --due');
  const holdSeconds = Number(values.hold);
  if (!(holdSeconds >= 0 && holdSeconds <= 120)) throw new Error('--hold must be 0 to 120 seconds');
  const key = loadKeypair(values.key);
  const fetchImpl = (path, opts) => fetch(new URL(path, values.base), opts);
  const checkParams = { currency: values.currency, bill: values.bill, dueDate: values.due, wallet: key.address };
  const report = { wallet: key.address, base: values.base, mode: values.send ? 'send' : 'dry run', startedAt: new Date().toISOString() };
  const save = () => { if (values.out) writeFileSync(values.out, `${JSON.stringify(report, null, 2)}\n`); };

  const before = await fetchFreshCheck(checkParams, { fetchImpl, timeoutMs: 60_000 });
  report.before = summariseAnswer(before);
  const protect = before.protect;
  if (before.verdict !== 'short' || !protect?.possible) throw new Error(`nothing to protect: verdict ${before.verdict}`);
  if (protect.fromMint && protect.fromMint !== SOL.mint) throw new Error('this script only runs swaps that sell SOL');

  const { quote, quotedAt } = await fetchProtectQuote(
    { account: key.address, currency: values.currency, outAmountAtomic: protect.outAmountAtomic, maxSol: protect.solLimit ?? protect.solEstimate },
    { fetchImpl, timeoutMs: 30_000 },
  );
  report.quote = { quotedAt: new Date(quotedAt).toISOString(), solIn: quote.solIn, solMax: quote.solMax, outAmount: quote.outAmount, priceImpactPct: quote.priceImpactPct ?? null };
  const signed = Buffer.from(signTransaction(base64ToBytes(quote.transaction), key)).toString('base64');

  const preLamports = (await rpc(values.rpc, 'getBalance', [key.address, { commitment: 'confirmed' }])).value;
  const sim = (await rpc(values.rpc, 'simulateTransaction', [signed, {
    encoding: 'base64', sigVerify: true, commitment: 'confirmed', accounts: { encoding: 'base64', addresses: [key.address] },
  }])).value;
  const postLamports = sim.accounts?.[0]?.lamports;
  report.simulation = {
    err: sim.err, unitsConsumed: sim.unitsConsumed ?? null,
    solBefore: preLamports / 1e9, solAfter: Number.isFinite(postLamports) ? postLamports / 1e9 : null,
  };
  save();
  if (sim.err) throw new Error(`simulation failed: ${JSON.stringify(sim.err)}`);
  if (!values.send) {
    console.log(JSON.stringify(report, null, 2));
    console.log('Dry run green: signed and simulated; nothing was sent.');
    return;
  }

  if (holdSeconds) await sleep(holdSeconds * 1000);
  if (isQuoteStale(quotedAt)) {
    report.refused = { at: new Date().toISOString(), quoteAgeSeconds: (Date.now() - quotedAt) / 1000, rule: 'a quote older than 30 seconds is never sent' };
    save();
    console.log(JSON.stringify(report, null, 2));
    console.log(`Not sent: the quote is ${report.refused.quoteAgeSeconds.toFixed(1)} s old; the Protect button gets a fresh one first.`);
    process.exitCode = 2;
    return;
  }

  report.signature = await rpc(values.rpc, 'sendTransaction', [signed, { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 5 }]);
  report.sentAt = new Date().toISOString();
  save();
  const status = await pollTxConfirmation(report.signature, { fetchImpl });
  report.confirmation = status;
  save();
  if (!status.confirmed) throw new Error(`not confirmed: ${JSON.stringify(status)} (signature ${report.signature})`);

  const update = await pollBalanceUpdate(
    { checkParams, targetMint: protect.targetMint, previousBalance: getTargetBalance(before, protect.targetMint) },
    { fetchImpl },
  );
  const after = update.answer || update.lastAnswer;
  report.balancesUpdated = update.updated;
  report.after = after ? summariseAnswer(after) : null;
  report.finishedAt = new Date().toISOString();
  save();
  console.log(JSON.stringify(report, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch(err => { console.error(`swap-run: ${err.message}`); process.exitCode = 1; });
}
