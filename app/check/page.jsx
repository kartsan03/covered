import { CheckError, getSamples, getStretchWave, runCheck } from '../../lib/server/check.mjs';
import { getSwapProofPreset } from '../../lib/server/swap-proof.mjs';
import { buildCheckSubmission, dueDateBounds, errorCodeToField, validateCheckParams } from '../../lib/ui/check-input.mjs';
import { addUtcDays, formatMoney } from '../../lib/ui/format.mjs';
import { isPublicKey, shortHash } from '../../lib/ui/base58.mjs';
import CheckResultShell from '../_components/CheckResultShell.jsx';
import Footer from '../_components/Footer.jsx';
import StudioBar from '../_components/StudioBar.jsx';
import CheckForm from './CheckForm.jsx';

export const dynamic = 'force-dynamic';

function firstParam(value) {
  if (Array.isArray(value)) return value[0] || '';
  return typeof value === 'string' ? value : '';
}

// A wallet handed over without a run or a chosen example ("Check this wallet", the home field) waits for its bill
// here, in the answer's place, so no example verdict sits beside an address it is not about.
function WalletReady({ wallet }) {
  const known = isPublicKey(wallet);
  return (
    <section className="check-workbench card" aria-label="Check result" data-state="awaiting-bill">
      <header className="cr-head">
        <p className="cr-context">{known ? shortHash(wallet, 4, 4) : 'Not a Solana address yet'}</p>
        <h2 className="verdict check-number">{known ? 'Wallet ready' : 'Check the address'}</h2>
        <p className="cr-sub">{known ? 'Choose your bill currency and amount, then run Check wallet.' : 'Paste a Solana address, choose your bill currency and amount, then run Check wallet.'}</p>
      </header>
      <div className="cr-action">
        <p className="cr-move"><b>No result yet</b><span>Nothing is checked until you run it.</span></p>
      </div>
    </section>
  );
}

export default async function CheckPage({ searchParams }) {
  const sp = (await searchParams) || {};
  const bounds = dueDateBounds();
  const raw = {
    currency: firstParam(sp.c),
    bill: firstParam(sp.b),
    dueDate: firstParam(sp.d),
    wallet: firstParam(sp.w) || firstParam(sp.wallet).trim(),
    fee: firstParam(sp.x),
  };
  const editing = firstParam(sp.edit) === '1';
  const submitted = !editing && Object.prototype.hasOwnProperty.call(sp, 'w');
  const requested = firstParam(sp.s).toLowerCase();
  const presets = getSamples().map(answer => ({ id: answer.inputs.sampleId, label: answer.inputs.currency, answer }));
  const euro = getSwapProofPreset();
  if (euro) presets.push(euro);
  const preset = presets.find(item => item.id === requested) || presets[0];
  const awaiting = !submitted && Boolean(raw.wallet) && !requested;
  // An example's weekly reminder counts its days from today, so it still saves after the example's saved due date. The
  // swap made on mainnet points to a second bill in another currency.
  const second = presets.find(item => item.id === 'try');
  const presetView = preset ? {
    id: preset.id, label: preset.label, signature: preset.signature,
    reminderDue: addUtcDays(bounds.min, preset.answer.inputs.window),
    next: preset.signature && second ? { id: second.id, label: `Second bill: ${formatMoney(second.answer.inputs.bill, second.answer.inputs.currency)} in ${second.answer.inputs.window} days` } : null,
  } : null;
  let fieldErrors = {};
  let formError = '';
  let answer = null;

  if (submitted) {
    const validated = validateCheckParams({ c: raw.currency || 'USD', b: raw.bill, d: raw.dueDate, w: raw.wallet, x: raw.fee });
    if (!validated.ok) {
      fieldErrors = validated.errors;
    } else {
      try {
        answer = await runCheck(validated.input, { includeStretchValues: true });
      } catch (err) {
        if (err instanceof CheckError || err?.name === 'CheckError') {
          const field = errorCodeToField(err.code);
          if (field === 'form') formError = err.message || 'Check your inputs and try again.';
          else fieldErrors = { [field]: err.message || 'Check this value and try again.' };
        } else {
          formError = 'Prices are unavailable. Try again in a minute.';
        }
      }
    }
  }

  const currentPath = submitted ? buildCheckSubmission({ ...raw, currency: raw.currency || 'USD', exchangeFeePct: raw.fee }) : '';
  const seedForm = !submitted && !editing && preset && (!raw.wallet || requested) && !raw.currency && !raw.bill && !raw.dueDate;
  const initial = seedForm ? {
    ...raw,
    currency: preset.answer.inputs.currency,
    bill: String(preset.answer.inputs.bill),
    dueDate: addUtcDays(bounds.min, preset.answer.inputs.window),
  } : raw;

  return (
    <>
      <StudioBar current="check" />
      <main className="shell studio-main check-page">
        <header className="check-strip">
          <h1 className="check-title">Check a wallet</h1>
        </header>
        <div className="check-split">
          <CheckForm initial={initial} minDate={bounds.min} maxDate={bounds.max} errors={fieldErrors} formError={formError}
            currentPath={currentPath} presets={presets.map(({ id, label }) => ({ id, label }))} activePreset={submitted || awaiting ? null : preset?.id} />
          {submitted && !answer ? (
            <section className="check-workbench card" aria-label="Check result" role="status">
              <header className="cr-head">
                <h2 className="verdict check-number">No result yet</h2>
                <p className="cr-sub">{formError || 'Correct the highlighted fields, then select Check wallet.'}</p>
              </header>
            </section>
          ) : awaiting ? <WalletReady wallet={raw.wallet} /> : answer || preset ? (
            <CheckResultShell key={answer ? `wallet:${currentPath}:${answer.asOf}` : preset.id}
              answer={answer || preset.answer} preset={answer ? null : presetView}
              wave={answer ? null : getStretchWave(preset.id)} checkedWallet={answer ? raw.wallet.trim() : null} />
          ) : <p className="check-unavailable">The examples are unavailable right now.</p>}
        </div>
      </main>
      <Footer />
    </>
  );
}
