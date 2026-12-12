'use client';
// The home page's close: six short answers beside a two-tone header, then the closing band with the same one field
// as the top of the page. Plain links (no router import) so it renders the same on the server.
import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus } from 'lucide-react';
import { CURRENCIES } from '../../lib/currencies.mjs';
import ActionBar from './ActionBar.jsx';

const EASE = [0.22, 1, 0.36, 1];
const inView = (delay = 0) => ({
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '0px 0px -10% 0px' },
  transition: { duration: 0.7, delay, ease: EASE },
});

const FAQS = [
  ['Does a check move my money?', 'No. A check only reads balances and prices. Nothing moves unless you press Protect and sign the swap in your own wallet.'],
  ['What does “the worst weeks come back” mean?', 'Covered takes every stretch of the past year as long as the time until the bill (21 days, say), replays each one on today’s holdings at the prices CoinGecko recorded, and keeps the lowest result.'],
  ['Is this a forecast?', 'No. It is history: the past year’s worst stretch, replayed. The next weeks can be worse. Not financial advice.'],
  ['Is Covered free?', 'Yes. A check needs no account and costs nothing. If you press Protect, you pay Solana’s network fee and the price Jupiter quotes; Covered adds no fee to the swap.'],
  ['Has a swap really run?', 'Yes, once, on 6 Dec 2026 on Solana mainnet: about 0.174 SOL into 9.95 EURC, and the wallet came out covered. The proof card above re-reads it from Solana.'],
  ['Where does the data come from?', 'Token prices and currency rates from the CoinGecko API, pools and trades from GeckoTerminal, sale quotes and the swap from Jupiter, balances from Solana. To spare repeat requests, the server keeps a wallet’s public balance lookup in memory for about 60 seconds; it is never written to a database. Your past checks stay on this device, in your browser’s storage.'],
];

function Faq() {
  const [open, setOpen] = useState(-1);
  return (
    <section className="faq" id="faq" aria-labelledby="faq-title">
      <div className="wrap faq-in">
        <motion.div className="faq-side" {...inView()}>
          <h2 className="tt-title" id="faq-title">Questions, answered. <span>Short, and without fine print.</span></h2>
          <a className="btn-stone" href="/method">Read the method <span aria-hidden="true">→</span></a>
        </motion.div>
        <motion.div className="faq-list" {...inView(0.05)}>
          {FAQS.map(([q, a], i) => {
            const on = open === i;
            return (
              <div key={q} className={`faq-item${on ? ' is-open' : ''}`}>
                <h3 className="faq-q">
                  <button type="button" aria-expanded={on} aria-controls={`faq-a-${i}`} id={`faq-q-${i}`} onClick={() => setOpen(on ? -1 : i)}>
                    <span>{q}</span>
                    <motion.span className="faq-plus" animate={{ rotate: on ? 45 : 0 }} transition={{ duration: 0.3, ease: EASE }}><Plus aria-hidden="true" strokeWidth={2.2} /></motion.span>
                  </button>
                </h3>
                <AnimatePresence initial={false}>
                  {on ? (
                    <motion.div key="a" id={`faq-a-${i}`} role="region" aria-labelledby={`faq-q-${i}`} className="faq-a"
                      initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.35, ease: EASE }}>
                      <p>{a}</p>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            );
          })}
        </motion.div>
      </div>
    </section>
  );
}

function Closing() {
  return (
    <section className="closing" aria-labelledby="closing-title">
      <div className="wrap">
        <motion.div className="closing-panel" {...inView()}>
          <h2 className="tt-title" id="closing-title">Know before the bill is due. <span>Paste a wallet. Nothing to sign.</span></h2>
          <ActionBar id="closing-wallet" />
          <p className="hero-quiet"><span className="q-safe">Read-only · free · {CURRENCIES.length} bill currencies</span></p>
        </motion.div>
      </div>
    </section>
  );
}

export default function HomeClose() {
  return (
    <>
      <Faq />
      <Closing />
    </>
  );
}
