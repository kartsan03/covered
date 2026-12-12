'use client';
// The home page's middle: the two-tone section header, the two stone cards (the real-wallet finding as a field of
// dots, and the Protect swap that already ran on mainnet), then who Covered is for. Plain links (no router import) so
// it renders the same on the server; every number arrives as a prop from the data files.
import { motion } from 'motion/react';
import { Coins, GraduationCap, HeartHandshake, Laptop, PiggyBank, Store } from 'lucide-react';
import { CURRENCIES } from '../../lib/currencies.mjs';
import CohortField from './CohortField.jsx';
import { DataMarks } from './Footer.jsx';
import SwapProofCard from './SwapProofCard.jsx';

const EASE = [0.22, 1, 0.36, 1];
const inView = (delay = 0) => ({
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '0px 0px -10% 0px' },
  transition: { duration: 0.7, delay, ease: EASE },
});

function CornerArrow() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M5 11l6-6M6 5h5v5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const monthYear = iso => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

function CohortCard({ cohort }) {
  const meta = cohort?._meta;
  if (!meta?.walletsKept) return null;
  return (
    <motion.article className="bento-card bento-cohort" aria-labelledby="cohort-title" {...inView(0.05)}>
      <header className="bento-head">
        <h3 className="bento-title" id="cohort-title">Real wallets, replayed. <span>What the worst {meta.windowDays} days would have done.</span></h3>
        <a className="bento-go" href="/method#real-wallets" aria-label="How the real-wallet study was measured"><CornerArrow /></a>
      </header>
      <CohortField cohort={cohort} />
      <p className="bento-prov">
        {meta.walletsKept.toLocaleString('en-US')} real wallets from {Number.isInteger(meta.poolsUsed) ? `${meta.poolsUsed} ` : ''}busy Solana pools · measured {monthYear(meta.date)}
      </p>
      <DataMarks />
    </motion.article>
  );
}

// Six kinds of people with a bill in cash and money in crypto. Titles stay on one line from phone to desktop.
const WHO = [
  [Laptop, 'Freelancers paid in crypto', 'Paid in SOL or USDC, billed in pesos, lira or euros: check this month’s pay against the worst weeks.'],
  [HeartHandshake, 'Sending money home', 'Keep next month’s school fee or power bill funded, even if SOL has a bad few weeks first.'],
  [PiggyBank, 'Savers in fast currencies', 'When the peso or the lira moves, Covered counts it: even USDC can lose ground to a stronger currency.'],
  [GraduationCap, 'Students abroad', 'Tuition due in 30 days? Replay every 30-day stretch of the past year before the transfer.'],
  [Store, 'Shops paid on-chain', 'Sales arrive as tokens, supplier invoices in local money: see the gap before the invoice is due.'],
  [Coins, 'Traders with a bill to pay', 'Small tokens next to a card bill? See what Jupiter would really pay for them, not the screen price.'],
];

function WhoFor() {
  return (
    <section className="who" id="who" aria-labelledby="who-title">
      <div className="wrap">
        <motion.h2 className="tt-title" id="who-title" {...inView()}>Built for anyone holding crypto <span>with cash bills ahead.</span></motion.h2>
        <div className="who-grid">
          {WHO.map(([Icon, title, text], i) => (
            <motion.article key={title} className="who-cell" {...inView(0.04 + (i % 3) * 0.06)}>
              <span className="who-ico" aria-hidden="true"><Icon strokeWidth={1.8} /></span>
              <h3 className="who-title">{title}</h3>
              <p className="who-text">{text}</p>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function HomeStory({ cohort = null, proof = null }) {
  return (
    <>
      <section className="how" id="how" aria-labelledby="how-title">
        <div className="wrap">
          <motion.h2 className="tt-title" id="how-title" {...inView()}>
            One wallet check across {CURRENCIES.length} currencies. <span>Non-custodial protection when the math says you&apos;re short.</span>
          </motion.h2>
          <motion.div className="tt-actions" {...inView(0.05)}>
            <a className="btn-ink" href="/check">Check my wallet <span aria-hidden="true">→</span></a>
            <a className="btn-stone" href="/example">See a worked example</a>
          </motion.div>
          <div className="bento">
            <CohortCard cohort={cohort} />
            {proof ? (
              <motion.div className="bento-slot" {...inView(0.12)}><SwapProofCard proof={proof} variant="bento" /></motion.div>
            ) : null}
          </div>
        </div>
      </section>
      <WhoFor />
    </>
  );
}
