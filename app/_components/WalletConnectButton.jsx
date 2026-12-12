'use client';
// Persistent Wallet Standard connect button for the top bar and hero.
// Reuses lib/client/wallet.mjs so connecting once prefills the hero, /check, and Protect signing seamlessly,
// while leaving read-only address paste 100% open when no browser wallet is installed.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Wallet } from 'lucide-react';
import {
  connectWallet,
  disconnectWallet,
  isUserRejection,
  readConnectedWallet,
  subscribeConnectedWallet,
  subscribeWallets,
} from '../../lib/client/wallet.mjs';
import { shortHash } from '../../lib/ui/base58.mjs';

export default function WalletConnectButton({ variant = 'bar', onAction = null }) {
  const [wallets, setWallets] = useState([]);
  const [connected, setConnected] = useState(null);
  const [open, setOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [notice, setNotice] = useState('');
  const wrapRef = useRef(null);

  useEffect(() => {
    setConnected(readConnectedWallet());
    const offWallets = subscribeWallets(setWallets);
    const offConn = subscribeConnectedWallet(next => {
      setConnected(next);
      if (next) setNotice('');
    });
    return () => {
      offWallets();
      offConn();
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    function onDocClick(event) {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setOpen(false);
    }
    function onKey(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function choose(wallet) {
    setConnecting(true);
    setNotice('');
    try {
      await connectWallet(wallet);
      setOpen(false);
      onAction?.();
    } catch (err) {
      setNotice(isUserRejection(err) ? 'Cancelled in wallet. Nothing was sent.' : 'Could not connect. Paste an address instead.');
      setOpen(true);
    } finally {
      setConnecting(false);
    }
  }

  function onClick() {
    setNotice('');
    if (connected) {
      setOpen(v => !v);
      return;
    }
    if (wallets.length === 1) {
      void choose(wallets[0]);
      return;
    }
    setOpen(v => !v);
  }

  async function onDisconnect() {
    await disconnectWallet();
    setOpen(false);
    onAction?.();
  }

  const label = connecting
    ? 'Connecting…'
    : connected
      ? shortHash(connected.address)
      : 'Connect wallet';

  const btnClass = variant === 'inline'
    ? `wallet-inline${connected ? ' is-connected' : ''}`
    : variant === 'menu'
      ? `wallet-btn wallet-btn-menu${connected ? ' is-connected' : ''}`
      : `wallet-btn${connected ? ' is-connected' : ''}`;

  return (
    <div className={`wallet-wrap wallet-wrap-${variant}`} ref={wrapRef}>
      <button type="button" className={btnClass} onClick={onClick} disabled={connecting}
        aria-expanded={open} aria-haspopup="dialog" title={connected ? `${connected.name}: ${connected.address}` : 'Connect a Solana wallet'}>
        <Wallet size={14} strokeWidth={2} aria-hidden="true" />
        <span>{label}</span>
      </button>

      {open ? (
        <div className="wallet-pop" role="dialog" aria-label="Wallet connection">
          {connected ? (
            <>
              <p className="wallet-pop-head">{connected.name}</p>
              <p className="wallet-pop-addr code">{shortHash(connected.address)}</p>
              <Link prefetch={false} className="wallet-pop-primary" href={`/check?wallet=${encodeURIComponent(connected.address)}`}
                onClick={() => { setOpen(false); onAction?.(); }}>
                Check this wallet <span aria-hidden="true">→</span>
              </Link>
              <button type="button" className="wallet-pop-action" onClick={onDisconnect}>Disconnect</button>
            </>
          ) : wallets.length > 0 ? (
            <>
              <p className="wallet-pop-head">Choose a Solana wallet</p>
              <div className="wallet-pop-list">
                {wallets.map(w => (
                  <button key={w.name} type="button" className="wallet-pop-item" onClick={() => choose(w)} disabled={connecting}>
                    {w.name}
                  </button>
                ))}
              </div>
              {notice ? <p className="wallet-pop-note" role="status">{notice}</p> : null}
            </>
          ) : (
            <>
              <p className="wallet-pop-head">No Solana wallet detected</p>
              <p className="wallet-pop-note">{notice || 'No browser wallet extension found. You can paste any Solana address read-only.'}</p>
              <Link prefetch={false} className="wallet-pop-primary" href="/check" onClick={() => { setOpen(false); onAction?.(); }}>
                Paste address on /check <span aria-hidden="true">→</span>
              </Link>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
