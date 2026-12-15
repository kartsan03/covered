import test from 'node:test';
import assert from 'node:assert/strict';
import example from '../data/fixtures/answer-example.json' with { type: 'json' };
import samples from '../data/samples.json' with { type: 'json' };
import { base64ToBytes, encodeBase58, isSignature, shortHash } from '../lib/ui/base58.mjs';
import {
  atomicToDecimal,
  duplicateHoldingSymbols,
  formatAsOf,
  formatDueDateHint,
  formatHoldingAmount,
  formatHoldingDuplicateMint,
  isNotableUncounted,
  formatHoldingQuantity,
  formatLocalAsOf,
  formatDate,
  formatDateRange,
  formatMoney,
  formatPostSwapWorstStretch,
  formatPriceImpact,
  formatProtectAfterLine,
  formatProtectButtonLabel,
  formatProtectExplanation,
  formatProtectLimitReason,
  formatRateLine,
  formatRatioChangePct,
  formatSampleLabel,
  formatSampleAsOf,
  formatSignedPct,
  formatStablecoinExplanation,
  formatSol,
  formatSwapCustodyLine,
  formatSwapRiskLine,
  formatTargetExplain,
  formatTokenAmount,
  formatStretchCount,
  formatLowestWindow,
  formatWindowCount,
} from '../lib/ui/format.mjs';
import {
  ambiguousBillAmount,
  ambiguousBillMessage,
  buildCheckPath,
  buildCheckSubmission,
  currencyForLocale,
  dueDateBounds,
  editBillInput,
  errorCodeToField,
  formatBillInput,
  normalizeBillAmount,
  resolveCheckNavigation,
  stripBillFormatting,
  validateCheckParams,
} from '../lib/ui/check-input.mjs';
import { copyCheckLink } from '../lib/client/copy-link.mjs';
import { buildWalletBrowseLinks, isCompatibleWallet, isUserRejection, listCompatibleWallets } from '../lib/client/wallet.mjs';
import {
  fetchProtectQuote,
  canApproveRefreshedQuote,
  fetchFreshCheck,
  formatQuoteSummary,
  getTargetBalance,
  isQuoteStale,
  pollBalanceUpdate,
  pollTxConfirmation,
  signAndSendSwap,
} from '../lib/client/protect.mjs';
import { formatLastCheckLine, readLastCheckPath, readLastCheckedWallet, recordAndReadPrevious } from '../lib/client/last-check.mjs';

const ACCOUNT = '11111111111111111111111111111111';

test('a bill due today is accepted through the same UTC boundary as the engine', () => {
  const now = () => Date.parse('2026-12-02T23:59:59Z');
  assert.equal(dueDateBounds(now()).min, '2026-12-02');
  assert.equal(validateCheckParams({ c: 'EUR', b: '100', d: '2026-12-02', w: ACCOUNT }, { now }).ok, true);
  assert.equal(validateCheckParams({ c: 'EUR', b: '100', d: '2027-12-02', w: ACCOUNT }, { now }).ok, true);
});

test('live quote must fit the SOL spend used by the protect rerun', async () => {
  const request = { account: ACCOUNT, currency: 'ARS', outAmountAtomic: '41250000', maxSol: 0.578 };
  const quote = { transaction: 'AQIDBA==', solIn: 0.575, solMax: 0.577875, outAmount: '41.250000', priceImpactPct: 0.01 };
  assert.equal((await fetchProtectQuote(request, { fetchImpl: async () => Response.json(quote) })).quote.solMax, quote.solMax);
  for (const solMax of [0.578, 0.6, null, 'bad']) {
    await assert.rejects(fetchProtectQuote(request, { fetchImpl: async () => Response.json({ ...quote, solMax }) }), /Re-check your wallet/);
  }
});

for (const stage of ['confirmation', 'balances']) {
  test(`polling ${stage} aborts a stalled request at its deadline`, async () => {
    let aborted = false;
    const fetchImpl = (_url, options) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => {
        aborted = true;
        reject(new Error('Request aborted'));
      }, { once: true });
    });
    const options = { fetchImpl, timeoutMs: 20 };
    const poll = stage === 'confirmation'
      ? pollTxConfirmation('signature', options)
      : pollBalanceUpdate({ checkParams: { currency: 'ARS', bill: 100, dueDate: '2026-12-23', wallet: ACCOUNT }, targetMint: 'mint', previousBalance: 0 }, options);
    let timer;
    try {
      const result = await Promise.race([
        poll,
        new Promise((_resolve, reject) => { timer = setTimeout(() => reject(new Error('Polling is stuck on fetch past its deadline')), 200); }),
      ]);
      assert.equal(result.timedOut, true);
      assert.equal(aborted, true);
    } finally {
      clearTimeout(timer);
    }
  });
}

for (const stage of ['quote', 'fresh check']) {
  test(`${stage} aborts a stalled browser request`, async () => {
    const fetchImpl = (_url, options) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new Error('Request aborted')), { once: true });
    });
    const options = { fetchImpl, timeoutMs: 20 };
    const request = stage === 'quote' ? fetchProtectQuote({}, options) : fetchFreshCheck({}, options);
    let timer;
    try {
      await assert.rejects(Promise.race([
        request,
        new Promise((_resolve, reject) => { timer = setTimeout(() => reject(new Error('Request stayed stuck')), 200); }),
      ]), /Request aborted/);
    } finally {
      clearTimeout(timer);
    }
  });
}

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

