'use client';
// The home page's closing sections, between the example and the footer: where the data comes from, what is read and
// what is signed, the share card, and the FAQ. Plain links (no router import) so it renders the same on the server.
import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus } from 'lucide-react';

const EASE = [0.22, 1, 0.36, 1];
const inView = (delay = 0) => ({
  initial: { opacity: 0, y: 28 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '0px 0px -10% 0px' },
  transition: { duration: 0.75, delay, ease: EASE },
});

function Sources() {
  return (
    <section className="sources" aria-labelledby="sources-title">
      <div className="wrap">
        <motion.div className="sources-panel" {...inView()}>
          <p className="soft-pill">Data sources</p>
          <h2 className="h3 sources-title" id="sources-title">Prices from CoinGecko, pools from GeckoTerminal</h2>
          <p className="sources-text">Every number on this page is built from two public APIs and credited where it appears. Jupiter quotes the sale and the swap; Solana holds the balances.</p>
          <div className="source-rows">
            <div className="source-row">
              <span className="source-ico tile-green" aria-hidden="true">CG</span>
              <p><a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">Data provided by CoinGecko</a><span>Daily prices for every token over the past year, and the rate into 44 currencies</span></p>
            </div>
            <div className="source-row">
              <span className="source-ico tile-sky" aria-hidden="true">GT</span>
              <p><a href="https://www.geckoterminal.com" target="_blank" rel="noopener noreferrer">On-chain data provided by GeckoTerminal</a><span>Pool reserves, for tokens a Jupiter quote cannot size</span></p>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

function Shield({ tone, word }) {
  return (
    <motion.svg className="shield" viewBox="0 0 120 128" aria-hidden="true"
      initial={{ scale: 0.6, opacity: 0, rotate: -8 }} whileInView={{ scale: 1, opacity: 1, rotate: 0 }} viewport={{ once: true }}
      transition={{ type: 'spring', stiffness: 120, damping: 12, delay: 0.15 }}>
      <path d="M60 4c14 10 32 14 56 14v44c0 34-24 56-56 62C28 118 4 96 4 62V18c24 0 42-4 56-14z" className={`fill-${tone}`} />
      <text x="60" y="76" textAnchor="middle" fontSize="28" fontWeight="600" fill="#fff" fillOpacity="0.92">{word}</text>
    </motion.svg>
  );
}

function Security() {
  return (
    <section className="security" aria-label="What is read and what is signed">
      <div className="wrap security-grid">
        {[
          ['sky', 'READ', 'Read-only by default', 'A check reads balances and prices. It never asks for a signature, and works on a pasted address.'],
          ['violet', 'SIGN', 'You sign, or nothing moves', 'Protect builds one Jupiter transaction with no platform fee and 0.5% slippage; your own wallet signs and sends it.'],
        ].map(([tone, word, title, text], i) => (
          <motion.article key={word} className="sec-item" {...inView(i * 0.08)}>
            <h3 className="sec-title">{title}</h3>
            <p className="sec-text">{text}</p>
            <div className={`sec-tile tile-${tone}`}><Shield tone={tone} word={word} /></div>
          </motion.article>
        ))}
      </div>
    </section>
  );
}

function FinalCta({ card = null }) {
  return (
    <section className="final" aria-labelledby="final-title">
      <div className="wrap">
        <motion.p className="soft-pill" {...inView()}>Free, read-only, 44 currencies</motion.p>
        <motion.h2 className="h1 final-title" id="final-title" {...inView(0.04)}>Know before<br />the bill is due</motion.h2>
        <motion.p className="final-sub" {...inView(0.08)}>Paste a Solana address, set the bill and the date, and see the past year&apos;s worst weeks replayed in seconds.</motion.p>
        <motion.div {...inView(0.12)}><a className="pill-btn" href="/check">Check my wallet</a></motion.div>
        {card ? (
          <motion.div className="final-panel" {...inView(0.1)}>
            <motion.img className="final-card" src={card.src} alt={card.alt} width="1200" height="630" loading="lazy"
              initial={{ rotate: -6, y: 40 }} whileInView={{ rotate: -2.5, y: 0 }} viewport={{ once: true }}
              transition={{ type: 'spring', stiffness: 50, damping: 14, delay: 0.2 }} whileHover={{ rotate: 0, scale: 1.02 }} />
          </motion.div>
        ) : null}
      </div>
    </section>
  );
}

const FAQS = [
  ['Is Covered free?', 'Yes. A check needs no account and costs nothing. If you press Protect, you pay Solana’s network fee and the price Jupiter quotes; Covered adds no fee to the swap.'],
  ['Does a check move my money?', 'No. A check only reads balances and prices. Nothing moves unless you press Protect and sign the swap in your own wallet.'],
  ['What does “the worst weeks come back” mean?', 'Covered takes every stretch of the past year as long as the time until the bill (21 days, say), replays each one on today’s holdings at the prices CoinGecko recorded, and keeps the lowest result.'],
  ['Is this a forecast?', 'No. It is history: the past year’s worst stretch, replayed. The next weeks can be worse. Not financial advice.'],
  ['Which wallets work?', 'Any Solana address. Connect Phantom, Solflare or any wallet-standard wallet read-only, or paste an address.'],
  ['Which currencies can the bill be in?', '44, from the Argentine peso to the US dollar, priced with CoinGecko’s rates.'],
  ['Why is the sale value lower than my wallet shows?', 'A balance is not a sale price. Covered asks Jupiter what each holding would sell for at full size, then takes off half the buy-sell gap of turning dollars into your currency.'],
  ['What does Protect do?', 'It sizes the smallest swap into USDC (or EURC) that makes the replay reach the bill plus 2%, keeps 0.02 SOL for fees, and asks Jupiter for the transaction. Your wallet signs it.'],
  ['Has a swap really run?', 'Yes, once, on 6 Dec 2026 on Solana mainnet: about 0.174 SOL into 9.95 EURC, and the wallet came out covered. The proof sits next to the example above.'],
  ['Where does the data come from?', 'Token prices and currency rates from the CoinGecko API, pool reserves from GeckoTerminal, sale quotes and the swap from Jupiter, balances from Solana.'],
  ['What is kept about me?', 'Nothing on a server. The check-in link keeps your inputs in the URL, “since your last check” stays in your browser, and the share card shows no address.'],
  ['How do I check again each week?', 'Add the reminder from your answer to your calendar; the check-in link reopens the same bill with fresh prices.'],
];

function Faq() {
  const [open, setOpen] = useState(-1);
  return (
    <section className="faq" id="faq" aria-labelledby="faq-title">
      <div className="wrap">
        <motion.h2 className="h2 faq-title" id="faq-title" {...inView()}>FAQs</motion.h2>
        <div className="faq-list">
          {FAQS.map(([q, a], i) => {
            const on = open === i;
            return (
              <div key={q} className={`faq-item${on ? ' is-open' : ''}`}>
                <h3 className="faq-q">
                  <button type="button" aria-expanded={on} aria-controls={`faq-a-${i}`} id={`faq-q-${i}`} onClick={() => setOpen(on ? -1 : i)}>
                    <span>{q}</span>
                    <motion.span className="faq-plus" animate={{ rotate: on ? 45 : 0 }} transition={{ duration: 0.3, ease: EASE }}><Plus aria-hidden="true" strokeWidth={3} /></motion.span>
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
        </div>
      </div>
    </section>
  );
}

export default function HomeClose({ card = null }) {
  return (
    <>
      <Sources />
      <Security />
      <FinalCta card={card} />
      <Faq />
    </>
  );
}
