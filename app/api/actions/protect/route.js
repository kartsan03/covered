import { createProtectActionHandlers } from '../../../../lib/server/protect-swap.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handlers = createProtectActionHandlers();
export const GET = handlers.GET;
export const POST = handlers.POST;
export const OPTIONS = handlers.OPTIONS;
