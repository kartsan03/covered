import { redirect } from 'next/navigation';
import { getCohort, getSamples, getStretchWave } from '../lib/server/check.mjs';
import { getSwapProof } from '../lib/server/swap-proof.mjs';
import Footer from './_components/Footer.jsx';
import HomeHero from './_components/HomeHero.jsx';
import StudioBar from './_components/StudioBar.jsx';
import HomeClose from './_components/HomeClose.jsx';
import HomeStory from './_components/HomeStory.jsx';

export const dynamic = 'force-dynamic';

// The home page: the question and the one field over the stone stage (the seeded wallets' replay and the mainnet
// swap), the telemetry strip, the real-wallet finding beside the swap proof, who it is for, the FAQ and the close.
// `?s=try` opens the stage on that example. The full worked example lives at /example.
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
  const waves = Object.fromEntries(samples.map(s => [s.inputs.sampleId, getStretchWave(s.inputs.sampleId)]).filter(([, w]) => w));
  const cohort = getCohort();
  const proof = getSwapProof();
  return (
    <>
      <StudioBar current="home" />
      <main className="studio-main">
        <HomeHero samples={samples} initialId={selected.inputs.sampleId} waves={waves} cohort={cohort} proof={proof} />
        <HomeStory cohort={cohort} proof={proof} />
        <HomeClose />
      </main>
      <Footer />
    </>
  );
}
