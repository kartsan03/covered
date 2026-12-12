import Link from 'next/link';
import { CheckError, runCheck } from '../../lib/server/check.mjs';
import { buildCheckSubmission, dueDateBounds, errorCodeToField, validateCheckParams } from '../../lib/ui/check-input.mjs';
import AnswerView from '../_components/AnswerView.jsx';
import CheckResultShell from '../_components/CheckResultShell.jsx';
import Footer from '../_components/Footer.jsx';
import CheckForm from './CheckForm.jsx';
import StudioBar from '../_components/StudioBar.jsx';

export const dynamic = 'force-dynamic';

function firstParam(value) {
  if (Array.isArray(value)) return value[0] || '';
  return typeof value === 'string' ? value : '';
}

export default async function CheckPage({ searchParams }) {
  const sp = (await searchParams) || {};
  const bounds = dueDateBounds();

  const raw = {
    currency: firstParam(sp.c),
    bill: firstParam(sp.b),
    dueDate: firstParam(sp.d),
    // `wallet` comes from the home page's field: it fills the address and leaves the bill to the reader.
    wallet: firstParam(sp.w) || firstParam(sp.wallet).trim(),
    fee: firstParam(sp.x),
  };
  const editing = firstParam(sp.edit) === '1';
  const submitted = !editing && Object.prototype.hasOwnProperty.call(sp, 'w');

  let fieldErrors = {};
  let formError = '';

  if (submitted) {
    const validated = validateCheckParams(
      { c: raw.currency || 'ARS', b: raw.bill, d: raw.dueDate, w: raw.wallet, x: raw.fee },
      { requireWallet: true },
    );

    if (!validated.ok) {
      fieldErrors = validated.errors;
      // The fee is set on the answer page, not in this form: show its error above the form.
      if (validated.errors.fee) formError = validated.errors.fee;
    } else {
      try {
        const answer = await runCheck(validated.input);
        const currentPath = submitted
    ? buildCheckSubmission({
      currency: raw.currency || 'ARS',
      bill: raw.bill,
      dueDate: raw.dueDate,
      wallet: raw.wallet,
      exchangeFeePct: raw.fee,
    })
    : '';

  return (
          <CheckResultShell checkedWallet={validated.input.wallet}>
            <AnswerView
              answer={answer}
              mode="wallet"
              checkedWallet={validated.input.wallet}
            />
          </CheckResultShell>
        );
      } catch (err) {
        if (err instanceof CheckError || err?.name === 'CheckError') {
          const field = errorCodeToField(err.code);
          if (field === 'form') {
            formError = err.message || 'Check your inputs and try again.';
          } else {
            fieldErrors = { [field]: err.message || 'Check this value and try again.' };
          }
        } else {
          formError = 'Prices are not loading right now. Try again in a minute.';
        }
      }
    }
  }

  const currentPath = submitted
    ? buildCheckSubmission({
      currency: raw.currency || 'ARS',
      bill: raw.bill,
      dueDate: raw.dueDate,
      wallet: raw.wallet,
      exchangeFeePct: raw.fee,
    })
    : '';

  return (
    <>
    <StudioBar current="check" />
    <main className="shell studio-main check-page">
      <section className="check-strip">
        <p className="ticker check-pill"><span>Read-only Solana wallet check:</span><span className="ticker-v">nothing to sign</span></p>
        <h1 className="check-title">Would your wallet still pay this bill if the worst stretch of the past year came back?</h1>
        <p className="check-sub">Set the bill and the date, connect or paste a wallet, and see the past year&apos;s worst stretch replayed in seconds.</p>
      </section>

      <div className="check-split">
        <CheckForm
          initial={raw}
          minDate={bounds.min}
          maxDate={bounds.max}
          errors={fieldErrors}
          formError={formError}
          currentPath={currentPath}
        />
        {/* What the check does, in three short rows, and the seeded examples for anyone without a wallet to hand. */}
        <aside className="check-notes" aria-label="How the check works">
          <ol className="check-steps">
            <li><span className="rail-dot mono">01</span><span>Covered reads the wallet&apos;s balances on Solana now. It never asks to sign anything to check.</span></li>
            <li><span className="rail-dot mono">02</span><span>It replays each stretch of the past year as long as the time left before the due date.</span></li>
            <li><span className="rail-dot mono">03</span><span>If the worst one leaves less than the bill, it sizes one swap into a stablecoin to close the gap.</span></li>
          </ol>
          <p className="check-seeded mono"><span className="seed-pill">Seeded example</span>
            <Link prefetch={false} href="/example?s=ars">ARS</Link><Link prefetch={false} href="/example?s=try">TRY</Link><Link prefetch={false} href="/example?s=php">PHP</Link>
          </p>
        </aside>
      </div>
    </main>
    <Footer />
    </>
  );
}
