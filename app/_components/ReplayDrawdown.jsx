import DrawdownChart from './DrawdownChart.jsx';
import { fillFlags, isDrawdownSeries } from '../../lib/ui/drawdown.mjs';

export default function ReplayDrawdown({ answer, wave, showAfter = false, protectedOnChain = false, quiet = false }) {
  const { funnel, protect, inputs } = answer;
  const series = wave?.values || funnel.stretchValues;
  const historical = isDrawdownSeries(series);
  return (
    <DrawdownChart values={historical ? series : funnel.worstWindow ? funnel.worstPath : null}
      after={historical ? (wave?.after || protect?.after?.stretchValues) : null}
      filled={historical ? fillFlags(wave?.fillMap || funnel.fillMap) : null}
      afterFilled={historical ? fillFlags(wave?.afterFillMap || protect?.after?.fillMap) : null}
      bill={inputs.bill} currency={inputs.currency} window={inputs.window} showAfter={showAfter} protectedOnChain={protectedOnChain} quiet={quiet}
      firstStart={historical ? funnel.firstStart || wave?.yearStart : funnel.worstWindow?.start}
      lastStart={historical ? funnel.lastStart : funnel.worstWindow?.end} daily={!historical} />
  );
}
