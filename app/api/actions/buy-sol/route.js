import { createBuySolHandlers } from '../../../../lib/server/buy-sol.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const handlers = createBuySolHandlers();
export const GET = handlers.GET;
export const POST = handlers.POST;
export const OPTIONS = handlers.OPTIONS;
