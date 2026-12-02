import test from 'node:test';
import assert from 'node:assert/strict';
import example from '../data/fixtures/answer-example.json' with { type: 'json' };
import { base64ToBytes, encodeBase58, isSignature, shortHash } from '../lib/ui/base58.mjs';
import {
  atomicToDecimal,
  formatAsOf,
  formatDate,
  formatDateRange,
  formatMoney,
  formatPriceImpact,
  formatRateLine,
  formatRatioChangePct,
  formatSampleLabel,
  formatSignedPct,
  formatSol,
  formatTargetExplain,
  formatTokenAmount,
} from '../lib/ui/format.mjs';
import { buildCheckPath, dueDateBounds, errorCodeToField, validateCheckParams } from '../lib/ui/check-input.mjs';
import { buildWalletBrowseLinks, isCompatibleWallet, isUserRejection, listCompatibleWallets } from '../lib/client/wallet.mjs';
import {
  formatQuoteSummary,
  getTargetBalance,
  isQuoteStale,
  pollBalanceUpdate,
  pollTxConfirmation,
  signAndSendSwap,
} from '../lib/client/protect.mjs';
import { formatLastCheckLine, recordAndReadPrevious } from '../lib/client/last-check.mjs';

const ACCOUNT = '11111111111111111111111111111111';

test('money, token, date and percentage formatters match spec', () => {
  assert.equal(formatMoney(62000, 'ARS'), 'ARS 62,000');
  assert.equal(formatMoney(1736.1, 'ARS'), 'ARS 1,736');
  assert.equal(formatMoney(1616.34, 'ARS'), 'ARS 1,616');
  assert.equal(formatMoney(1000, 'EUR'), 'EUR 1,000');
  assert.equal(formatMoney(450, 'EUR'), 'EUR 450');
  assert.equal(formatMoney(41.25, 'EUR'), 'EUR 41.25');
  assert.equal(formatMoney(0, 'ARS'), 'ARS 0');

  assert.equal(formatTokenAmount(41.25, 'USDC'), '41.25');
  assert.equal(formatTokenAmount(60, 'USDC'), '60.00');
  assert.equal(formatTokenAmount(100, 'EURC'), '100.00');
  assert.equal(formatTokenAmount(0.575, 'SOL'), '0.575');
  assert.equal(formatTokenAmount(3.5, 'SOL'), '3.5');
  assert.equal(formatSol(1.391363305), '1.3914');
  assert.equal(formatTokenAmount(250, 'JUP'), '250');
  assert.equal(formatTokenAmount(19011, 'XYZ'), '19,011');
  assert.equal(atomicToDecimal('41250000', 6), '41.250000');
  assert.equal(atomicToDecimal('575000000', 9), '0.575000000');

  assert.equal(formatDate('2026-12-23'), '23 Dec');
  assert.equal(formatDate('2026-12-05T00:00:00Z'), '5 Dec');
  assert.equal(formatDateRange('2026-02-01', '2026-02-22'), '1\u201322 Feb');
  assert.equal(formatDateRange('2026-01-28', '2026-02-18'), '28 Jan\u201318 Feb');
  assert.equal(formatAsOf('2026-12-02T15:48:00Z'), '15:48 UTC \u00b7 2 Dec');

  assert.equal(formatRatioChangePct(0.6058), '\u221239%');
  assert.equal(formatRatioChangePct(0.97), '\u22123%');
  assert.equal(formatSignedPct(11.2), '+11.2%');
  assert.equal(formatSignedPct(-6.1), '\u22126.1%');
  assert.equal(formatSignedPct(0), '0%');
  assert.equal(formatPriceImpact(0.01), '0.01%');
  assert.equal(formatPriceImpact(0.002), '<0.01%');
  assert.equal(formatPriceImpact(0), '0%');
  assert.equal(formatTargetExplain('USDC'), 'a coin that tracks the US dollar');
  assert.equal(formatTargetExplain('EURC'), 'a coin that tracks the euro');
});

test('rate line and sample label match spec copy', () => {
  const localLine = formatRateLine(example.rate);
  assert.equal(
    localLine,
    "ARS 1,736 per dollar on Binance, 7.4% above CoinGecko's reference rate (ARS 1,616). Left out: Bitso, flagged as an outlier.",
  );

  const refLine = formatRateLine({ currency: 'NGN', usdToLocal: 1550, source: 'reference', exchanges: [], dropped: [] });
  assert.match(refLine, /No local exchange price on CoinGecko for NGN; using its reference rate/);

  assert.equal(
    formatSampleLabel(example),
    'Sample: 3.5 SOL, 250 JUP, 60 USDC \u00b7 bill ARS 450,000 due in 21 days',
  );
});

