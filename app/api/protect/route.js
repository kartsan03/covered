import { createProtectRouteHandler } from '../../../lib/server/protect-swap.mjs';
import { withRateLimit } from '../../../lib/server/rate-limit.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handlers = createProtectRouteHandler();
// 30 a minute per IP: each call asks Jupiter for a quote and a swap.
export const POST = withRateLimit(handlers.POST, { limit: 30 });
