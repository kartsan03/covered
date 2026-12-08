'use client';
// Every animation on the site follows the reader's reduced-motion setting.
import { MotionConfig } from 'motion/react';

export default function MotionRoot({ children }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
