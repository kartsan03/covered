export const ACTION_HEADERS = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids',
  'Access-Control-Expose-Headers': 'X-Action-Version, X-Blockchain-Ids',
  'Content-Type': 'application/json',
  'X-Blockchain-Ids': 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
  'X-Action-Version': '2.3',
  'Cache-Control': 'no-store',
});

export function actionJson(payload, status = 200) {
  return Response.json(payload, { status, headers: ACTION_HEADERS });
}

export function actionOptions() {
  return new Response(null, { status: 204, headers: ACTION_HEADERS });
}
