'use client';
// A figure whose digits roll up from zero when the strip scrolls into view. The real value is always in the text for
// screen readers; reduced motion shows it at once.
import { motion } from 'motion/react';

const DIGITS = '0123456789'.split('');

export default function Odometer({ value, delay = 0 }) {
  const text = String(value);
  let n = 0;
  return (
    <span className="odo">
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" style={{ display: 'inline-flex' }}>
        {text.split('').map((ch, i) => {
          if (!/\d/.test(ch)) return <span key={i} className="odo-c">{ch}</span>;
          const d = Number(ch);
          const k = n++;
          return (
            <span key={i} className="odo-d">
              <motion.span className="odo-strip" initial={{ y: 0 }} whileInView={{ y: `${-d * 10}%` }} viewport={{ once: true }}
                transition={{ duration: 0.9 + k * 0.04, delay: delay + k * 0.03, ease: [0.22, 1, 0.36, 1] }}>
                {DIGITS.map(x => <span key={x}>{x}</span>)}
              </motion.span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
