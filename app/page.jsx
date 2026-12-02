import { getSamples } from '../lib/server/check.mjs';
import AnswerView from './_components/AnswerView.jsx';

export const dynamic = 'force-dynamic';

export default async function HomePage({ searchParams }) {
  const sp = (await searchParams) || {};
  const samples = getSamples();
  const wanted = typeof sp.s === 'string' ? sp.s.trim().toLowerCase() : '';
  const selected = samples.find(
    sample =>
      String(sample?.inputs?.sampleId || '').toLowerCase() === wanted ||
      String(sample?.inputs?.currency || '').toLowerCase() === wanted,
  ) || samples[0];

  return <AnswerView answer={selected} mode="sample" samples={samples} />;
}
