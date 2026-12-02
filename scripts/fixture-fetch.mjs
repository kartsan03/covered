import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { API_BASE } from '../lib/server/coingecko.mjs';

const tokenPrefix = '/onchain/simple/networks/solana/token_price/';
const set = value => new Set((value || '').split(',').filter(Boolean));
const subset = (a, b) => [...a].every(v => b.has(v));
const canonical = url => {
  const u = new URL(url);
  u.searchParams.sort();
  return u.pathname + '?' + u.searchParams;
};
const sameOptions = (a, b, omit) => {
  const clean = u => [...u.searchParams].filter(([k]) => !omit.includes(k)).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(clean(a)) === JSON.stringify(clean(b));
};
const response = r => new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });

/** Only exact recordings or explicitly supported subset projections; never falls back to the network. */
export async function createFixtureFetch(directory) {
  const records = [];
  for (const file of (await readdir(directory)).filter(f => f.endsWith('.json')).sort()) {
    const r = JSON.parse(await readFile(join(directory, file), 'utf8'));
    if (!r.url && r.body?.data?.attributes?.wallet_address) {
      r.url = `CG/onchain/wallets/${r.body.data.attributes.wallet_address}/balances?networks=solana&per_page=100&page=1`;
    }
    if (r.url?.startsWith('CG/')) records.push({ ...r, parsed: new URL(r.url.replace(/^CG/, API_BASE)) });
  }
  let calls = 0;
  const requests = [], missing = [];
  const fetchImpl = async raw => {
    calls++;
    const url = new URL(raw);
    if (!String(raw).startsWith(API_BASE + '/')) throw new Error('Unrecorded origin in offline build.');
    requests.push(url.pathname + url.search);
    const exact = records.find(r => canonical(r.parsed) === canonical(url));
    if (exact) return response(exact);
    for (const r of records) {
      const p = r.parsed;
      if (p.pathname === url.pathname && p.pathname.endsWith('/simple/price') && sameOptions(p, url, ['ids', 'vs_currencies'])) {
        const ids = set(url.searchParams.get('ids')), vs = set(url.searchParams.get('vs_currencies'));
        if (!subset(ids, set(p.searchParams.get('ids'))) || !subset(vs, set(p.searchParams.get('vs_currencies')))) continue;
        const body = Object.fromEntries([...ids].map(id => [id, Object.fromEntries(Object.entries(r.body[id] || {}).filter(([k]) => vs.has(k) || k === 'last_updated_at'))]));
        return response({ ...r, body });
      }
      if (url.pathname.includes(tokenPrefix) && p.pathname.includes(tokenPrefix) && sameOptions(p, url, [])) {
        const mints = set(url.pathname.split(tokenPrefix)[1]);
        if (!subset(mints, set(p.pathname.split(tokenPrefix)[1]))) continue;
        const attributes = Object.fromEntries(Object.entries(r.body.data.attributes).map(([field, entries]) => [field,
          Object.fromEntries(Object.entries(entries).filter(([mint]) => mints.has(mint)))]));
        return response({ ...r, body: { ...r.body, data: { ...r.body.data, attributes } } });
      }
      if (p.pathname === url.pathname && p.pathname.endsWith('/tickers') && sameOptions(p, url, ['exchange_ids', 'page'])) {
        const exchanges = set(url.searchParams.get('exchange_ids'));
        if (!exchanges.size || !subset(exchanges, set(p.searchParams.get('exchange_ids')))) continue;
        // The recorded broad pages are a bounded corpus, projected and re-paged together.
        const pages = records.filter(v => v.parsed.pathname === p.pathname && v.parsed.searchParams.get('exchange_ids') === p.searchParams.get('exchange_ids'))
          .sort((a, b) => Number(a.parsed.searchParams.get('page')) - Number(b.parsed.searchParams.get('page')));
        const tickers = pages.flatMap(v => v.body.tickers).filter(t => exchanges.has(t.market?.identifier));
        const page = Number(url.searchParams.get('page'));
        if (!Number.isInteger(page) || page < 1 || (page - 1) * 100 > tickers.length) continue;
        return response({ ...r, body: { ...r.body, tickers: tickers.slice((page - 1) * 100, page * 100) } });
      }
    }
    // This is a local build diagnostic; no upstream text or credentials are included.
    const diagnostic = `Unrecorded request: ${url.pathname}${url.search}`;
    missing.push(diagnostic);
    throw new Error(diagnostic);
  };
  return { fetchImpl, now: () => Math.max(...records.map(r => Date.parse(r.fetched_at)).filter(Number.isFinite)),
    hasExact: resource => records.some(r => canonical(r.parsed) === canonical(API_BASE + resource)),
    get calls() { return calls; }, requests, missing };
}
