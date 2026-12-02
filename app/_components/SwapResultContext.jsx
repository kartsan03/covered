'use client';

import { createContext, useContext } from 'react';

export const SwapResultContext = createContext(null);

export function useSwapResult() {
  return useContext(SwapResultContext);
}