test('base58 encodes 64-byte signatures including leading zeros and decodes base64 bytes', () => {
  // Known vector: "Hello World" -> "JxF12TrwUP45BMd"
  const hello = new TextEncoder().encode('Hello World');
  assert.equal(encodeBase58(hello), 'JxF12TrwUP45BMd');

  // 64 zero bytes -> 64 leading '1's
  const allZeros = new Uint8Array(64);
  const zeroSig = encodeBase58(allZeros);
  assert.equal(zeroSig, '1'.repeat(64));
  assert.equal(isSignature(zeroSig), true);

  // Leading zero bytes + non-zero payload -> valid 64-byte Solana signature
  const sigBytes = new Uint8Array(64);
  sigBytes[0] = 0;
  sigBytes[1] = 0;
  for (let i = 2; i < 64; i++) sigBytes[i] = (i * 31 + 5) & 255;
  const sig = encodeBase58(sigBytes);
  assert.ok(sig.startsWith('11'));
  assert.equal(isSignature(sig), true);

  // Base64 -> Uint8Array round-trip
  const b64 = Buffer.from([0, 1, 2, 253, 254, 255]).toString('base64');
  assert.deepEqual([...base64ToBytes(b64)], [0, 1, 2, 253, 254, 255]);
  assert.equal(shortHash('1234567890abcdef', 4, 4), '1234\u2026cdef');
});

test('check input validator enforces tomorrow..+365 days and maps error codes to fields', () => {
  const fixedNow = () => Date.parse('2026-12-02T15:00:00Z');
  assert.deepEqual(dueDateBounds(fixedNow()), {
    today: '2026-12-02',
    min: '2026-12-03',
    max: '2027-12-02',
  });

  const ok = validateCheckParams(
    { c: 'ars', b: '450000', d: '2026-12-23', w: ACCOUNT },
    { now: fixedNow },
  );
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.input, { currency: 'ARS', bill: 450000, dueDate: '2026-12-23', wallet: ACCOUNT });
  assert.equal(buildCheckPath(ok.input), `/check?c=ARS&b=450000&d=2026-12-23&w=${ACCOUNT}`);

  // Boundary failures: today and +366 days
  assert.equal(validateCheckParams({ c: 'ARS', b: '450000', d: '2026-12-02', w: ACCOUNT }, { now: fixedNow }).field, 'dueDate');
  assert.equal(validateCheckParams({ c: 'ARS', b: '450000', d: '2027-12-03', w: ACCOUNT }, { now: fixedNow }).field, 'dueDate');
  assert.equal(validateCheckParams({ c: 'ARS', b: '450000', d: '2026-02-30', w: ACCOUNT }, { now: fixedNow }).field, 'dueDate');

  assert.equal(errorCodeToField('BAD_WALLET'), 'wallet');
  assert.equal(errorCodeToField('INVALID_DUE_DATE'), 'dueDate');
  assert.equal(errorCodeToField('BILL_TOO_SMALL'), 'bill');
  assert.equal(errorCodeToField('UNSUPPORTED_CURRENCY'), 'currency');
  assert.equal(errorCodeToField('UPSTREAM_DOWN'), 'form');
});

test('wallet-standard filtering, browse links, and user rejection detection work', () => {
  const goodWallet = {
    name: 'Phantom',
    chains: ['solana:mainnet'],
    features: {
      'standard:connect': { connect: async () => ({ accounts: [] }) },
      'solana:signAndSendTransaction': { signAndSendTransaction: async () => [] },
    },
  };
  const wrongChain = { ...goodWallet, name: 'DevnetOnly', chains: ['solana:devnet'] };
  const noSend = { ...goodWallet, name: 'ReadOnly', features: { 'standard:connect': { connect: async () => ({ accounts: [] }) } } };

  assert.equal(isCompatibleWallet(goodWallet), true);
  assert.equal(isCompatibleWallet(wrongChain), false);
  assert.equal(isCompatibleWallet(noSend), false);

  const list = listCompatibleWallets({ get: () => [goodWallet, goodWallet, wrongChain, noSend] });
  assert.deepEqual(list.map(w => w.name), ['Phantom']);

  const pageUrl = 'https://covered.example/check?c=ARS&b=450000&d=2026-12-23';
  const links = buildWalletBrowseLinks(pageUrl, 'https://covered.example');
  assert.equal(
    links.phantom,
    `https://phantom.com/ul/browse/${encodeURIComponent(pageUrl)}?ref=${encodeURIComponent('https://covered.example')}`,
  );
  assert.equal(
    links.solflare,
    `https://solflare.com/ul/v1/browse/${encodeURIComponent(pageUrl)}?ref=${encodeURIComponent('https://covered.example')}`,
  );

  assert.equal(isUserRejection({ code: 4001 }), true);
  assert.equal(isUserRejection(new Error('User rejected the request.')), true);
  assert.equal(isUserRejection(new Error('RPC timeout')), false);
});

