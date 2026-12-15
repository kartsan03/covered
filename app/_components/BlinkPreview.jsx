'use client';
// The Protect swap as a Blink client draws it, read from the live /api/actions/protect metadata: its card, title, first
// line, the currency and amount fields set to this bill, and its button. A picture of the Blink, not a second way to
// sign: signing happens in a Blink client such as dial.to, or in the wallet from Protect. The dial.to link sits beside it.
import { useEffect, useState } from 'react';
import { ACTION_PATH } from '../../lib/ui/blink.mjs';

export default function BlinkPreview({ currency, amount }) {
  const [meta, setMeta] = useState(null);
  useEffect(() => {
    if (typeof fetch !== 'function') return undefined;
    let live = true;
    fetch(ACTION_PATH).then(r => (r.ok ? r.json() : null)).then(m => { if (live) setMeta(m); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const action = meta?.links?.actions?.[0];
  if (!action) return null;
  const [select, number] = action.parameters || [];
  const option = select?.options?.find(o => o.value === currency) || select?.options?.find(o => o.selected);
  return (
    <figure className="blink-preview">
      <div className="blink-card">
        {meta.icon ? <img className="blink-icon" src={meta.icon} alt="" width={1200} height={630} loading="lazy" decoding="async" /> : null}
        <div className="blink-body">
          <p className="blink-title">{meta.title}</p>
          <p className="blink-desc">{String(meta.description || '').split('\n')[0]}</p>
          <div className="blink-fields" aria-hidden="true">
            {select ? <span className="blink-field"><small>{select.label}</small>{option?.label || currency}</span> : null}
            {number ? <span className="blink-field"><small>{number.label}</small>{amount}</span> : null}
          </div>
          <span className="blink-button" aria-hidden="true">{action.label}</span>
        </div>
      </div>
      <figcaption>Blink preview, read from <code>{ACTION_PATH}</code>. Your wallet signs in a Blink client.</figcaption>
    </figure>
  );
}
