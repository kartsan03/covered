import { createSwapProofHandler } from '../../../lib/server/swap-proof.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handlers = createSwapProofHandler();
export const GET = handlers.GET;