test('client protect flow formats quote, enforces 30s staleness, signs bytes, and polls tx + balance', async () => {
  assert.equal(
    formatQuoteSummary({ solIn: 0.575, solMax: 0.578, outAmount: '41.250000', priceImpactPct: 0.01 }, 'USDC'),
    'You send about 0.575 SOL (at most 0.578). You get 41.25 USDC. Price impact 0.01%. Network fee: a fraction of a cent.',
  );
  assert.equal(isQuoteStale(1000, 30_999), false);
  assert.equal(isQuoteStale(1000, 31_001), true);

  const rawSig = Uint8Array.from({ length: 64 }, (_, i) => (i + 3) & 255);
  let sentInput = null;
  const sig = await signAndSendSwap({
    wallet: {
      features: {
        'solana:signAndSendTransaction': {
          signAndSendTransaction: async input => {
            sentInput = input;
            return [{ signature: rawSig }];
          },
        },
      },
    },
    account: { address: ACCOUNT },
    transactionBase64: Buffer.from([1, 2, 3, 4]).toString('base64'),
  });
  assert.equal(sentInput.chain, 'solana:mainnet');
  assert.ok(sentInput.transaction instanceof Uint8Array);
  assert.deepEqual([...sentInput.transaction], [1, 2, 3, 4]);
  assert.equal(sig, encodeBase58(rawSig));
  assert.equal(isSignature(sig), true);

  let clock = 0;
  let txPolls = 0;
  const txRes = await pollTxConfirmation(sig, {
    now: () => clock,
    sleep: async ms => { clock += ms; },
    fetchImpl: async () => {
      txPolls++;
      return Response.json(txPolls < 2 ? { status: 'pending', confirmed: false, failed: false } : { status: 'confirmed', confirmed: true, failed: false });
    },
  });
  assert.equal(txRes.confirmed, true);
  assert.equal(txPolls, 2);

  // Balance poll waits until target balance grows
  clock = 0;
  let checkPolls = 0;
  const mint = example.protect.targetMint;
  const balRes = await pollBalanceUpdate(
    {
      checkParams: { currency: 'ARS', bill: 450000, dueDate: '2026-12-23', wallet: ACCOUNT },
      targetMint: mint,
      previousBalance: getTargetBalance(example, mint),
    },
    {
      now: () => clock,
      sleep: async ms => { clock += ms; },
      fetchImpl: async url => {
        checkPolls++;
        assert.match(url, /fresh=1/);
        const next = structuredClone(example);
        if (checkPolls >= 2) {
          next.verdict = 'covered';
          next.shortBy = 0;
          next.spare = 2000;
          next.holdings.find(h => h.mint === mint).amount = 101.25;
        }
        return Response.json(next);
      },
    },
  );
  assert.equal(balRes.updated, true);
  assert.equal(balRes.answer.verdict, 'covered');
  assert.equal(checkPolls, 2);
});

test('localStorage last-check history records checks and formats previous line', () => {
  const store = new Map();
  const mockStorage = {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => { store.set(k, String(v)); },
  };
  const key = `/check?c=ARS&b=450000&d=2026-12-23&w=${ACCOUNT}`;
  const first = structuredClone(example);
  first.asOf = '2026-12-05T10:00:00Z';

  // First visit: no previous check
  assert.equal(recordAndReadPrevious(key, first, mockStorage), null);
  // Same snapshot reload: still no previous check
  assert.equal(recordAndReadPrevious(key, first, mockStorage), null);

  // Second check on a later date: shows first check
  const second = structuredClone(example);
  second.asOf = '2026-12-12T10:00:00Z';
  second.verdict = 'covered';
  second.shortBy = 0;
  second.spare = 12000;
  const prev = recordAndReadPrevious(key, second, mockStorage);
  assert.equal(formatLastCheckLine(prev), 'Last check 5 Dec: ARS 62,000 short');

  // Reloading second check keeps showing first check
  const prevAgain = recordAndReadPrevious(key, second, mockStorage);
  assert.equal(formatLastCheckLine(prevAgain), 'Last check 5 Dec: ARS 62,000 short');
});
