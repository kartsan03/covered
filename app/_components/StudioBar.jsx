'use client';
// The floating bar on every page: a one-line note on top, then Covered's mark, four links, the method and the check.
// On a phone the links fold into a menu behind one button.
import { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import CoveredMark from './CoveredMark.jsx';


const LINKS = [['/#how', 'How it works'], ['/#who', 'Who it’s for'], ['/#example', 'Example'], ['/#faq', 'FAQ']];

export default function StudioBar({ current = null }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <header className={`studio-bar${open ? ' is-open' : ''}`}>
      <div className="bar-shell">
        <Link className="bar-note" href="/#example" onClick={close}>
          A Protect swap has run for real on Solana mainnet: see the proof <span aria-hidden="true">›</span>
        </Link>
        <div className="bar-row">
          <Link className="brand-mark" href="/" aria-label="Covered, home" onClick={close}>
            <CoveredMark />
            <span>Covered</span>
          </Link>
          <nav className="bar-links" aria-label="Pages">
            {LINKS.map(([href, label]) => <Link key={href} className="bar-link" href={href}>{label}</Link>)}
          </nav>
          <div className="bar-actions">
            <Link className="bar-ghost" href="/method" aria-current={current === 'method' ? 'page' : undefined}>Method</Link>
            <Link className="nav-cta" href="/check" aria-current={current === 'check' ? 'page' : undefined}>Check my wallet</Link>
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
                {LINKS.map(([href, label]) => <Link key={href} className="bar-menu-link" href={href} onClick={close}>{label}</Link>)}
                <Link className="bar-menu-link" href="/method" onClick={close}>Method</Link>
                <Link className="nav-cta bar-menu-cta" href="/check" onClick={close}>Check my wallet</Link>
              </div>
            </motion.nav>
          ) : null}
        </AnimatePresence>
      </div>
    </header>
  );
}
