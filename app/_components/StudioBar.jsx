// The top bar on every page: Covered's mark and four bracketed links. The mark is three plain shapes on an indigo
// square: a saffron arc that covers an orange dot (the bill).
import Link from 'next/link';

export function CoveredMark() {
  return (
    <svg className="brand-badge" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="28" height="28" rx="6" fill="#2338a8" stroke="#151412" strokeWidth="2" />
      <path d="M22.5 9.6a9 9 0 1 0 0 12.8" stroke="#eab624" strokeWidth="4.2" />
      <circle cx="20.6" cy="16" r="3.4" fill="#e04a1b" />
    </svg>
  );
}

const LINKS = [['home', '/', 'Home'], ['check', '/check', 'Check'], ['method', '/method', 'Method']];

export default function StudioBar({ current = null }) {
  return (
    <header className="studio-bar">
      <Link className="brand-mark" href="/" aria-label="Covered, home">
        <CoveredMark />
        <span>Covered</span>
      </Link>
      <nav className="nav-brackets mono" aria-label="Pages">
        {LINKS.map(([key, href, label]) => (
          <Link key={key} className={`nav-br${key === 'home' ? ' hide-mob' : ''}`} href={href}
            aria-current={current === key ? 'page' : undefined}>[ {label.toUpperCase()} ]</Link>
        ))}
        <a className="nav-cta" href="https://cryptobebra.xyz" target="_blank" rel="noopener noreferrer">
          [ <span className="nav-long">CRYPTOBEBRA.XYZ</span><span className="nav-short">STUDIO</span> ↗ ]
        </a>
      </nav>
    </header>
  );
}
