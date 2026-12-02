'use client';

import { useState } from 'react';
import AnswerDisplay from './AnswerDisplay.jsx';
import { SwapResultContext } from './SwapResultContext.jsx';

export default function CheckResultShell({ checkedWallet, children }) {
  const [postSwap, setPostSwap] = useState(null);

  return (
    <SwapResultContext.Provider value={{ onProtected: setPostSwap }}>
      {postSwap ? (
        <AnswerDisplay
          answer={postSwap.answer}
          mode="wallet"
          checkedWallet={checkedWallet}
          beforeShort={postSwap.beforeShort}
          signature={postSwap.signature}
          justProtected={true}
        />
      ) : (
        children
      )}
    </SwapResultContext.Provider>
  );
}
