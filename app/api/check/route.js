import { createCheckRouteHandler } from '../../../lib/server/protect-swap.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handlers = createCheckRouteHandler();
export const GET = handlers.GET;
