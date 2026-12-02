'use client';

import { useEffect, useState } from 'react';
import { formatAsOf, formatLocalAsOf } from '../../lib/ui/format.mjs';

export default function LocalAsOf({ asOf }) {
  const [localTime, setLocalTime] = useState('');

  useEffect(() => {
    setLocalTime(formatLocalAsOf(asOf));
  }, [asOf]);

  return (
    <time dateTime={asOf} title={formatAsOf(asOf)}>
      As of {localTime || formatAsOf(asOf)}
    </time>
  );
}
