'use client';

import Link from 'next/link';
import { headlineLines } from '../../lib/ui/headline.mjs';
import { formatFullDate } from '../../lib/ui/format.mjs';
import CheckForm from '../check/CheckForm.jsx';
import Footer, { PricesFrom } from './Footer.jsx';
import { ModeToggle } from './ui/mode-toggle.jsx';

const EMPTY_INITIAL = Object.freeze({});

// "No wallet?" links to the example answers. Desktop: beside the check button. Phone: above the form, because the
// button sits below the first screen there; CSS shows one of the two.
function ExampleLinks({ samples, place }) {
  return (
    <nav className={`examples-line examples-${place} meta`} aria-label="Example wallets">
      <span>No wallet? Open an example:</span>{' '}
      {samples.map((s, idx) => (
        <span key={s.inputs.sampleId}>
          {idx > 0 ? ' \u00b7 ' : null}
          <Link href={`/?s=${encodeURIComponent(s.inputs.sampleId)}`}>{s.inputs.currency}</Link>
        </span>
      ))}
    </nav>
  );
}

export default function HomeLanding({ headline, samples = [], minDate, maxDate }) {
  const meta = headline?._meta || null;
  const lines = headline ? headlineLines(headline) : null;
  const hasSamples = samples.length > 0;

  return (
    <main className="shell">
      <header className="hd meta">
        <Link href="/" className="hd-brand">Covered</Link>
        <div className="hd-right">
          {meta ? (
            <span>
              Measured {formatFullDate(meta.date)} {'\u00b7'} {headline.realPriceSet?.wallets ?? meta.walletsKept} wallets trading on Solana's busiest pools
            </span>
          ) : (
            <Link href="/method">Method</Link>
          )}
        </div>
        <ModeToggle />
      </header>

      {lines ? (
        <section className="hero-metric" aria-label="Measured real-wallet finding">
          <h1 className="pri key-number">{lines.key}</h1>
          <p className="scope-line base">{lines.lead}</p>
          <p className="scope-line base">{lines.second}</p>
          <p className="cohort-sub meta">
            {lines.detail}{' '}
            <Link href="/method#real-wallets">How we measured</Link>
          </p>
          <PricesFrom />
        </section>
      ) : (
        <section className="hero-metric">
          <h1 className="sec">
            Would your wallet still pay this bill if the worst stretch of the past year came back?
          </h1>
          <PricesFrom />
        </section>
      )}

      {hasSamples ? <ExampleLinks samples={samples} place="top" /> : null}

      <CheckForm
        initial={EMPTY_INITIAL}
        minDate={minDate}
        maxDate={maxDate}
        besideSubmit={hasSamples ? <ExampleLinks samples={samples} place="beside" /> : null}
      />

      <Footer />
    </main>
  );
}
