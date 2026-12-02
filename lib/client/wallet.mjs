// Wallet-Standard discovery, read-only connection, and mobile wallet browse links.
import { getWallets } from '@wallet-standard/app';

export const SOLANA_MAINNET = 'solana:mainnet';
export const CONNECT_FEATURE = 'standard:connect';
export const SIGN_AND_SEND_FEATURE = 'solana:signAndSendTransaction';

let activeSession = null;

/** Check whether a wallet-standard wallet supports Solana mainnet connect + signAndSendTransaction. */
export function isCompatibleWallet(wallet) {
  if (!wallet || typeof wallet !== 'object') return false;
  const chains = wallet.chains || [];
  const features = wallet.features || {};
  return (
    chains.includes(SOLANA_MAINNET) &&
    typeof features[CONNECT_FEATURE]?.connect === 'function' &&
    typeof features[SIGN_AND_SEND_FEATURE]?.signAndSendTransaction === 'function'
  );
}

/** Return deduplicated compatible wallets from a wallet-standard registry. */
export function listCompatibleWallets(registry = getWallets()) {
  const seen = new Set();
  const out = [];
  for (const w of registry.get()) {
    if (!isCompatibleWallet(w)) continue;
    const key = w.name || String(out.length);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(w);
  }
  return out;
}

/** Subscribe to wallet-standard register/unregister events in the browser. */
export function subscribeWallets(onChange) {
  if (typeof window === 'undefined') return () => {};
  const registry = getWallets();
  const update = () => onChange(listCompatibleWallets(registry));
  update();
  const offReg = registry.on('register', update);
  const offUnreg = registry.on('unregister', update);
  return () => {
    offReg();
    offUnreg();
  };
}

function pickSolanaAccount(accounts, expectedAddress) {
  if (!Array.isArray(accounts) || accounts.length === 0) return null;
  if (expectedAddress) {
    const exact = accounts.find(a => a?.address === expectedAddress);
    if (exact) return exact;
  }
  return accounts.find(a => Array.isArray(a?.chains) && a.chains.includes(SOLANA_MAINNET)) || accounts[0];
}

/** Connect to a wallet-standard wallet (read-only; requests accounts only). */
export async function connectWallet(wallet, { expectedAddress } = {}) {
  const connect = wallet?.features?.[CONNECT_FEATURE]?.connect;
  if (typeof connect !== 'function') {
    throw new Error('This wallet does not support standard connect.');
  }
  const result = await connect();
  const accounts = result?.accounts?.length ? result.accounts : wallet.accounts;
  const account = pickSolanaAccount(accounts, expectedAddress);
  if (!account?.address) {
    throw new Error('No Solana account returned by this wallet.');
  }
  activeSession = { wallet, account };
  return { wallet, account, address: account.address };
}

/** Find an already-authorized wallet+account matching `expectedAddress`, if any. */
export function findSessionForAddress(expectedAddress) {
  if (!expectedAddress) return activeSession;
  if (activeSession?.account?.address === expectedAddress) return activeSession;
  if (typeof window === 'undefined') return null;
  for (const wallet of listCompatibleWallets()) {
    const account = pickSolanaAccount(wallet.accounts, expectedAddress);
    if (account?.address === expectedAddress) {
      activeSession = { wallet, account };
      return activeSession;
    }
  }
  return null;
}

/** Detect user rejection / cancellation errors thrown by wallet extensions. */
export function isUserRejection(err) {
  if (!err) return false;
  if (err.code === 4001 || err.code === 'ACTION_REJECTED') return true;
  const text = `${err.name || ''} ${err.message || ''}`;
  return /reject|cancel|declin|denied|abort|closed/i.test(text);
}

/** Universal "browse" links to reopen the current page inside Phantom or Solflare mobile apps. */
export function buildWalletBrowseLinks(pageUrl, origin) {
  const url = encodeURIComponent(pageUrl);
  const ref = encodeURIComponent(origin || new URL(pageUrl).origin);
  return {
    phantom: `https://phantom.com/ul/browse/${url}?ref=${ref}`,
    solflare: `https://solflare.com/ul/v1/browse/${url}?ref=${ref}`,
  };
}

/** Heuristic check for phone browsers where no wallet extension is injected. */
export function isMobileBrowser() {
  if (typeof window === 'undefined') return false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(max-width: 768px) and (pointer: coarse)').matches;
  }
  return false;
}
