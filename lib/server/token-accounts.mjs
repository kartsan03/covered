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
