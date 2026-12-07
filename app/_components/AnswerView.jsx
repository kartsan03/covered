// Server Component used by both the landing page (/) and the check page (/check).
import AnswerDisplay from './AnswerDisplay.jsx';
import { getSwapProof } from '../../lib/server/swap-proof.mjs';

export default function AnswerView({ answer, mode = 'sample', samples = [], checkedWallet = null, study = null, embedded = false }) {
  return (
    <AnswerDisplay
      answer={answer}
      mode={mode}
      samples={samples}
      checkedWallet={checkedWallet}
      study={study}
      embedded={embedded}
      swapProof={getSwapProof()}
    />
  );
}
