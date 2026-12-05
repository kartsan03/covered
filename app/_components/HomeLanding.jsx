'use client';

import { useState } from 'react';
import Link from 'next/link';
import { cohortRowForCurrency, formatCohortPct, sensitivityPct } from '../../lib/ui/cohort.mjs';
import { formatFullDate } from '../../lib/ui/format.mjs';
import CheckForm from '../check/CheckForm.jsx';
import Footer, { PricesFrom } from './Footer.jsx';

const EMPTY_INITIAL = Object.freeze({});

export default function HomeLanding({ cohort, samples = [], minDate, maxDate }) {
  const [currency, setCurrency] = useState('ARS');

  const meta = cohort?._meta || null;
  const picked = cohort ? cohortRowForCurrency(cohort, currency) : null;
  const pct2 = picked ? sensitivityPct(picked.row, 2) : null;
  const pct125 = picked ? sensitivityPct(picked.row, 1.25) : null;
  const measuredDate = meta ? formatFullDate(meta.date) : '';

  return (
    <main className="shell">
      <header className="hd meta">
        <Link href="/" className="hd-brand">Covered</Link>
        <div className="hd-right">
          {meta ? (
            <span>
              Measured {measuredDate} {'\u00b7'} {meta.walletsKept} wallets trading on busy Solana pools
            </span>
          ) : (
            <Link href="/method">Method</Link>
          )}
        </div>
      </header>

      {picked && meta ? (
        <section className="hero-metric" aria-label="Measured real-wallet finding">
          <h1 className="pri key-number">{formatCohortPct(picked.row.pctShort)}</h1>
          <p className="scope-line base">
            of {meta.walletsKept} wallets trading on Solana's busiest pools would have missed a bill
            {picked.fallbackToUsd ? ' in US dollars' : ''} they held {meta.holdingsToBill} times over, if the past year&apos;s worst {meta.windowDays} days came back.
          </p>
          <p className="cohort-sub meta">
            Held 2 times over: {formatCohortPct(pct2)}. Held 1.25 times over: {formatCohortPct(pct125)}.{' '}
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
        onCurrencyChange={setCurrency}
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
