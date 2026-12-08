'use client';
// The home page's middle: who Covered is for, why a balance is a poor plan for a bill, and what one check does. Plain
// links (no router import) so it renders the same on the server; the one number arrives as a prop from the data.
import { motion } from 'motion/react';
import {
  ArrowLeftRight, BellRing, CalendarRange, CircleHelp, Coins, Droplets, Eye, GraduationCap, HeartHandshake, Laptop,
  PiggyBank, Repeat2, Share2, Store, TrendingDown,
} from 'lucide-react';

const EASE = [0.22, 1, 0.36, 1];
const inView = (delay = 0) => ({
  initial: { opacity: 0, y: 28 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '0px 0px -10% 0px' },
  transition: { duration: 0.75, delay, ease: EASE },
});

const WHO = [
  ['sky', Laptop, 'Freelancers paid in crypto', 'The invoice lands in SOL or USDC; the bills arrive in pesos, lira or euros. See if this month’s pay still covers them.'],
  ['magenta', HeartHandshake, 'Families sending money home', 'Keep the next school fee or power bill funded through a bad month for SOL, before the date it is due.'],
  ['violet', PiggyBank, 'Savers in fast currencies', 'When the peso or the lira moves too, Covered counts it: even USDC can lose ground to a stronger local currency.'],
  ['green', GraduationCap, 'Students abroad', 'Tuition due in 30 days? Replay every 30-day stretch of the past year on the wallet before paying it.'],
  ['gold', Store, 'Shops paid on-chain', 'Sales come in as tokens, supplier bills in local money. Check the gap before the invoice is due.'],
  ['coral', Coins, 'Traders with a bill to pay', 'Small tokens next to a card bill? See what they would really sell for, not what the screen shows.'],
];

function WhoFor() {
  return (
    <section className="who" id="who" aria-labelledby="who-title">
      <div className="wrap">
        <motion.p className="eyebrow" {...inView()}>Who is this for?</motion.p>
        <motion.h2 className="h2 center" id="who-title" {...inView(0.04)}>A bill check for anyone who holds crypto and pays in cash</motion.h2>
        <div className="who-grid">
          {WHO.map(([tone, Icon, title, text], i) => (
            <motion.article key={title} className="who-card" {...inView(0.05 + (i % 3) * 0.07)} whileHover={{ y: -4 }}>
              <h3 className="who-title"><Icon className={`ico tone-${tone}`} aria-hidden="true" strokeWidth={2.4} />{title}</h3>
              <p className="who-text">{text}</p>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Problems({ solDrop = null }) {
  const drop = Number.isFinite(solDrop) ? `${Math.abs(solDrop).toFixed(1)}%` : null;
  const items = [
    ['sky', 'Volatile', 'Prices fall after the bill is set', drop ? ` and before it is due: SOL lost ${drop} in its worst 21 days starting in January 2026.` : ' and before it is due.', TrendingDown, { rotate: [0, -12, 0] }],
    ['magenta', 'Thin', 'A balance is not a sale price', ': small tokens sell for less than the screen shows, and some have no buyer at all.', Droplets, { y: [0, -6, 0] }],
    ['violet', 'Unclear', 'Nobody says how much is enough', ': a wallet shows today’s total, not the worst weeks a bill has to get through.', CircleHelp, { scale: [1, 1.14, 1] }],
  ];
  return (
    <section className="problems" aria-labelledby="problems-title">
      <div className="wrap">
        <motion.h2 className="h2 problems-title" id="problems-title" {...inView()}>A wallet balance is a poor way to plan a bill</motion.h2>
        <div className="problem-grid">
          {items.map(([tone, label, lead, rest, Icon, beat], i) => (
            <motion.article key={label} className="problem" {...inView(0.06 + i * 0.08)}>
              <p className={`problem-k tone-${tone}`}>{label}</p>
              <p className="problem-text"><span className="ink">{lead}</span>{rest}</p>
              <div className={`problem-tile tile-${tone}`}>
                <motion.span className="problem-ico" animate={beat} transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut', delay: i * 0.4 }}>
                  <Icon className={`tone-${tone}`} aria-hidden="true" strokeWidth={2.4} />
                </motion.span>
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}

const FEATURES = [
  [[['sky', Eye]], 'Read-only: connect a wallet or paste an address'],
  [[['sky', CalendarRange], ['magenta', TrendingDown]], 'Every stretch of the past year, not one bad day'],
  [[['violet', ArrowLeftRight]], 'Sale value from Jupiter quotes, not the screen price'],
  [[['green', Repeat2], ['sky', Coins]], 'One swap to USDC or EURC, replayed before you sign'],
  [[['gold', BellRing]], 'A weekly reminder for your calendar'],
  [[['coral', Share2]], 'A share card that never shows the wallet'],
];

function Features() {
  return (
    <section className="features" aria-labelledby="features-title">
      <div className="wrap">
        <motion.h2 className="h2 features-title" id="features-title" {...inView()}>One check.<br />Nothing to sign.</motion.h2>
        <motion.p className="lead" {...inView(0.05)}>
          <span className="ink">Covered reads the wallet and never moves it.</span> Every check is free; a swap happens only if you press Protect and sign it in your own wallet.
        </motion.p>
        <div className="feature-grid">
          {FEATURES.map(([chips, text], i) => (
            <motion.article key={text} className="feature" {...inView(0.05 + (i % 3) * 0.07)} whileHover={{ y: -4 }}>
              <span className="chips" aria-hidden="true">
                {chips.map(([tone, Icon]) => <span key={tone} className="chip"><Icon className={`tone-${tone}`} strokeWidth={2.6} /></span>)}
              </span>
              <p className="feature-text">{text}</p>
            </motion.article>
          ))}
        </div>
        <motion.div {...inView(0.1)}><a className="pill-btn" href="/check">Check my wallet</a></motion.div>
      </div>
    </section>
  );
}

export default function HomeStory({ solDrop = null }) {
  return (
    <>
      <WhoFor />
      <Problems solDrop={solDrop} />
      <Features />
    </>
  );
}
