'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { readLastCheckPath } from '../../lib/client/last-check.mjs';

export default function BackToCheckLink() {
  const [path, setPath] = useState('');

  useEffect(() => {
    setPath(readLastCheckPath());
  }, []);

  return path ? <Link prefetch={false} href={path}>Back to my check</Link> : null;
}
