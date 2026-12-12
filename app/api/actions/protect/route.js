import { ACTION_HEADERS } from '../../../../lib/server/action-headers.mjs';
import { createProtectActionHandlers } from '../../../../lib/server/protect-swap.mjs';
import { withRateLimit } from '../../../../lib/server/rate-limit.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handlers = createProtectActionHandlers();
export const GET = handlers.GET;
// Only the POST asks Jupiter, so only it is limited (30 a minute per IP); the 429 keeps the Action CORS headers.
export const POST = withRateLimit(handlers.POST, { limit: 30, headers: ACTION_HEADERS });
export const OPTIONS = handlers.OPTIONS;
