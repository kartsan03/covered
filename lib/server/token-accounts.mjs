// Reads the checked wallet's token accounts from Solana (both token programs) to find tokens this wallet cannot move:
// accounts frozen by the token's freeze authority, and Token-2022 tokens marked non-transferable. Such tokens still
// show in "Wallet shows" but cannot be sold to pay a bill, so the check counts them as zero.
const DEFAULT_RPC_URL = 'https://api.mainnet-beta.solana.com';

export const TOKEN_PROGRAM_IDS = Object.freeze([
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
]);
export const FROZEN_REASON = 'frozen in this wallet: counted as zero';
export const NON_TRANSFERABLE_REASON = 'cannot be transferred: counted as zero';
export const LOCK_CHECK_NOTE = 'Solana did not answer in time, so frozen tokens could not be checked; none were left out.';
export const PAUSED_REASON = 'paused by its issuer: counted as zero';
export const RULES_CHECK_NOTE = 'Solana did not answer in time, so paused tokens and transfer fees could not be checked; none were left out.';
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

/**
 * Token-2022 mint rules that change what a holding can be sold for: paused by the issuer (cannot move), a fee on every
 * transfer (the higher of the current and next rate, ignoring its per-transfer cap: cautious), a permanent delegate
 * (the issuer can take tokens from any wallet) and an active transfer hook (the issuer's program runs on every transfer).
 */
export function mintRulesFromAccounts(mints, accounts) {
  const rules = new Map();
  mints.forEach((mint, i) => {
    const account = accounts?.[i];
    const extensions = account?.owner === TOKEN_2022 ? account?.data?.parsed?.info?.extensions : null;
    if (!Array.isArray(extensions)) return;
    const state = name => extensions.find(e => e?.extension === name)?.state;
    const fee = state('transferFeeConfig');
    const bps = Math.max(Number(fee?.newerTransferFee?.transferFeeBasisPoints) || 0, Number(fee?.olderTransferFee?.transferFeeBasisPoints) || 0);
    const rule = { paused: state('pausableConfig')?.paused === true, feeBps: Math.min(10_000, Math.max(0, bps)),
      delegate: Boolean(state('permanentDelegate')?.delegate), hook: Boolean(state('transferHook')?.programId) };
    if (rule.paused || rule.feeBps > 0 || rule.delegate || rule.hook) rules.set(mint, rule);
  });
  return rules;
}

/** Never throws: when Solana does not answer, the check goes on without these rules and says so. */
export async function loadMintRules(mints, {
  fetchImpl = globalThis.fetch,
  rpcUrl = process.env.SOLANA_RPC_URL?.trim() || DEFAULT_RPC_URL,
  timeoutMs = 4000,
} = {}) {
  const unique = [...new Set((mints || []).filter(m => typeof m === 'string' && m))];
  try {
    const chunks = [];
    for (let i = 0; i < unique.length; i += 100) chunks.push(unique.slice(i, i + 100));
    const pages = await Promise.all(chunks.map(async chunk => {
      const response = await fetchImpl(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getMultipleAccounts',
          params: [chunk, { encoding: 'jsonParsed', commitment: 'confirmed' }] }),
      });
      if (!response.ok) throw new Error('mint accounts unavailable');
      const value = (await response.json())?.result?.value;
      if (!Array.isArray(value) || value.length !== chunk.length) throw new Error('mint accounts unavailable');
      return mintRulesFromAccounts(chunk, value);
    }));
    return { checked: true, rules: new Map(pages.flatMap(page => [...page])) };
  } catch {
    return { checked: false, rules: new Map() };
  }
}

/** Map mint -> { amount, reason } for the wallet's frozen or non-transferable token accounts that hold tokens. */
export function lockedFromAccounts(accounts) {
  const locked = new Map();
  for (const account of accounts || []) {
    const info = account?.account?.data?.parsed?.info;
    if (!info || typeof info.mint !== 'string') continue;
    const amount = Number(info.tokenAmount?.uiAmountString ?? info.tokenAmount?.uiAmount);
    if (!(amount > 0) || !Number.isFinite(amount)) continue;
    const nonTransferable = Array.isArray(info.extensions) && info.extensions.some(e => e?.extension === 'nonTransferableAccount');
    const frozen = info.state === 'frozen';
    if (!frozen && !nonTransferable) continue;
    const previous = locked.get(info.mint);
    locked.set(info.mint, {
      amount: (previous?.amount || 0) + amount,
      reason: previous?.reason === NON_TRANSFERABLE_REASON || nonTransferable ? NON_TRANSFERABLE_REASON : FROZEN_REASON,
    });
  }
  return locked;
}

/** Never throws: when Solana does not answer, the check goes on without exclusions and says so. */
export async function loadLockedMints(wallet, {
  fetchImpl = globalThis.fetch,
  rpcUrl = process.env.SOLANA_RPC_URL?.trim() || DEFAULT_RPC_URL,
  timeoutMs = 4000,
} = {}) {
  try {
    const pages = await Promise.all(TOKEN_PROGRAM_IDS.map(async programId => {
      const response = await fetchImpl(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner',
          params: [wallet, { programId }, { encoding: 'jsonParsed', commitment: 'confirmed' }] }),
      });
      if (!response.ok) throw new Error('token accounts unavailable');
      const value = (await response.json())?.result?.value;
      if (!Array.isArray(value)) throw new Error('token accounts unavailable');
      return value;
    }));
    return { checked: true, locked: lockedFromAccounts(pages.flat()) };
  } catch {
    return { checked: false, locked: new Map() };
  }
}
