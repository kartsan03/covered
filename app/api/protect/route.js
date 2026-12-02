import { createProtectRouteHandler } from '../../../lib/server/protect-swap.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handlers = createProtectRouteHandler();
export const POST = handlers.POST;
