'use client';

import Link from 'next/link';
import { headlineLines } from '../../lib/ui/headline.mjs';
import { formatFullDate } from '../../lib/ui/format.mjs';
import CheckForm from '../check/CheckForm.jsx';
import Footer, { PricesFrom } from './Footer.jsx';

const EMPTY_INITIAL = Object.freeze({});

export default function HomeLanding({ headline, samples = [], minDate, maxDate }) {
  const meta = headline?._meta || null;
  const lines = headline ? headlineLines(headline) : null;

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

      <CheckForm
        initial={EMPTY_INITIAL}
        minDate={minDate}
        maxDate={maxDate}
      />

      {samples.length > 0 ? (
        <nav className="examples-line meta" aria-label="Example wallets">
          <span>Or open an example wallet:</span>{' '}
          {samples.map((s, idx) => (
            <span key={s.inputs.sampleId}>
              {idx > 0 ? ' \u00b7 ' : null}
              <Link href={`/?s=${encodeURIComponent(s.inputs.sampleId)}`}>{s.inputs.currency}</Link>
            </span>
          ))}
        </nav>
      ) : null}

      <Footer />
    </main>
  );
}