test('rate line deduplicates repeated exchange names in order and sample label matches copy', () => {
  const localLine = formatRateLine(example.rate);
  assert.equal(
    localLine,
    "ARS 1,736 per dollar on Binance, 7.4% above CoinGecko's overall rate (ARS 1,616). Left out: Bitso, its price looked unusual.",
  );

  // Repeated exchange names (USDT + USDC pairs on same exchange) appear once in order
  const arsSampleLine = formatRateLine(samples[0].rate);
  assert.match(arsSampleLine, /on (Bitso and Binance|Binance and Bitso),/);
  assert.doesNotMatch(arsSampleLine, /Binance and Binance/);

  const trySampleLine = formatRateLine(samples[1].rate);
  // Names follow the order of the tickers CoinGecko returned for this sample (read, not fixed).
  const tryNames = [...new Set(samples[1].rate.exchanges.map(e => e.name))];
  assert.ok(trySampleLine.includes(`on ${tryNames.slice(0, -1).join(', ')} and ${tryNames.at(-1)},`), trySampleLine);

  const phpSampleLine = formatRateLine(samples[2].rate);
  assert.match(phpSampleLine, /on Coins\.ph,/);
  assert.doesNotMatch(phpSampleLine, /Coins\.ph and Coins\.ph/);

  // Duplicate dropped entries for the same exchange + reason appear once
  const dupDropped = formatRateLine({
    currency: 'ARS',
    usdToLocal: 1739,
    source: 'local',
    reference: 1617,
    gapPct: 7.5,
    exchanges: [
      { id: 'binance', name: 'Binance', pair: 'USDT/ARS', price: 1739 },
      { id: 'binance', name: 'Binance', pair: 'USDC/ARS', price: 1739 },
    ],
    dropped: [
      { id: 'bitso', name: 'Bitso', pair: 'USDT/ARS', reason: 'flagged as an outlier by CoinGecko' },
      { id: 'bitso', name: 'Bitso', pair: 'USDC/ARS', reason: 'flagged as an outlier by CoinGecko' },
    ],
  });
  assert.equal(
    dupDropped,
    "ARS 1,739 per dollar on Binance, 7.5% above CoinGecko's overall rate (ARS 1,617). Left out: Bitso, its price looked unusual.",
  );

  const refLine = formatRateLine({ currency: 'NGN', usdToLocal: 1550, source: 'reference', exchanges: [], dropped: [] });
  assert.match(refLine, /No local exchange price on CoinGecko for NGN; using CoinGecko's overall rate/);

  assert.equal(
    formatSampleLabel(example),
    'Sample: 3.5 SOL, 250 JUP, 60 USDC \u00b7 bill ARS 450,000 due in 21 days',
  );
});

test('protect copy builders explain the move size and post-move worst stretch for covered, short, and EUR', () => {
  // Covered after move (ARS sample shape)
  assert.equal(
    formatProtectButtonLabel(samples[0].protect, 'ARS'),
    `Review swap: ${formatMoney(samples[0].protect.localAmount, 'ARS')} into USDC`,
  );
  // Numbers come from data/samples.json, so a data rebuild does not break the copy test.
  const sampleAmount = (samples[0].protect.fromSymbol || 'SOL') === 'SOL' ? formatSol : formatHoldingAmount;
  const after = formatMoney(samples[0].protect.after.worstStretch, 'ARS');
  assert.equal(
    formatProtectExplanation(samples[0]),
    `Swaps about ${sampleAmount(samples[0].protect.inputEstimate ?? samples[0].protect.solEstimate)} ${samples[0].protect.fromSymbol || 'SOL'} (at most ${sampleAmount(samples[0].protect.inputLimit ?? samples[0].protect.solLimit)}) for ${Number(samples[0].protect.outAmount).toFixed(2)} USDC, a coin that tracks the US dollar. After the move, the worst 21 days would still leave ${after}, above your ARS 450,000 bill.`,
  );

  // EUR targets EURC
  const eurAnswer = {
    inputs: { currency: 'EUR', bill: 1200, window: 14 },
    protect: {
      target: 'EURC',
      localAmount: 500,
      solEstimate: 6.25,
      outAmount: '500.000000',
      after: { verdict: 'covered', worstStretch: 1240, shortBy: 0, spare: 40 },
      limitReason: null,
    },
  };
  assert.equal(formatProtectButtonLabel(eurAnswer.protect, 'EUR'), 'Review swap: EUR 500 into EURC');
  assert.equal(
    formatProtectExplanation(eurAnswer),
    'Swaps about 6.25 SOL (at most 6.25) for 500.00 EURC, a coin that tracks the euro. After the move, the worst 14 days would still leave EUR 1,240, above your EUR 1,200 bill.',
  );

  // Still short after moving all available SOL
  const partialAnswer = {
    inputs: { currency: 'ARS', bill: 3000000, window: 21 },
    protect: {
      target: 'USDC',
      localAmount: 2398881,
      solEstimate: 19.2036,
      outAmount: '1379.420000',
      after: { verdict: 'short', worstStretch: 2261732, shortBy: 738268, spare: 0 },
      limitReason: 'All your SOL, keeping 0.02 for fees, gets you to ARS 2,261,732. The rest of the gap sits in other tokens; you can sell some of them yourself.',
    },
  };
  assert.equal(formatProtectButtonLabel(partialAnswer.protect, 'ARS'), 'Review swap: ARS 2,398,881 into USDC');
  assert.equal(
    formatProtectAfterLine(partialAnswer),
    '',
  );
  assert.equal(
    formatProtectExplanation(partialAnswer),
    'Swaps about 19.2036 SOL (at most 19.2036) for 1,379.42 USDC, a coin that tracks the US dollar.',
  );
  assert.doesNotMatch(formatQuoteSummary({ solIn: 19.2036, solMax: 19.21, outAmount: '1379.42', priceImpactPct: 0 }, 'USDC', partialAnswer), /still short|2,261,732/);
  // Without a limit reason the remaining shortfall must still be shown.
  partialAnswer.protect.limitReason = null;
  assert.equal(formatProtectAfterLine(partialAnswer), 'After the move, the worst 21 days would leave ARS 2,261,732, still short of the bill.');
});

test('locale currency uses supported regions and falls back without guessing a language', () => {
  const expected = {
    'es-AR': 'ARS', 'en-PH': 'PHP', 'tr-TR': 'TRY', 'id-ID': 'IDR',
    'pt-BR': 'BRL', 'es-MX': 'MXN', 'th-TH': 'THB', 'en-NG': 'NGN', 'hi-IN': 'INR',
    'en-PH-u-ca-gregory': 'PHP', 'tr-Latn-TR': 'TRY',
    'en-GB': 'GBP', 'fr-CA': 'CAD', 'de-CH': 'CHF', 'ko-KR': 'KRW', 'uk-UA': 'UAH',
    'vi-VN': 'VND', 'ar-KW': 'KWD', 'en-AU': 'AUD', 'ja-JP': 'JPY', 'ka-GE': 'GEL',
    'pl-PL': 'PLN', 'cs-CZ': 'CZK', 'hu-HU': 'HUF', 'zh-Hant-TW': 'TWD', 'en-US': 'USD',
  };
  for (const [locale, currency] of Object.entries(expected)) {
    assert.equal(currencyForLocale(locale), currency, locale);
  }
  for (const region of ['AT', 'BE', 'BG', 'HR', 'CY', 'EE', 'FI', 'FR', 'DE', 'GR', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PT', 'SK', 'SI', 'ES']) {
    assert.equal(currencyForLocale(`en-${region}`), 'EUR', region);
  }
  for (const locale of ['en-ZZ', 'es', 'fr', '', undefined, 'not_a_locale']) {
    assert.equal(currencyForLocale(locale), 'USD', String(locale));
  }
});

test('new currency regions all select their matching bill currency', () => {
  const expected = { AE: 'AED', AU: 'AUD', BD: 'BDT', BH: 'BHD', BM: 'BMD', CA: 'CAD', CH: 'CHF', CL: 'CLP',
    CN: 'CNY', CZ: 'CZK', DK: 'DKK', GB: 'GBP', GE: 'GEL', HK: 'HKD', HU: 'HUF', IL: 'ILS', JP: 'JPY',
    KR: 'KRW', KW: 'KWD', LK: 'LKR', MM: 'MMK', MY: 'MYR', NO: 'NOK', NZ: 'NZD', PK: 'PKR', PL: 'PLN',
    RU: 'RUB', SA: 'SAR', SE: 'SEK', SG: 'SGD', TW: 'TWD', UA: 'UAH', VN: 'VND', ZA: 'ZAR' };
  for (const [region, currency] of Object.entries(expected)) assert.equal(currencyForLocale(`en-${region}`), currency, region);
});

test('money formatting respects KWD and BHD minor units and JPY, KRW, VND whole units', () => {
  assert.equal(formatMoney(1.234, 'KWD'), 'KWD 1.234');
  assert.equal(formatMoney(1234.567, 'KWD'), 'KWD 1,234.567');
  assert.equal(formatMoney(0.001, 'KWD'), 'KWD 0.001');
  assert.equal(formatMoney(0.377065, 'BHD'), 'BHD 0.377');
  assert.equal(formatMoney(450.5, 'JPY'), 'JPY 451');
  assert.equal(formatMoney(450.5, 'KRW'), 'KRW 451');
  assert.equal(formatMoney(26_000_000, 'VND'), 'VND 26,000,000');
  assert.equal(formatMoney(100.75, 'VND'), 'VND 101');
});

test('bill parsing keeps three-decimal currencies and realistic VND, IDR and KRW amounts within MAX_BILL', () => {
  const now = () => Date.parse('2026-12-02T15:00:00Z');
  for (const [c, b, expected] of [['KWD', '1,234.567', 1234.567], ['BHD', '0.001', 0.001],
    ['VND', '26,000,000', 26_000_000], ['IDR', '26,000,000', 26_000_000], ['KRW', '3,000,000', 3_000_000],
    ['VND', '1,000,000,000,000', 1e12]]) {
    const result = validateCheckParams({ c, b, d: '2026-12-23', w: ACCOUNT }, { now });
    assert.equal(result.ok, true, c); assert.equal(result.input.bill, expected);
  }
  for (const [c, b] of [['KWD', '1.2345'], ['VND', '1000000000001'], ['VND', '2.6e7']]) {
    assert.equal(validateCheckParams({ c, b, d: '2026-12-23', w: ACCOUNT }, { now }).field, 'bill');
  }
});

test('stretch count sentences handle singular counts, covered checks and older saved answers', () => {
  assert.equal(formatStretchCount('short', 1, 344, 21), "Short in 1 of the past year's 344 stretches of 21 days.");
  assert.equal(formatStretchCount('short', 78, 335, 30), "Short in 78 of the past year's 335 stretches of 30 days.");
  assert.equal(formatStretchCount('covered', 0, 344, 21), 'Covered in all 344 stretches of 21 days in the past year.');
  assert.equal(formatStretchCount('short', undefined, 344, 21), '');
  assert.equal(formatStretchCount('short', 0, 0, 21), '');
});

test('local as-of formatting follows date rollovers and daylight saving time', () => {
  assert.equal(formatLocalAsOf('2026-12-02T16:44:00Z', 'Asia/Manila'), '00:44 local time · 3 Dec');
  assert.equal(formatLocalAsOf('2026-01-01T01:00:00Z', 'America/New_York'), '20:00 local time · 31 Dec');
  assert.equal(formatLocalAsOf('2026-07-01T01:00:00Z', 'America/New_York'), '21:00 local time · 30 Jun');
  assert.equal(formatLocalAsOf('2026-12-02T00:00:00Z', 'UTC'), '00:00 local time · 2 Dec');
  assert.equal(formatLocalAsOf('2026-12-02', 'America/New_York'), '2 Dec');
  assert.equal(formatLocalAsOf('invalid', 'Asia/Manila'), '');
});

test('digital currency explanations name the bill currency and explain EURC', () => {
  assert.equal(formatStablecoinExplanation('USDC', 'PHP'), 'USDC is a digital US dollar: its changes here are the dollar against the Philippine peso.');
  assert.equal(formatStablecoinExplanation('USDC', 'EUR'), 'USDC is a digital US dollar: its changes here are the dollar against the euro.');
  assert.equal(formatStablecoinExplanation('EURC', 'TRY'), 'EURC is a digital euro: its changes here are the euro against the Turkish lira.');
  assert.equal(formatStablecoinExplanation('EURC', 'EUR'), 'EURC is a digital euro: its changes here are measured in euros.');
  assert.equal(formatStablecoinExplanation('SOL', 'PHP'), '');
});

test('copy link returns success or a manual URL for denied and missing clipboards', async () => {
  const path = `/check?c=PHP&b=15000&d=2026-12-30&w=${ACCOUNT}`;
  const origin = 'https://covered.example';
  let written;
  const copied = await copyCheckLink(path, { origin, clipboard: { writeText: async value => { written = value; } } });
  assert.deepEqual(copied, { status: 'copied', url: `${origin}${path}` });
  assert.equal(written, copied.url);
  for (const clipboard of [undefined, {}, { writeText: async () => { throw new Error('Denied'); } }]) {
    assert.deepEqual(await copyCheckLink(path, { origin, clipboard }), { status: 'manual', url: `${origin}${path}` });
  }
  assert.equal((await copyCheckLink(path, { origin, clipboard: { writeText: async () => {} } })).status, 'copied');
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

test('check input validator enforces today..+365 days and maps error codes to fields', () => {
  const fixedNow = () => Date.parse('2026-12-02T15:00:00Z');
  assert.deepEqual(dueDateBounds(fixedNow()), {
    today: '2026-12-02',
    min: '2026-12-02',
    max: '2027-12-02',
  });

  const ok = validateCheckParams(
    { c: 'ars', b: '450000', d: '2026-12-23', w: ACCOUNT },
    { now: fixedNow },
  );
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.input, { currency: 'ARS', bill: 450000, dueDate: '2026-12-23', wallet: ACCOUNT });
  assert.equal(buildCheckPath(ok.input), `/check?c=ARS&b=450000&d=2026-12-23&w=${ACCOUNT}`);

  // Boundary failures: yesterday and +366 days
  assert.equal(validateCheckParams({ c: 'ARS', b: '450000', d: '2026-12-01', w: ACCOUNT }, { now: fixedNow }).field, 'dueDate');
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
    'Swaps about 0.575 SOL (at most 0.578) for 41.25 USDC, a coin that tracks the US dollar. Price moves 0.01% because of your swap. Network fee: a few cents, plus about 0.002 SOL the first time this wallet holds USDC.',
  );
  assert.equal(
    // A SOL-sourced copy of the first sample: this quote has the SOL fields.
    formatQuoteSummary({ solIn: 0.6893, solMax: 0.6927, outAmount: '49.520000', priceImpactPct: 0.01 }, 'USDC', { ...samples[0], protect: { ...samples[0].protect, fromSymbol: 'SOL', fromMint: 'So11111111111111111111111111111111111111112' } }),
    `Swaps about 0.6893 SOL (at most 0.6927) for 49.52 USDC, a coin that tracks the US dollar. Price moves 0.01% because of your swap. Network fee: a few cents, plus about 0.002 SOL the first time this wallet holds USDC. After the move, the worst 21 days would still leave ${formatMoney(samples[0].protect.after.worstStretch, 'ARS')}, above your ARS 450,000 bill.`,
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

test('holding amount formatting trims decimals and duplicate symbols receive short mints', () => {
  assert.equal(formatHoldingAmount(16.8446), '16.84');
  assert.equal(formatHoldingQuantity(16.8446, 'SOL'), '16.84 SOL');
  assert.equal(formatHoldingQuantity(1250000, 'BONK'), '1,250,000 BONK');
  assert.equal(formatHoldingQuantity(3.5, 'SOL'), '3.5 SOL');
  assert.equal(formatHoldingQuantity(250, 'JUP'), '250 JUP');
  assert.equal(formatHoldingQuantity(60, 'USDC'), '60 USDC');
  assert.equal(formatHoldingQuantity(0.575, 'SOL'), '0.575 SOL');
  assert.equal(formatHoldingQuantity(0.02, 'SOL'), '0.02 SOL');
  assert.equal(formatHoldingQuantity(0.00042, 'WBTC'), '0.00042 WBTC');
  assert.equal(formatHoldingQuantity(0.0000004, 'DUST'), '<0.000001 DUST');
  assert.equal(formatHoldingQuantity(0, 'SOL'), '0 SOL');

  const rows = [
    { mint: 'So11111111111111111111111111111111111111112', symbol: 'SOL' },
    { mint: '7xK2aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa9pQw', symbol: 'ABR' },
    { mint: 'AbCdbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbwXyZ', symbol: 'abr' },
    { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC' },
  ];
  const dups = duplicateHoldingSymbols(rows);
  assert.deepEqual([...dups], ['ABR']);
  assert.equal(formatHoldingDuplicateMint(rows[0], dups), '');
  assert.equal(formatHoldingDuplicateMint(rows[1], dups), '7xK2\u20269pQw');
  assert.equal(formatHoldingDuplicateMint(rows[2], dups), 'AbCd\u2026wXyZ');
  assert.equal(formatHoldingDuplicateMint(rows[3], dups), '');
});

test('swap custody and risk lines name the target token and bill currency', () => {
  assert.equal(formatSwapCustodyLine('USDC'), 'The USDC stays in your wallet. Covered charges no fee.');
  assert.equal(formatSwapCustodyLine('EURC'), 'The EURC stays in your wallet. Covered charges no fee.');

  const expectedRisk = {
    ARS: ['USDC', "Turning USDC into Argentine pesos costs extra, and USDC's issuer can freeze tokens. History, not a forecast."],
    BRL: ['USDC', "Turning USDC into Brazilian reais costs extra, and USDC's issuer can freeze tokens. History, not a forecast."],
    EUR: ['EURC', "Turning EURC into euros costs extra, and EURC's issuer can freeze tokens. History, not a forecast."],
    IDR: ['USDC', "Turning USDC into Indonesian rupiah costs extra, and USDC's issuer can freeze tokens. History, not a forecast."],
    INR: ['USDC', "Turning USDC into Indian rupees costs extra, and USDC's issuer can freeze tokens. History, not a forecast."],
    MXN: ['USDC', "Turning USDC into Mexican pesos costs extra, and USDC's issuer can freeze tokens. History, not a forecast."],
    NGN: ['USDC', "Turning USDC into Nigerian naira costs extra, and USDC's issuer can freeze tokens. History, not a forecast."],
    PHP: ['USDC', "Turning USDC into Philippine pesos costs extra, and USDC's issuer can freeze tokens. History, not a forecast."],
    THB: ['USDC', "Turning USDC into Thai baht costs extra, and USDC's issuer can freeze tokens. History, not a forecast."],
    TRY: ['USDC', "Turning USDC into Turkish lira costs extra, and USDC's issuer can freeze tokens. History, not a forecast."],
  };
  for (const [code, [target, line]] of Object.entries(expectedRisk)) {
    assert.equal(formatSwapRiskLine(target, code), line, code);
  }
});

test('post-swap worst stretch and limitReason share one rounding path', () => {
  const arsPartial = {
    inputs: { currency: 'ARS', bill: 3000000, window: 21 },
    protect: {
      after: { verdict: 'short', worstStretch: 1984431.65, shortBy: 1015568.35, spare: 0 },
      limitReason: 'All your SOL, keeping 0.02 for fees, gets you to ARS 1,984,431. The rest of the gap sits in other tokens; you can sell some of them yourself.',
    },
  };
  assert.equal(formatPostSwapWorstStretch(arsPartial), 'ARS 1,984,432');
  assert.equal(
    formatProtectLimitReason(arsPartial),
    'All your SOL, keeping 0.02 for fees, gets you to ARS 1,984,432. The rest of the gap sits in other tokens; you can sell some of them yourself.',
  );
  arsPartial.protect.limitReason = null;
  assert.equal(
    formatProtectAfterLine(arsPartial),
    'After the move, the worst 21 days would leave ARS 1,984,432, still short of the bill.',
  );

  const eurPartial = {
    inputs: { currency: 'EUR', bill: 800, window: 14 },
    protect: {
      after: { verdict: 'short', worstStretch: 452.65, shortBy: 347.35, spare: 0 },
      limitReason: 'All your SOL, keeping 0.02 for fees, gets you to EUR 452. The rest of the gap sits in other tokens; you can sell some of them yourself.',
    },
  };
  assert.equal(
    formatProtectLimitReason(eurPartial),
    'All your SOL, keeping 0.02 for fees, gets you to EUR 452.65. The rest of the gap sits in other tokens; you can sell some of them yourself.',
  );

  const noSol = {
    inputs: { currency: 'ARS', bill: 450000, window: 21 },
    protect: {
      after: { verdict: 'short', worstStretch: 0, shortBy: 450000, spare: 0 },
      limitReason: 'There is no SOL available to swap after keeping 0.02 for fees. You can sell some of your other tokens yourself.',
    },
  };
  assert.equal(formatProtectLimitReason(noSol), noSol.protect.limitReason);
});

test('bill input formats thousands separators while keeping plain submission, validation and retry routing', () => {
  assert.equal(formatBillInput(''), '');
  assert.equal(formatBillInput('300'), '300');
  assert.equal(formatBillInput('3000'), '3,000');
  assert.equal(formatBillInput('3000000'), '3,000,000');
  assert.equal(formatBillInput('3,000,000'), '3,000,000');
  assert.equal(formatBillInput('1250.'), '1,250.');
  assert.equal(formatBillInput('1250.50'), '1,250.50');
  assert.equal(formatBillInput('1000.123'), '1,000.123');
  assert.equal(formatBillInput('abc'), 'abc');
  assert.equal(formatBillInput('-500'), '-500');
  assert.equal(stripBillFormatting('3,000,000'), '3000000');
  assert.equal(stripBillFormatting(' 1,250.50 '), '1250.50');

  const fixedNow = () => Date.parse('2026-12-02T15:00:00Z');
  assert.equal(validateCheckParams({ c: 'ARS', b: '3,000,000', d: '2026-12-23', w: ACCOUNT }, { now: fixedNow }).ok, true);
  assert.equal(validateCheckParams({ c: 'ARS', b: '1,000.123', d: '2026-12-23', w: ACCOUNT }, { now: fixedNow }).field, 'bill');
  assert.equal(validateCheckParams({ c: 'ARS', b: '-500', d: '2026-12-23', w: ACCOUNT }, { now: fixedNow }).field, 'bill');
  assert.equal(validateCheckParams({ c: 'ARS', b: 'abc', d: '2026-12-23', w: ACCOUNT }, { now: fixedNow }).field, 'bill');

  const path = buildCheckSubmission({ currency: 'ars', bill: '3,000,000', dueDate: '2026-12-23', wallet: ACCOUNT });
  assert.equal(path, `/check?c=ARS&b=3000000&d=2026-12-23&w=${ACCOUNT}`);
  assert.deepEqual(resolveCheckNavigation(path, path), { action: 'refresh', path });
  assert.deepEqual(resolveCheckNavigation(path, `${path}&edit=1`), { action: 'push', path });
  assert.deepEqual(resolveCheckNavigation(path, '/check'), { action: 'push', path });
});

test('bill amounts read a decimal comma, European and US grouping, and reject ambiguous text with the bill error', () => {
  for (const [raw, plain, shown] of [
    ['12,50', '12.50', '12.50'], ['12,5', '12.5', '12.5'], ['0,5', '0.5', '0.5'],
    ['1.250,50', '1250.50', '1,250.50'], ['1.250.000', '1250000', '1,250,000'],
    ['1,250.50', '1250.50', '1,250.50'], ['1,250', '1250', '1,250'], ['12,000', '12000', '12,000'],
    [' 1,250,000 ', '1250000', '1,250,000'], ['1,250,50', '1250.50', '1,250.50'], ['12.50', '12.50', '12.50'],
  ]) {
    assert.equal(normalizeBillAmount(raw), plain, raw);
    assert.equal(formatBillInput(raw), shown, raw);
  }
  for (const raw of ['12,50,10', '1,2,3', '1.2.3', '12.50,10', '1,25.50', '1,2500', '1234,567', '12,', ',5', '1 250', 'abc', '-5', '']) {
    assert.equal(normalizeBillAmount(raw), null, raw);
  }

  const fixedNow = () => Date.parse('2026-12-02T15:00:00Z');
  const check = b => validateCheckParams({ c: 'EUR', b, d: '2026-12-23', w: ACCOUNT }, { now: fixedNow });
  assert.equal(check('12,50').input.bill, 12.5);
  assert.equal(check('1.250,50').input.bill, 1250.5);
  assert.equal(check('1,250.50').input.bill, 1250.5);
  assert.equal(check('12,000').input.bill, 12000);
  for (const bad of ['12,50,10', '1,2,3', '1.2.3']) {
    const result = check(bad);
    assert.equal(result.ok, false, bad);
    assert.deepEqual(result.errors, { bill: 'Enter a positive bill amount.' }, bad);
  }
  assert.deepEqual(check('').errors, { bill: 'Enter your bill amount.' });

  // The URL keeps one canonical dot-decimal form, and an invalid amount reaches the validator as typed.
  const submit = bill => buildCheckSubmission({ currency: 'eur', bill, dueDate: '2026-12-23', wallet: ACCOUNT });
  assert.equal(submit('12,50'), `/check?c=EUR&b=12.50&d=2026-12-23&w=${ACCOUNT}`);
  assert.equal(submit('1.250,50'), `/check?c=EUR&b=1250.50&d=2026-12-23&w=${ACCOUNT}`);
  assert.equal(submit('1,250.50'), `/check?c=EUR&b=1250.50&d=2026-12-23&w=${ACCOUNT}`);
  assert.equal(submit('12,000'), `/check?c=EUR&b=12000&d=2026-12-23&w=${ACCOUNT}`);
  assert.equal(submit('12,50,10'), `/check?c=EUR&b=12%2C50%2C10&d=2026-12-23&w=${ACCOUNT}`);
  assert.equal(buildCheckPath({ currency: 'EUR', bill: '12,50', dueDate: '2026-12-23' }), '/check?c=EUR&b=12.50&d=2026-12-23');
  assert.equal(stripBillFormatting('12,50'), '12.50');

  // Typing: the field's own commas regroup after an edit; a typed comma stays until the amount is complete.
  const type = keys => [...keys].reduce((value, key) => editBillInput(value + key, value), '');
  assert.equal(type('1250,50'), '1,250,50');
  assert.equal(formatBillInput(type('1250,50')), '1,250.50');
  assert.equal(type('1,250,000'), '1,250,000');
  assert.equal(type('12,50'), '12,50');
  assert.equal(type('1.250,50'), '1.250,50');
  assert.equal(editBillInput('1,20', '1,250'), '120');
  assert.equal(editBillInput('1,2350', '1,250'), '12,350');
  assert.equal(editBillInput('12,5', '12,50'), '12,5');
  assert.equal(formatBillInput('12,50.'), '12,50.');
});

test('a three-decimal bill never changes 1,000 times: KWD 0,125 is 0.125, BHD 2,500 is asked about, while USD 12,000 stays 12000', () => {
  // The selected currency's decimals decide one comma; a comma after a lone zero is never a thousands group.
  for (const [raw, currency, plain] of [
    ['0,125', 'KWD', '0.125'], ['2,500.000', 'BHD', '2500.000'], ['2.500,000', 'BHD', '2500.000'], ['12,5', 'KWD', '12.5'], ['1234,567', 'KWD', '1234.567'],
    ['1.250,500', 'KWD', '1250.500'], ['1,250.500', 'BHD', '1250.500'], ['1,250,500', 'KWD', '1250500'], ['2.500', 'BHD', '2.500'],
    ['0,125', undefined, '0.125'], ['0,125', 'USD', '0.125'],
    ['12,000', 'USD', '12000'], ['2,500', 'USD', '2500'], ['12,50', 'EUR', '12.50'], ['1.250,50', 'EUR', '1250.50'],
    ['1,250.50', 'EUR', '1250.50'], ['12,000', 'JPY', '12000'],
  ]) assert.equal(normalizeBillAmount(raw, currency), plain, `${currency} ${raw}`);
  // One comma after 1 to 999 in a dinar amount could group thousands or mark decimals: no reading is picked.
  for (const [raw, currency] of [['12,50,10', 'EUR'], ['12,50,10', 'KWD'], ['0,125,000', 'USD'], ['0.125.000', 'EUR'],
    ['2,500', 'BHD'], ['2,500', 'KWD'], ['999,999', 'KWD'], [' 1,000 ', 'BHD']]) {
    assert.equal(normalizeBillAmount(raw, currency), null, `${currency} ${raw}`);
  }

  // The submitted URL carries one canonical dot-decimal amount, never 125 or 2500.
  const submit = (currency, bill) => new URL(buildCheckSubmission({ currency, bill, dueDate: '2026-12-23', wallet: ACCOUNT }), 'https://x.test').searchParams.get('b');
  assert.equal(submit('KWD', '0,125'), '0.125');
  // An ambiguous dinar amount is sent as typed, never as 2.500 or 2500: the server asks which one was meant.
  assert.equal(submit('BHD', '2,500'), '2,500');
  assert.equal(submit('BHD', '2.500'), '2.500');
  assert.equal(submit('BHD', '2,500.000'), '2500.000');
  assert.equal(submit('USD', '12,000'), '12000');
  assert.equal(submit('EUR', '12,50'), '12.50');
  assert.equal(buildCheckPath({ currency: 'KWD', bill: '0,125', dueDate: '2026-12-23' }), '/check?c=KWD&b=0.125&d=2026-12-23');

  // The server reads a raw comma the same way, in the bill's own currency.
  const fixedNow = () => Date.parse('2026-12-02T15:00:00Z');
  const check = (c, b) => validateCheckParams({ c, b, d: '2026-12-23', w: ACCOUNT }, { now: fixedNow });
  assert.equal(check('KWD', '0,125').input.bill, 0.125);
  assert.deepEqual(check('BHD', '2,500').errors, { bill: 'Did you mean 2500 or 2.500? Use a period for decimals or remove the comma.' });
  assert.equal(check('BHD', '2.500').input.bill, 2.5);
  assert.equal(check('BHD', '2,500.000').input.bill, 2500);
  assert.equal(check('KWD', '0.125').input.bill, 0.125);
  assert.equal(check('GBP', '12,000').input.bill, 12000);
  assert.equal(check('EUR', '12,50').input.bill, 12.5);
  // A two-decimal currency: 0,125 is an error, never GBP 125.
  assert.deepEqual(check('GBP', '0,125').errors, { bill: 'Enter a positive bill amount.' });

  // The field adds no comma of its own to a dinar amount, so typed digits keep their value and a typed comma reads as
  // decimals when the amount is complete.
  const type = (keys, currency) => [...keys].reduce((value, key) => editBillInput(value + key, value, currency), '');
  assert.equal(type('2500', 'KWD'), '2500');
  assert.equal(type('2500', 'USD'), '2,500');
  assert.equal(type('0,125', 'KWD'), '0,125');
  assert.equal(formatBillInput(type('0,125', 'KWD'), 'KWD'), '0.125');
  assert.equal(formatBillInput('2,500', 'BHD'), '2,500');
  assert.equal(formatBillInput('1250000', 'KWD'), '1250000');
  assert.equal(formatBillInput('1250000', 'USD'), '1,250,000');
  assert.equal(stripBillFormatting('0,125', 'KWD'), '0.125');
});

test('an ambiguous dinar amount gives both readings, and nothing else is ambiguous', () => {
  assert.deepEqual(ambiguousBillAmount('2,500', 'BHD'), { thousands: '2500', decimal: '2.500' });
  assert.deepEqual(ambiguousBillAmount(' 12,000 ', 'KWD'), { thousands: '12000', decimal: '12.000' });
  assert.equal(ambiguousBillMessage('2,500', 'BHD'), 'Did you mean 2500 or 2.500? Use a period for decimals or remove the comma.');
  // A lone zero, fewer or more than three decimals, a second comma, a period or a two-decimal currency decide it.
  for (const [raw, currency] of [['0,125', 'KWD'], ['00,125', 'BHD'], ['2,50', 'BHD'], ['2,5000', 'BHD'], ['1234,567', 'KWD'],
    ['1,250,500', 'KWD'], ['2.500', 'BHD'], ['2,500.000', 'BHD'], ['2.500,000', 'BHD'], ['2,500', 'USD'], ['2,500', 'EUR'],
    ['2,500', 'JPY'], ['2,500', undefined], ['', 'BHD'], [null, 'KWD']]) {
    assert.equal(ambiguousBillAmount(raw, currency), null, `${currency} ${raw}`);
    assert.equal(ambiguousBillMessage(raw, currency), '', `${currency} ${raw}`);
  }
});

test('an example check-in link names its preset first, so /check opens that example', () => {
  assert.equal(buildCheckPath({ currency: 'TRY', bill: 12000, dueDate: '2026-12-20', preset: 'try' }), '/check?s=try&c=TRY&b=12000&d=2026-12-20');
  assert.equal(buildCheckPath({ currency: 'PHP', bill: 12000, dueDate: '2027-01-05', preset: 'PHP' }), '/check?s=php&c=PHP&b=12000&d=2027-01-05');
  assert.equal(buildCheckPath({ currency: 'ARS', bill: 450000, dueDate: '2026-12-27' }), '/check?c=ARS&b=450000&d=2026-12-27');
});

test('readLastCheckedWallet returns the most recent valid wallet from last-check storage', () => {
  const entries = new Map();
  const mockStorage = {
    get length() { return entries.size; },
    key: i => [...entries.keys()][i] ?? null,
    getItem: k => entries.get(k) ?? null,
    setItem: (k, v) => { entries.set(k, String(v)); },
  };
  const walletA = 'So11111111111111111111111111111111111111112';
  const walletB = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

  assert.equal(readLastCheckedWallet(mockStorage), '');

  entries.set('other:key', JSON.stringify({ latest: { asOf: '2026-12-20T00:00:00Z' } }));
  entries.set('covered:last:/check?c=ARS&b=450000&d=2026-12-23&w=not-a-pubkey', JSON.stringify({ latest: { asOf: '2026-12-20T00:00:00Z' } }));
  entries.set(`covered:last:/check?c=ARS&b=450000&d=2026-12-23&w=${walletA}`, 'not-json');
  assert.equal(readLastCheckedWallet(mockStorage), '');

  const older = structuredClone(example);
  older.asOf = '2026-12-05T10:00:00Z';
  recordAndReadPrevious(`/check?c=ARS&b=450000&d=2026-12-23&w=${walletA}`, older, mockStorage);
  assert.equal(readLastCheckedWallet(mockStorage), walletA);

  const newer = structuredClone(example);
  newer.asOf = '2026-12-12T10:00:00Z';
  recordAndReadPrevious(`/check?c=PHP&b=15000&d=2026-12-30&w=${walletB}`, newer, mockStorage);
  assert.equal(readLastCheckedWallet(mockStorage), walletB);

  // Storage throwing in private mode degrades cleanly
  const broken = { get length() { throw new Error('Denied'); } };
  assert.equal(readLastCheckedWallet(broken), '');
});

test('every zero-count reason is flagged except reasons starting with small', () => {
  for (const reason of ['new: under 30 days of prices, counted as zero', 'no price on CoinGecko: counted as zero', 'no market to sell into: counted as zero', '', null]) {
    for (const couldSellLocal of [0, 0.6, 150_000]) {
      assert.equal(isNotableUncounted({ counted: false, couldSellLocal, reason }), true, String(reason));
    }
  }
  for (const reason of ['small: not checked', 'Small holding', ' small token']) {
    assert.equal(isNotableUncounted({ counted: false, couldSellLocal: 150_000, reason }), false);
  }
  assert.equal(isNotableUncounted({ counted: true, couldSellLocal: 2_000_000 }), false);
});

test('refreshed approval requires the same output and no increase in maximum SOL', () => {
  const previous = { solMax: 0.51, outAmount: '41.250000' };
  assert.equal(canApproveRefreshedQuote(previous, { solMax: 0.51, outAmount: '41.25' }), true);
  assert.equal(canApproveRefreshedQuote(previous, { solMax: 0.5, outAmount: '41.250000' }), true);
  assert.equal(canApproveRefreshedQuote(previous, { solMax: 0.510000001, outAmount: '41.250000' }), false);
  for (const outAmount of ['40', '42', undefined, null, 'bad']) {
    assert.equal(canApproveRefreshedQuote(previous, { solMax: 0.5, outAmount }), false);
  }
  for (const solMax of [0, -1, NaN, Infinity, undefined, null, '0.5']) {
    assert.equal(canApproveRefreshedQuote(previous, { solMax, outAmount: '41.25' }), false);
  }
  assert.equal(canApproveRefreshedQuote(null, previous), false);
  assert.equal(canApproveRefreshedQuote(previous, null), false);
});

test('due date hint spells out the year and calendar days without rounding at midnight', () => {
  const now = Date.parse('2026-12-02T23:59:59Z');
  assert.equal(formatDueDateHint('2026-12-23', now), '23 Dec 2026 · 21 days away');
  assert.equal(formatDueDateHint('2026-12-03', now), '3 Dec 2026 · 1 day away');
  assert.equal(formatDueDateHint('2026-12-02', now), '2 Dec 2026 · today');
  assert.equal(formatDueDateHint('2026-12-01', now), '1 Dec 2026 · 1 day ago');
  assert.equal(formatDueDateHint('2026-11-30', now), '30 Nov 2026 · 2 days ago');
  assert.equal(formatDueDateHint('2027-01-01', now), '1 Jan 2027 · 30 days away');
  assert.equal(formatDueDateHint('2028-03-01', Date.parse('2028-02-28T12:00:00Z')), '1 Mar 2028 · 2 days away');
  for (const date of ['', 'bad', '2026-02-30']) assert.equal(formatDueDateHint(date, now), '');
});

test('sample prices show an absolute date and time with a zone', () => {
  assert.equal(formatSampleAsOf('2026-12-02T16:21:00Z'), '2 Dec 2026 · 16:21 UTC');
  assert.equal(formatSampleAsOf('bad'), '');
});

test('rate copy uses overall rate for matching and lower local prices', () => {
  const rate = { currency: 'PHP', source: 'local', usdToLocal: 63.91, reference: 63.99, gapPct: -0.1, exchanges: [{ name: 'Coins.ph' }] };
  assert.equal(formatRateLine(rate), "PHP 63.91 per dollar on Coins.ph, 0.1% below CoinGecko's overall rate (PHP 63.99).");
  assert.equal(formatRateLine({ ...rate, usdToLocal: 63.99, gapPct: 0 }), "PHP 63.99 per dollar on Coins.ph, matching CoinGecko's overall rate (PHP 63.99).");
});

test('last-check path restores the latest check and ignores malformed or external paths', () => {
  const entries = new Map();
  const storage = {
    get length() { return entries.size; },
    key: i => [...entries.keys()][i],
    getItem: key => entries.get(key),
    setItem: (key, value) => entries.set(key, value),
  };
  assert.equal(readLastCheckPath(storage), '');
  const path = `/check?c=PHP&b=15000&d=2026-12-30&w=${ACCOUNT}`;
  const older = `/check?c=ARS&b=450000&d=2026-12-23&w=${ACCOUNT}`;
  recordAndReadPrevious(older, { ...example, asOf: '2026-12-01T10:00:00Z' }, storage);
  recordAndReadPrevious(path, { ...example, asOf: '2026-12-02T10:00:00Z' }, storage);
  for (const badPath of [`https://other.example/check?w=${ACCOUNT}`, `/method?w=${ACCOUNT}`, '/check?c=ARS&w=bad']) {
    entries.set(`covered:last:${badPath}`, JSON.stringify({ latest: { asOf: '2099-12-02T10:00:00Z' } }));
  }
  entries.set(`covered:last:/check?w=${ACCOUNT}`, 'bad json');
  assert.equal(readLastCheckPath(storage), path);
  assert.equal(readLastCheckedWallet(storage), ACCOUNT);
  assert.equal(readLastCheckPath({ get length() { throw new Error('Denied'); } }), '');
});

test('the line under a verdict: the lowest past window, then how many windows fell short in plain words', () => {
  assert.equal(formatLowestWindow(429_932, 'ARS', 1, 344), 'Lowest past year: ARS 429,932 · short in 1 of 344 windows');
  assert.equal(formatLowestWindow(459_004, 'ARS', 0, 344), 'Lowest past year: ARS 459,004 · covered in all 344 windows');
  assert.equal(formatLowestWindow(7.7239, 'EUR', null, 344), 'Lowest past year: EUR 7.72');
  assert.equal(formatWindowCount(66, 344), 'short in 66 of 344 windows');
  assert.equal(formatWindowCount(3, 0), null);
});

test('formatLowestWithDrops names separate drops only when overlapping windows outnumber them', async () => {
  const { formatLowestWithDrops, formatLowestWindow } = await import('../lib/ui/format.mjs');
  const map = '0'.repeat(10) + '1'.repeat(5) + '0'.repeat(30) + '11' + '0'.repeat(30) + '1';
  assert.equal(formatLowestWithDrops(9154.52, 'TRY', 8, 78, map, 14), 'Lowest past year: TRY 9,155 · 3 separate drops (8 of 78 overlapping windows)');
  // One window, one drop: the plain line.
  assert.equal(formatLowestWithDrops(429931.6, 'ARS', 1, 344, '0001000', 21), formatLowestWindow(429931.6, 'ARS', 1, 344));
  assert.equal(formatLowestWithDrops(12.22, 'EUR', 0, 344, '0000', 21), formatLowestWindow(12.22, 'EUR', 0, 344));
  assert.equal(formatLowestWithDrops(12.22, 'EUR', undefined, 344, undefined, 21), formatLowestWindow(12.22, 'EUR', undefined, 344));
});
