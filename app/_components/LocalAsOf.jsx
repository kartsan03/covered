'use client';

import { useEffect, useState } from 'react';
import { formatAsOf, formatLocalAsOf, formatSampleAsOf } from '../../lib/ui/format.mjs';

export default function LocalAsOf({ asOf, sample = false }) {
  const [localTime, setLocalTime] = useState('');

  useEffect(() => {
    if (!sample) setLocalTime(formatLocalAsOf(asOf));
  }, [asOf, sample]);

  return (
    <time dateTime={asOf} title={formatAsOf(asOf)}>
      {sample ? `Sample prices from ${formatSampleAsOf(asOf)}` : `As of ${localTime || formatAsOf(asOf)}`}
    </time>
  );
}
