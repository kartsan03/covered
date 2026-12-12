// Server Component used by both the landing page (/) and the check page (/check).
import AnswerDisplay from './AnswerDisplay.jsx';
import { buildCardPath } from '../../lib/ui/card-query.mjs';
import { getSwapProof } from '../../lib/server/swap-proof.mjs';

// `tail` (home page only) renders the sections between the example and the footer, given the example's share card.
export default function AnswerView({ answer, mode = 'sample', samples = [], checkedWallet = null, study = null, embedded = false, tail = null, wave = null }) {
  return (
    <AnswerDisplay
      key={answer.inputs.sampleId || answer.asOf}
      answer={answer}
      mode={mode}
      samples={samples}
      checkedWallet={checkedWallet}
      study={study}
      embedded={embedded}
      wave={wave}
      swapProof={getSwapProof()}
    >
      {tail ? tail(buildCardPath(answer)) : null}
    </AnswerDisplay>
  );
}
