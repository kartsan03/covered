import Link from 'next/link';
import { CheckError, runCheck } from '../../lib/server/check.mjs';
import { buildCheckSubmission, dueDateBounds, errorCodeToField, validateCheckParams } from '../../lib/ui/check-input.mjs';
import AnswerView from '../_components/AnswerView.jsx';
import CheckResultShell from '../_components/CheckResultShell.jsx';
import Footer from '../_components/Footer.jsx';
import CheckForm from './CheckForm.jsx';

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
  };
  const editing = firstParam(sp.edit) === '1';
  const submitted = !editing && Object.prototype.hasOwnProperty.call(sp, 'w');

  let fieldErrors = {};
  let formError = '';

  if (submitted) {
    const validated = validateCheckParams(
      { c: raw.currency || 'ARS', b: raw.bill, d: raw.dueDate, w: raw.wallet },
      { requireWallet: true },
    );

    if (!validated.ok) {
      fieldErrors = validated.errors;
    } else {
      try {
        const answer = await runCheck(validated.input);
        const currentPath = submitted
    ? buildCheckSubmission({
      currency: raw.currency || 'ARS',
      bill: raw.bill,
      dueDate: raw.dueDate,
      wallet: raw.wallet,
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
    })
    : '';

  return (
    <main className="shell">
      <header className="hd meta">
        <Link href="/" className="hd-brand">Covered</Link>
        <div className="hd-right">
          <Link href="/">Samples</Link>
          <Link href="/method">Method</Link>
        </div>
      </header>

      <section className="hero-metric">
        <h1 className="sec">Would your wallet still pay this bill if the worst stretch of the past year came back?</h1>
        <p className="scope-line base">
          We only read balances. Nothing moves unless you approve a swap later.
        </p>
      </section>

      <CheckForm
        initial={raw}
        minDate={bounds.min}
        maxDate={bounds.max}
        errors={fieldErrors}
        formError={formError}
        currentPath={currentPath}
      />

      <Footer />
    </main>
  );
}
