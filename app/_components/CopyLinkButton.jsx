'use client';

import { useState } from 'react';
import { copyCheckLink } from '../../lib/client/copy-link.mjs';

export default function CopyLinkButton({ path, label = 'Copy check-in link' }) {
  const [result, setResult] = useState(null);

  async function onCopy() {
    setResult(await copyCheckLink(path, {
      origin: window.location.origin,
      clipboard: navigator.clipboard,
    }));
  }

  return (
    <div className="link-tool">
      <button type="button" className="btn-link" onClick={onCopy} aria-live="polite">
        {result?.status === 'copied' ? 'Link copied' : label}
      </button>
      {result?.status === 'manual' ? (
        <label className="copy-link-fallback base">
          <span role="status">Copy this link</span>
          <input
            className="field-input code"
            type="text"
            readOnly
            value={result.url}
            onFocus={event => event.target.select()}
          />
        </label>
      ) : null}
    </div>
  );
}
