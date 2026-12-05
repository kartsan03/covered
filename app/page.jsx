import { getHeadline, getSamples } from '../lib/server/check.mjs';
import { dueDateBounds } from '../lib/ui/check-input.mjs';
import AnswerView from './_components/AnswerView.jsx';
import HomeLanding from './_components/HomeLanding.jsx';

export const dynamic = 'force-dynamic';

export default async function HomePage({ searchParams }) {
  const sp = (await searchParams) || {};
  const samples = getSamples();
  const wanted = typeof sp.s === 'string' ? sp.s.trim().toLowerCase() : '';

  if (wanted) {
    const selected = samples.find(
      sample =>
        String(sample?.inputs?.sampleId || '').toLowerCase() === wanted ||
        String(sample?.inputs?.currency || '').toLowerCase() === wanted,
    ) || samples[0];

    return <AnswerView answer={selected} mode="sample" samples={samples} />;
  }

  const headline = getHeadline();
  const bounds = dueDateBounds();

  return (
    <HomeLanding
      headline={headline}
      samples={samples}
      minDate={bounds.min}
      maxDate={bounds.max}
    />
  );
}
