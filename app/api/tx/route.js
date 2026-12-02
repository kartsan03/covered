import { createTxStatusHandler } from '../../../lib/server/protect-swap.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handlers = createTxStatusHandler();
export const GET = handlers.GET;
