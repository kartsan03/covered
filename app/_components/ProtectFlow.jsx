'use client';

import { useEffect, useRef, useState } from 'react';
import {
  buildWalletBrowseLinks,
  connectWallet,
  findSessionForAddress,
  isMobileBrowser,
  isUserRejection,
  subscribeWallets,
} from '../../lib/client/wallet.mjs';
import {
  canApproveRefreshedQuote,
  fetchFreshCheck,
  fetchProtectQuote,
  fetchTxStatus,
  formatQuoteSummary,
  getTargetBalance,
  isQuoteStale,
  pollBalanceUpdate,
  pollTxConfirmation,
  signAndSendSwap,
} from '../../lib/client/protect.mjs';
import { SOL } from '../../lib/currencies.mjs';
import { shortHash } from '../../lib/ui/base58.mjs';
import {
  formatMoney,
  formatProtectExplanation,
  formatProtectLimitReason,
  formatProtectSource,
  formatSwapSize,
  formatSwapMove,
  formatHoldingAmount,
  formatSol,
  formatSwapCustodyLine,
  formatSwapRiskLine,
  formatTargetExplain,
} from '../../lib/ui/format.mjs';
import { useSwapResult } from './SwapResultContext.jsx';
import { motion } from 'motion/react';
import { Alert, AlertDescription } from './ui/alert.jsx';
import { Button } from './ui/button.jsx';
import { Spinner } from './ui/spinner.jsx';

// Each step of the swap fades in when the phase changes (instant when the device asks for reduced motion).
function Step({ children, className }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }}>
      {children}
    </motion.div>
  );
}

