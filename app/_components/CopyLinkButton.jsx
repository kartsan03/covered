'use client';

import { useState } from 'react';
import { copyCheckLink } from '../../lib/client/copy-link.mjs';
import { Button } from './ui/button.jsx';

export default function CopyLinkButton({ path, label = 'Copy check-in link' }) {
  const [result, setResult] = useState(null);

  async function onCopy() {
    setResult(await copyCheckLink(path, {
      origin: window.location.origin,
      clipboard: navigator.clipboard,
    }));
  }

  return (
    <div className={result?.status === 'manual' ? 'link-tool link-tool-manual' : 'link-tool'}>
      <Button type="button" variant="outline" className="btn-secondary" onClick={onCopy} aria-live="polite">
        {result?.status === 'copied' ? 'Link copied' : label}
      </Button>
      {result?.status === 'manual' ? (
        <div className="copy-link-fallback base">
          <span role="status">Copy this link</span>
          <div
            className="field-input code copy-link-url"
            role="textbox"
            aria-label="Copy this link"
            aria-readonly="true"
            aria-multiline="true"
            tabIndex={0}
            onFocus={event => {
              const selection = window.getSelection();
              const range = document.createRange();
              range.selectNodeContents(event.currentTarget);
              selection.removeAllRanges();
              selection.addRange(range);
            }}
          >
            {result.url}
          </div>
        </div>
      ) : null}
    </div>
  );
}
