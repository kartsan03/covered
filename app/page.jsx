import { redirect } from 'next/navigation';
import { getHeadline, getSampleGrid, getSamples, getStretchWave } from '../lib/server/check.mjs';
import AnswerView from './_components/AnswerView.jsx';
import HomeHero from './_components/HomeHero.jsx';
import StudioBar from './_components/StudioBar.jsx';
import HomeClose from './_components/HomeClose.jsx';
import HomeStory from './_components/HomeStory.jsx';

export const dynamic = 'force-dynamic';

// The home page opens on a worked example (the first sample wallet) with its bill card and the measured real-wallet
// finding, then who it is for, the year replayed, the example in full, and the closing sections.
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
  const study = getHeadline();
  if (!grid) return <AnswerView answer={selected} mode="sample" samples={samples} study={study} />;
  const currency = selected.inputs.currency;
  const tail = cardPath => (
    <HomeClose card={{ src: cardPath, alt: `The share card for the ${currency} example, with no wallet address on it` }} />
  );
  return (
    <>
      <StudioBar current="home" />
      <HomeHero answer={selected} grid={grid} samples={samples} wave={getStretchWave(selected.inputs.sampleId)} study={study}>
        <HomeStory solDrop={study?.realPriceSet?.solOnlyRule?.solJanuaryWorstPct} />
      </HomeHero>
      <div id="example" className="home-below">
        <AnswerView answer={selected} mode="sample" samples={samples} study={study} embedded tail={tail} />
      </div>
    </>
  );
}
