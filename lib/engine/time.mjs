import { currency } from '../currencies.mjs';
import { CheckError } from './errors.mjs';

export const DAY = 86_400_000;
export const utcDay = time => new Date(Number(time)).toISOString().slice(0, 10);
export const midnight = time => Date.parse(utcDay(time));
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

// Validate decoded length too: a valid alphabet alone does not make a public key.
export function isPublicKey(account) {
  if (typeof account !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(account)) return false;
  let number = 0n;
  for (const char of account) number = number * 58n + BigInt(BASE58.indexOf(char));
  const leadingZeros = account.match(/^1*/)[0].length;
  const byteLength = number === 0n ? 0 : Math.ceil(number.toString(16).length / 2);
  return byteLength + leadingZeros === 32;
}

export function validateInput(input, now) {
  const c = currency(input?.currency);
  if (!c) throw new CheckError('invalid_currency', 'Choose one of the listed currencies.');
  if (typeof input.bill !== 'number' || !Number.isFinite(input.bill) || input.bill <= 0) {
    throw new CheckError('invalid_bill', 'Enter a bill amount greater than zero.');
  }
  const date = input.dueDate;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || utcDay(Date.parse(date)) !== date) {
    throw new CheckError('invalid_date', 'Enter a valid due date.');
  }
  const distance = (Date.parse(date) - midnight(now)) / DAY;
  if (distance < 0 || distance > 365) throw new CheckError('invalid_date', 'Choose a due date from today through the next 365 days.');
  if (Boolean(input.wallet) === (input.holdings !== undefined)) {
    throw new CheckError('invalid_wallet', 'Provide a wallet or stated holdings.');
  }
  if (input.wallet && !isPublicKey(input.wallet)) throw new CheckError('invalid_wallet', 'Enter a valid Solana wallet public key.');
  if (input.holdings !== undefined && (!Array.isArray(input.holdings) || input.holdings.length > 500 || input.holdings.some(h =>
    !h || !isPublicKey(h.mint) || typeof h.amount !== 'number' || !Number.isFinite(h.amount) || h.amount < 0))) {
    throw new CheckError('invalid_holdings', 'Enter valid token mints and nonnegative amounts.');
  }
  const fee = input.exchangeFeePct;
  if (fee !== undefined && (typeof fee !== 'number' || !Number.isFinite(fee) || fee < 0 || fee > 10)) {
    throw new CheckError('invalid_fee', 'Enter an exchange fee from 0 to 10%.');
  }
  const daysUntilDue = Math.max(1, distance);
  return { currency: c.code, bill: input.bill, dueDate: date, daysUntilDue,
    window: Math.max(7, Math.min(30, daysUntilDue)), kind: input.wallet ? 'wallet' : 'sample',
    sampleId: typeof input.sampleId === 'string' ? input.sampleId : null, wallet: input.wallet || null, ...(fee > 0 ? { exchangeFeePct: fee } : {}) };
}
