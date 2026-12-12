import { redirect } from 'next/navigation';
import { getHeadline, getSamples, getStretchWave } from '../../lib/server/check.mjs';
import AnswerView from '../_components/AnswerView.jsx';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Worked example · Covered' };

// A seeded example in full, the same answer screen a real wallet gets: the verdict, the one swap replayed on the same
// year, the swap that ran for real and what real wallets show. `?s=try` picks the example.
export default async function ExamplePage({ searchParams }) {
  const sp = (await searchParams) || {};
  const samples = getSamples();
  if (!samples.length) redirect('/check');
  const wanted = typeof sp.s === 'string' ? sp.s.trim().toLowerCase() : '';
  const selected = samples.find(
    sample =>
      String(sample?.inputs?.sampleId || '').toLowerCase() === wanted ||
      String(sample?.inputs?.currency || '').toLowerCase() === wanted,
  ) || samples[0];
  return <AnswerView answer={selected} mode="sample" samples={samples} study={getHeadline()} wave={getStretchWave(selected.inputs.sampleId)} />;
}
