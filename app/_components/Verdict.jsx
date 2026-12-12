// One verdict in words, the same on the home page, the swap proof and the checker: "ARS 20,068 short" or
// "Covered · ARS 9,004 spare". The amount carries the weight and the one word carries the colour (brick for short,
// emerald for covered); no pill and no dot.
export default function Verdict({ short, amount, className = 'verdict' }) {
  return (
    <p className={className} data-verdict={short ? 'short' : 'covered'} aria-live="polite">
      {short ? null : <span className="v-word">Covered<span className="v-sep"> · </span></span>}
      <span className="v-amt">{amount}</span>
      <span className="v-tail">{short ? ' short' : ' spare'}</span>
    </p>
  );
}
