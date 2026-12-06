import Link from 'next/link';
import { CheckError, runCheck } from '../../lib/server/check.mjs';
import { buildCheckSubmission, dueDateBounds, errorCodeToField, validateCheckParams } from '../../lib/ui/check-input.mjs';
import AnswerView from '../_components/AnswerView.jsx';
import CheckResultShell from '../_components/CheckResultShell.jsx';
import Footer, { PricesFrom } from '../_components/Footer.jsx';
import CheckForm from './CheckForm.jsx';
import { ModeToggle } from '../_components/ui/mode-toggle.jsx';
import WaveBackdrop from '../_components/WaveBackdrop.jsx';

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
    wallet: firstParam(sp.w),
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
    <WaveBackdrop />
    <main className="shell wave-app">
      <header className="hd meta">
        <Link href="/" className="hd-brand">Covered</Link>
        <div className="hd-right">
          <Link href="/?s=ars">Examples</Link>
          <Link href="/method">Method</Link>
        </div>
        <ModeToggle />
      </header>

      <section className="wave-intro">
        <h1 className="wave-title">Would your wallet still pay this bill if the worst stretch of the past year came back?</h1>
        <PricesFrom />
      </section>

      <CheckForm
        initial={raw}
        minDate={bounds.min}
        maxDate={bounds.max}
        errors={fieldErrors}
        formError={formError}
        currentPath={currentPath}
      />

      <Footer artCredit />
    </main>
    </>
  );
}
