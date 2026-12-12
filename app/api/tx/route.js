import { createTxStatusHandler } from '../../../lib/server/protect-swap.mjs';
import { withRateLimit } from '../../../lib/server/rate-limit.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handlers = createTxStatusHandler();
// 30 a minute per IP, which the 2 s confirmation poll never reaches: each call asks Solana.
export const GET = withRateLimit(handlers.GET, { limit: 30 });
