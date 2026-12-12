'use client';
// The top bar on every page: Covered's mark, four links, then a quiet "Try example" and the dark "Check my wallet".
// On a phone the links fold into a menu behind one button.
import { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import CoveredMark from './CoveredMark.jsx';
import WalletConnectButton from './WalletConnectButton.jsx';

const LINKS = [['/#how', 'How it works'], ['/#swap-proof', 'Swap proof'], ['/method', 'Method'], ['/#faq', 'FAQ']];

export default function StudioBar({ current = null }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const here = href => (current === 'method' && href === '/method' ? 'page' : undefined);
  return (
    <header className={`studio-bar${open ? ' is-open' : ''}`}>
      <div className="bar-shell">
        <div className="bar-row">
          <Link prefetch={false} className="brand-mark" href="/" aria-label="Covered, home" onClick={close}>
            <CoveredMark />
            <span>Covered</span>
          </Link>
          <nav className="bar-links" aria-label="Pages">
            {LINKS.map(([href, label]) => <Link prefetch={false} key={href} className="bar-link" href={href} aria-current={here(href)}>{label}</Link>)}
          </nav>
          <div className="bar-actions">
            <Link prefetch={false} className="bar-ghost" href="/example" aria-current={current === 'example' ? 'page' : undefined}>Try example</Link>
            <WalletConnectButton variant="bar" />
            <Link prefetch={false} className="nav-cta" href="/check" aria-current={current === 'check' ? 'page' : undefined}>Check my wallet</Link>
          </div>
          <button type="button" className="bar-burger" aria-expanded={open} aria-controls="bar-menu"
            aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(v => !v)}>
            <span /><span />
          </button>
        </div>
        <AnimatePresence initial={false}>
          {open ? (
            <motion.nav id="bar-menu" key="menu" className="bar-menu" aria-label="Menu"
              initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}>
              <div className="bar-menu-in">
                {LINKS.map(([href, label]) => <Link prefetch={false} key={href} className="bar-menu-link" href={href} onClick={close}>{label}</Link>)}
                <Link prefetch={false} className="bar-menu-link" href="/example" onClick={close}>Try example</Link>
                <WalletConnectButton variant="menu" onAction={close} />
                <Link prefetch={false} className="nav-cta bar-menu-cta" href="/check" onClick={close}>Check my wallet</Link>
              </div>
            </motion.nav>
          ) : null}
        </AnimatePresence>
      </div>
    </header>
  );
}
