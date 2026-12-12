// Wallet-Standard discovery, read-only connection, and mobile wallet browse links.
import { getWallets } from '@wallet-standard/app';

export const SOLANA_MAINNET = 'solana:mainnet';
export const CONNECT_FEATURE = 'standard:connect';
export const DISCONNECT_FEATURE = 'standard:disconnect';
export const EVENTS_FEATURE = 'standard:events';
export const SIGN_AND_SEND_FEATURE = 'solana:signAndSendTransaction';

const CONNECTED_STORAGE_KEY = 'covered:connected-wallet:v1';
const CONNECTED_EVENT = 'covered:wallet-change';

let activeSession = null;
let stopFollowing = null;

function emitConnected(info) {
  if (typeof window === 'undefined') return;
  try {
    if (info?.address) window.sessionStorage?.setItem(CONNECTED_STORAGE_KEY, JSON.stringify(info));
    else window.sessionStorage?.removeItem(CONNECTED_STORAGE_KEY);
  } catch { /* Storage is optional. */ }
  try {
    window.dispatchEvent(new CustomEvent(CONNECTED_EVENT, { detail: info || null }));
  } catch { /* CustomEvent is optional in headless tests. */ }
}

/** Read the currently connected wallet summary ({ name, address }) for this browser tab, if any. */
export function readConnectedWallet() {
  if (activeSession?.account?.address) {
    return { name: activeSession.wallet?.name || 'Solana wallet', address: activeSession.account.address };
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage?.getItem(CONNECTED_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.address === 'string' && parsed.address
      ? { name: typeof parsed.name === 'string' ? parsed.name : 'Solana wallet', address: parsed.address }
      : null;
  } catch {
    return null;
  }
}

// The session follows its wallet: when the extension switches or drops accounts (standard:events "change"), the header,
// hero and checker hear the new account, or a disconnect when none is left.
function setSession(session) {
  if (stopFollowing) {
    try { stopFollowing(); } catch { /* A wallet's own unsubscribe may throw; the session is replaced either way. */ }
  }
  stopFollowing = null;
  activeSession = session;
  const events = session?.wallet?.features?.[EVENTS_FEATURE];
  if (typeof events?.on !== 'function') return;
  try {
    const off = events.on('change', ({ accounts } = {}) => {
      if (accounts && activeSession?.wallet === session.wallet) followAccounts(session.wallet, accounts);
    });
    stopFollowing = typeof off === 'function' ? off : null;
  } catch { /* A wallet without working events keeps the session as connected. */ }
}

// Keep the current account while the wallet still exposes it; otherwise move to the one it exposes now, or end the session.
function followAccounts(wallet, accounts) {
  const current = activeSession?.account?.address;
  const account = pickSolanaAccount(accounts, current);
  if (!account?.address) {
    setSession(null);
    emitConnected(null);
    return;
  }
  activeSession = { wallet, account };
  if (account.address !== current) emitConnected({ name: wallet?.name || 'Solana wallet', address: account.address });
}

/** Subscribe to connect, account-switch and disconnect changes across header, hero and /check. */
export function subscribeConnectedWallet(onChange) {
  if (typeof window === 'undefined') return () => {};
  const handler = event => onChange(event?.detail ?? readConnectedWallet());
  window.addEventListener(CONNECTED_EVENT, handler);
  return () => window.removeEventListener(CONNECTED_EVENT, handler);
}

/** Clear the active wallet session (best-effort standard:disconnect if the extension supports it). */
export async function disconnectWallet() {
  const wallet = activeSession?.wallet;
  setSession(null);
  emitConnected(null);
  try {
    const disconnect = wallet?.features?.[DISCONNECT_FEATURE]?.disconnect;
    if (typeof disconnect === 'function') await disconnect();
  } catch { /* Ignore extension disconnect errors after clearing local state. */ }
}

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
  setSession({ wallet, account });
  emitConnected({ name: wallet?.name || 'Solana wallet', address: account.address });
  return { wallet, account, address: account.address };
}

/**
 * Find an already-authorized wallet+account matching `expectedAddress`, if any. The cached session counts only while its
 * wallet still exposes that account: a wallet that switched to another one (or dropped it) moves the session first.
 */
export function findSessionForAddress(expectedAddress) {
  const exposed = activeSession?.wallet?.accounts;
  if (activeSession && Array.isArray(exposed) && !exposed.some(a => a?.address === activeSession.account?.address)) {
    followAccounts(activeSession.wallet, exposed);
  }
  if (!expectedAddress) return activeSession;
  if (activeSession?.account?.address === expectedAddress) return activeSession;
  if (typeof window === 'undefined') return null;
  for (const wallet of listCompatibleWallets()) {
    const account = pickSolanaAccount(wallet.accounts, expectedAddress);
    if (account?.address === expectedAddress) {
      setSession({ wallet, account });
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