export default function ProtectFlow({ answer, checkedWallet, compact = false, startLabel = null }) {
  const swapContext = useSwapResult();
  const protect = answer?.protect;
  const walletAddress = answer?.inputs?.wallet || checkedWallet || '';
  const currency = answer?.inputs?.currency || '';

  const [wallets, setWallets] = useState([]);
  const [mobile, setMobile] = useState(false);
  const [pageOrigin, setPageOrigin] = useState('');
  const [pageUrl, setPageUrl] = useState('');

  // phase: idle | pick_wallet | quoting | quoted | signing | confirming | updating | lagged | error
  const [phase, setPhase] = useState('idle');
  const [session, setSession] = useState(null);
  const [quote, setQuote] = useState(null);
  const [quotedAt, setQuotedAt] = useState(0);
  const [signature, setSignature] = useState('');
  const [message, setMessage] = useState('');
  const [rechecking, setRechecking] = useState(false);

  const abortRef = useRef(null);
  const signingRef = useRef(false);

  useEffect(() => {
    setMobile(isMobileBrowser());
    if (typeof window !== 'undefined') {
      setPageOrigin(window.location.origin);
      setPageUrl(window.location.href);
    }
    const off = subscribeWallets(setWallets);
    return () => {
      off();
      abortRef.current?.abort();
    };
  }, []);

  if (!protect) return null;

  const target = protect.target;
  const targetExplain = formatTargetExplain(target);
  const limitReasonText = formatProtectLimitReason(answer);

  async function loadQuoteForSession(active) {
    setSession(active);
    setPhase('quoting');
    setMessage('');
    try {
      const { quote: q, quotedAt: at } = await fetchProtectQuote({
        account: walletAddress,
        currency,
        outAmountAtomic: protect.outAmountAtomic,
        maxSol: !protect.fromMint || protect.fromMint === SOL.mint ? protect.solLimit ?? protect.solEstimate : undefined,
        inputMint: protect.fromMint, inputLimit: protect.inputLimit, inputDecimals: protect.fromDecimals,
      });
      setQuote(q);
      setQuotedAt(at);
      setPhase('quoted');
    } catch (err) {
      setMessage(err?.message || 'Could not build this swap right now. Please try again.');
      setPhase('error');
    }
  }

  async function connectAndQuote(chosenWallet) {
    setMessage('');
    try {
      const connected = await connectWallet(chosenWallet, { expectedAddress: walletAddress });
      if (connected.address !== walletAddress) {
        setMessage(
          `Your wallet is on ${shortHash(connected.address)}, not the checked address (${shortHash(walletAddress)}). Switch accounts in your wallet and try again.`,
        );
        setPhase('error');
        return;
      }
      await loadQuoteForSession(connected);
    } catch (err) {
      if (isUserRejection(err)) {
        setMessage('You cancelled in your wallet. Nothing was sent.');
      } else {
        setMessage('Could not connect to your wallet. Try again.');
      }
      setPhase('error');
    }
  }

  async function onStartProtect() {
    if (!walletAddress) {
      setMessage('Enter a wallet address first.');
      setPhase('error');
      return;
    }
    const existing = findSessionForAddress(walletAddress);
    if (existing) {
      await loadQuoteForSession(existing);
      return;
    }
    if (wallets.length === 0) {
      setMessage('No Solana wallet found in this browser.');
      setPhase('error');
      return;
    }
    if (wallets.length === 1) {
      await connectAndQuote(wallets[0]);
      return;
    }
    setPhase('pick_wallet');
    setMessage('');
  }

  async function onSign() {
    if (!session || !quote || signingRef.current) return;
    signingRef.current = true;
    try {
      await signQuotedSwap();
    } finally {
      signingRef.current = false;
    }
  }

  async function signQuotedSwap() {
    setMessage('');
    let quoteToSend = quote;

    if (isQuoteStale(quotedAt)) {
      setPhase('quoting');
      try {
        const refreshed = await fetchProtectQuote({
          account: walletAddress,
          currency,
          outAmountAtomic: protect.outAmountAtomic,
          maxSol: !protect.fromMint || protect.fromMint === SOL.mint ? protect.solLimit ?? protect.solEstimate : undefined,
          inputMint: protect.fromMint, inputLimit: protect.inputLimit, inputDecimals: protect.fromDecimals,
        });
        setQuote(refreshed.quote);
        setQuotedAt(refreshed.quotedAt);
        if (!canApproveRefreshedQuote(quote, refreshed.quote)) {
          setMessage(`The price moved: now at most ${protect.fromMint && protect.fromMint !== SOL.mint ? formatHoldingAmount(refreshed.quote.inputMax) : formatSol(refreshed.quote.solMax)} ${protect.fromSymbol || 'SOL'}. Review and approve again.`);
          setPhase('quoted');
          return;
        }
        quoteToSend = refreshed.quote;
      } catch (err) {
        setMessage(err?.message || 'Could not refresh the quote. Please try again.');
        setPhase('error');
        return;
      }
    }

    setPhase('signing');
    let sig;
    try {
      sig = await signAndSendSwap({
        wallet: session.wallet,
        account: session.account,
        transactionBase64: quoteToSend.transaction,
      });
    } catch (err) {
      if (isUserRejection(err)) {
        setMessage('You cancelled in your wallet. Nothing was sent.');
      } else {
        setMessage('Your wallet could not send this swap. Nothing was sent.');
      }
      setPhase('quoted');
      return;
    }

    setSignature(sig);
    setPhase('confirming');

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const confirmRes = await pollTxConfirmation(sig, { signal: controller.signal });
    if (confirmRes.aborted) return;

    if (confirmRes.failed) {
      setMessage(confirmRes.message || 'This swap did not go through on Solana. Nothing was swapped.');
      setPhase('error');
      return;
    }
    if (confirmRes.timedOut) {
      setMessage('Swap sent, still waiting for Solana confirmation. Check Solscan or re-check in a minute.');
      setPhase('lagged');
      return;
    }

    setPhase('updating');
    const prevBalance = getTargetBalance(answer, protect.targetMint);
    const checkParams = {
      currency,
      bill: answer.inputs.bill,
      dueDate: answer.inputs.dueDate,
      wallet: walletAddress,
      ...(answer.inputs.exchangeFeePct > 0 ? { exchangeFeePct: answer.inputs.exchangeFeePct } : {}),
    };

    const balanceRes = await pollBalanceUpdate(
      { checkParams, targetMint: protect.targetMint, previousBalance: prevBalance },
      { signal: controller.signal },
    );
    if (balanceRes.aborted) return;

    if (balanceRes.updated && balanceRes.answer) {
      if (swapContext?.onProtected) {
        swapContext.onProtected({
          answer: balanceRes.answer,
          beforeShort: answer.shortBy,
          signature: sig,
        });
      }
      setPhase('idle');
      return;
    }

    setMessage('Swap confirmed. Balances can take a minute to update.');
    setPhase('lagged');
  }

  // The swap counts as done only once Solana confirms its signature and the fresh balances show it.
  async function onManualRecheck() {
    if (!signature || rechecking) return;
    setRechecking(true);
    try {
      let status;
      try {
        status = await fetchTxStatus(signature);
      } catch {
        setMessage('Could not reach Solana to check the swap. Try again in a moment.');
        return;
      }
      if (status.failed) {
        setMessage(status.message);
        setPhase('error');
        return;
      }
      if (!status.confirmed) {
        setMessage('Still waiting for Solana confirmation… Check Solscan or re-check in a minute.');
        return;
      }
      let next;
      try {
        next = await fetchFreshCheck({
          currency,
          bill: answer.inputs.bill,
          dueDate: answer.inputs.dueDate,
          wallet: walletAddress,
          ...(answer.inputs.exchangeFeePct > 0 ? { exchangeFeePct: answer.inputs.exchangeFeePct } : {}),
        });
      } catch {
        next = null;
      }
      if (!next || getTargetBalance(next, protect.targetMint) <= getTargetBalance(answer, protect.targetMint) + 1e-6) {
        setMessage('Swap confirmed. Balances can take a minute to update.');
        return;
      }
      if (swapContext?.onProtected) {
        swapContext.onProtected({
          answer: next,
          beforeShort: answer.shortBy,
          signature,
        });
      }
      setPhase('idle');
    } finally {
      setRechecking(false);
    }
  }

  const browseLinks = mobile && wallets.length === 0 && pageUrl
    ? buildWalletBrowseLinks(pageUrl, pageOrigin)
    : null;

  const solscanUrl = signature ? `https://solscan.io/tx/${signature}` : '';

  return (
    <div className={compact ? 'action-block' : 'action-block card'} aria-label="Protect action">
      {protect.possible ? (
        <>
          {phase === 'idle' || phase === 'error' ? (
            <div className="protect-line">
              <Button type="button" size="lg" className="btn-primary" onClick={onStartProtect}>
                {startLabel || `Protect ${formatMoney(answer.shortBy, currency)}`}
              </Button>
              {!compact && formatSwapMove(answer) ? <p className="swap-move"><span className="meta">Moves about</span> <span className="sec">{formatSwapMove(answer)}</span></p> : null}
            </div>
          ) : null}

          {!compact && phase !== 'quoted' ? (
            <>
              {/* Fees are under the answer's hood. A token other than SOL says why it was picked, and a swap that cannot
                  close the whole gap says so before the tap. */}
              <p className="base">{formatProtectExplanation(answer)}{formatSwapSize(answer) ? ` ${formatSwapSize(answer)}` : ''} You sign it; nothing moves without you.</p>
              {protect.fromSymbol && protect.fromSymbol !== 'SOL' && formatProtectSource(protect) ? <p className="meta">{formatProtectSource(protect)}</p> : null}
              {limitReasonText ? (
                <>
                  <p className="meta">{limitReasonText}</p>
                  <p className="meta">To sell other tokens, use the swap screen in your wallet app.</p>
                </>
              ) : null}
            </>
          ) : null}

          {phase === 'pick_wallet' ? (
            <Step key={phase} className="quote-box">
              <p className="meta">Choose the wallet for <span className="code">{shortHash(walletAddress)}</span>:</p>
              <div className="inline-actions">
                {wallets.map(w => (
                  <Button key={w.name} type="button" variant="outline" className="btn-secondary" onClick={() => connectAndQuote(w)}>
                    {w.name}
                  </Button>
                ))}
                <Button type="button" variant="ghost" className="btn-secondary" onClick={() => setPhase('idle')}>Cancel</Button>
              </div>
            </Step>
          ) : null}

          {phase === 'quoting' ? (
            <Step key={phase} className="quote-box">
              <p className="meta inline-flex items-center gap-2"><Spinner />Getting a live Jupiter quote…</p>
            </Step>
          ) : null}

          {phase === 'quoted' && quote ? (
            <Step key={phase} className="quote-box">
              <p className="base">{formatQuoteSummary(quote, target, answer)}</p>
              {formatProtectSource(protect) ? <p className="meta">{formatProtectSource(protect)}</p> : null}
              <p className="base">{formatSwapCustodyLine(target)}</p>
              <p className="base secondary">{formatSwapRiskLine(target, currency)}</p>
              {limitReasonText ? (
                <>
                  <p className="meta">{limitReasonText}</p>
                  <p className="meta">To sell other tokens, use the swap screen in your wallet app.</p>
                </>
              ) : null}
              {message ? <Alert variant="destructive" className="meta status-msg"><AlertDescription>{message}</AlertDescription></Alert> : null}
              <div className="inline-actions">
                <Button type="button" size="lg" className="btn-primary" onClick={onSign}>
                  {session?.wallet?.name ? `Approve in ${session.wallet.name}` : 'Approve in your wallet'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="btn-secondary"
                  onClick={() => { setPhase('idle'); setMessage(''); }}
                >
                  Cancel
                </Button>
              </div>
            </Step>
          ) : null}

          {phase === 'signing' ? (
            <Step key={phase} className="quote-box">
              <p className="base">{formatQuoteSummary(quote, target, answer)}</p>
              <p className="base inline-flex items-center gap-2"><Spinner />Confirm the swap in your wallet…</p>
            </Step>
          ) : null}

          {phase === 'confirming' ? (
            <Step key={phase} className="quote-box">
              <p className="base inline-flex items-center gap-2"><Spinner />Waiting for Solana to confirm…</p>
              {solscanUrl ? (
                <a className="meta code" href={solscanUrl} target="_blank" rel="noopener noreferrer">
                  Solscan: {shortHash(signature, 8, 8)}
                </a>
              ) : null}
            </Step>
          ) : null}

          {phase === 'updating' ? (
            <Step key={phase} className="quote-box">
              <p className="base inline-flex items-center gap-2"><Spinner />Swap confirmed. Checking your updated balances…</p>
              {solscanUrl ? (
                <a className="meta code" href={solscanUrl} target="_blank" rel="noopener noreferrer">
                  Solscan: {shortHash(signature, 8, 8)}
                </a>
              ) : null}
            </Step>
          ) : null}

          {phase === 'lagged' ? (
            <Step key={phase} className="quote-box">
              <p className="base">{message || 'Swap confirmed. Balances can take a minute to update.'}</p>
              <div className="inline-actions">
                <Button type="button" size="lg" className="btn-primary" onClick={onManualRecheck} disabled={rechecking}>
                  {rechecking ? 'Checking…' : 'Re-check balances'}
                </Button>
                {solscanUrl ? (
                  <a className="meta code" href={solscanUrl} target="_blank" rel="noopener noreferrer">
                    View on Solscan ({shortHash(signature, 8, 8)})
                  </a>
                ) : null}
              </div>
            </Step>
          ) : null}

          {phase === 'error' && message ? (
            <Step key={phase} className="quote-box">
              <Alert variant="destructive" className="meta status-msg"><AlertDescription>{message}</AlertDescription></Alert>
              {solscanUrl ? (
                <a className="meta code" href={solscanUrl} target="_blank" rel="noopener noreferrer">
                  View on Solscan ({shortHash(signature, 8, 8)})
                </a>
              ) : null}
              {browseLinks ? (
                <div className="inline-actions">
                  <Button asChild variant="outline"><a className="btn-secondary" href={browseLinks.phantom}>Open in Phantom</a></Button>
                  <Button asChild variant="outline"><a className="btn-secondary" href={browseLinks.solflare}>Open in Solflare</a></Button>
                </div>
              ) : null}
            </Step>
          ) : null}
        </>
      ) : (
        <>
          <p className="meta">
            {limitReasonText || `No SOL available to swap. Sell some of your other tokens into ${target} (${targetExplain}) yourself.`}
          </p>
          <p className="meta">To sell other tokens, use the swap screen in your wallet app.</p>
        </>
      )}
    </div>
  );
}
