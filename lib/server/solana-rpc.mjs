export const DEFAULT_RPC_URL = 'https://api.mainnet-beta.solana.com';

function rpcEndpoints(rpcUrl) {
  if (rpcUrl !== undefined) return [rpcUrl];
  const primary = process.env.SOLANA_RPC_URL?.trim();
  const url = URL.canParse(primary) ? new URL(primary) : null;
  if (url) url.hash = '';
  return url?.protocol === 'https:' && url.href !== `${DEFAULT_RPC_URL}/`
    ? [primary, DEFAULT_RPC_URL] : [DEFAULT_RPC_URL];
}

function redactPayload(payload, endpoints) {
  const json = JSON.stringify(payload);
  const secrets = endpoints.flatMap(endpoint => {
    if (!URL.canParse(endpoint)) return [];
    const url = new URL(endpoint);
    return [endpoint, url.href, url.host, url.hostname, url.username, url.password,
      ...url.pathname.split('/'), ...url.searchParams.values()];
  }).filter(secret => secret.length >= 4 && json.includes(JSON.stringify(secret).slice(1, -1)));
  if (!secrets.length) return payload;
  // Only rewrite JSON strings, including keys, so a credential cannot change the JSON syntax.
  return JSON.parse(json.replace(/"(?:[^"\\]|\\.)*"/g, quoted => {
    let value = JSON.parse(quoted);
    for (const secret of secrets) value = value.replaceAll(secret, '[redacted]');
    return JSON.stringify(value);
  }));
}

export async function postRpc(body, { timeoutMs, fetchImpl = globalThis.fetch, rpcUrl, cache }) {
  const endpoints = rpcEndpoints(rpcUrl);
  const request = JSON.stringify(body);
  let failure;
  for (const [index, endpoint] of endpoints.entries()) {
    const hasFallback = index < endpoints.length - 1;
    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST', headers: { 'content-type': 'application/json' }, redirect: 'error', cache,
        signal: AbortSignal.timeout(hasFallback ? Math.min(timeoutMs, 6000) : timeoutMs), body: request,
      });
    } catch {
      failure = new Error('Solana RPC connection failed');
      continue;
    }
    if (!response.ok) {
      failure = new Error(`Solana answered ${Number(response.status)}`);
      continue;
    }
    let payload;
    try { payload = await response.json(); } catch {
      failure = new Error('Solana RPC returned invalid JSON');
      continue;
    }
    if (payload?.error) {
      failure = new Error('Solana RPC returned an error');
      continue;
    }
    if (hasFallback && body.method === 'getTransaction' && payload?.result === null) continue;
    return redactPayload(payload, endpoints);
  }
  throw failure;
}
