export default function CoveragePill({ short }) {
  return <span className="coverage-pill" data-verdict={short ? 'short' : 'covered'}>{short ? 'Short' : 'Covered'}</span>;
}
