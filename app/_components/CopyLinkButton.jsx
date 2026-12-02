'use client';

import { useState } from 'react';

export default function CopyLinkButton({ path, label = 'Copy check-in link' }) {
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    const url = typeof window !== 'undefined' ? `${window.location.origin}${path}` : path;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: select-free fallback using prompt is noisy; keep silent fallback.
      setCopied(false);
    }
  }

  return (
    <button type="button" className="btn-link" onClick={onCopy}>
      {copied ? 'Link copied' : label}
    </button>
  );
}
