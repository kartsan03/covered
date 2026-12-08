// Covered's mark: a sky tile with a white arc that covers a coral dot (the bill).
export default function CoveredMark({ className = 'brand-badge' }) {
  return (
    <svg className={className} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="9" fill="#0b84e3" />
      <path d="M22.4 9.8a8.6 8.6 0 1 0 0 12.4" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <circle cx="20.4" cy="16" r="3.3" fill="#ff6b4a" />
    </svg>
  );
}
