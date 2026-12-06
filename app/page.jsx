import { redirect } from 'next/navigation';
import { getHeadline, getSampleGrid, getSamples } from '../lib/server/check.mjs';
import AnswerView from './_components/AnswerView.jsx';
import HomeHero from './_components/HomeHero.jsx';

export const dynamic = 'force-dynamic';

// The home page opens on a worked example (the first sample wallet), with the measured real-wallet finding under it.
export default async function HomePage({ searchParams }) {
  const sp = (await searchParams) || {};
  const samples = getSamples();
  if (!samples.length) redirect('/check');
  const wanted = typeof sp.s === 'string' ? sp.s.trim().toLowerCase() : '';
  const selected = samples.find(
    sample =>
      String(sample?.inputs?.sampleId || '').toLowerCase() === wanted ||
      String(sample?.inputs?.currency || '').toLowerCase() === wanted,
  ) || samples[0];

  const grid = getSampleGrid(selected.inputs.sampleId);
  if (!grid) return <AnswerView answer={selected} mode="sample" samples={samples} study={getHeadline()} />;
  return (
    <>
      <HomeHero answer={selected} grid={grid} samples={samples} />
      <div id="example" className="home-below">
        <AnswerView answer={selected} mode="sample" samples={samples} study={getHeadline()} embedded />
      </div>
    </>
  );
}
