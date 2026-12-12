import { createCheckRouteHandler } from '../../../lib/server/protect-swap.mjs';
import { withRateLimit } from '../../../lib/server/rate-limit.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handlers = createCheckRouteHandler();
// 20 a minute per IP: each check reads balances and prices upstream.
export const GET = withRateLimit(handlers.GET, { limit: 20 });
