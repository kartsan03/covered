'use client';

import { useEffect, useState } from 'react';
import { formatLastCheckLine, recordAndReadPrevious } from '../../lib/client/last-check.mjs';

export default function LastCheckBanner({ checkPath, answer }) {
  const [line, setLine] = useState('');

  useEffect(() => {
    if (!checkPath || !answer) return;
    const prev = recordAndReadPrevious(checkPath, answer);
    setLine(prev ? formatLastCheckLine(prev) : '');
  }, [checkPath, answer?.asOf, answer?.verdict, answer?.shortBy, answer?.spare]);

  if (!line) return null;
  return (
    <div className="bar">
      <p className="meta">{line}</p>
    </div>
  );
}
