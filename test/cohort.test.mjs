import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildCohort, selectWallets, usablePool, seededShuffle, aggregateCohort, parseArgs, COHORT_CURRENCIES } from '../scripts/build-cohort.mjs';
import { getCohort } from '../lib/server/check.mjs';
import { cohortRowForCurrency, formatCohortPct, sensitivityPct, validateCohort } from '../lib/ui/cohort.mjs';
import { encodeBase58 } from '../lib/ui/base58.mjs';
import { SOL, TARGETS } from '../lib/currencies.mjs';
import { DAY } from '../lib/engine/time.mjs';
const NOW=Date.parse('2026-12-04T00:00:00Z');
const address = n => encodeBase58(Uint8Array.from({length:32},(_,i)=>i===31?n:7));
const pool = (n,name='SOL / USDC',volume=1000-n)=>({attributes:{address:address(n),name,volume_usd:{h24:String(volume)}}});
const trade = (n,is_anomalous=false)=>({attributes:{tx_from_address:address(n),is_anomalous}});
const chart = (fn,days=365)=>({prices:Array.from({length:days},(_,i)=>[NOW-(days-1-i)*DAY,fn(i)])});
const balance = (amount,{mint=SOL.nativeAddress,symbol='SOL',id='solana',price=100}={})=>({network:'solana',address:mint,token_type:mint===SOL.nativeAddress?'native':'spl',symbol,
  name:symbol,coingecko_coin_id:id,decimals:6,balance:String(amount),price_usd:String(price),value_usd:String(amount*price),total_reserve_in_usd:'1000000000000'});
function clientFor(wallets) {
  const requests=[];
  const client={get:async(path,query={})=>{
    requests.push({path,query});
    if(path==='/onchain/networks/solana/pools') return {data:query.page===1?[pool(1)]:[]};
    if(path.endsWith('/trades')) return {data:[...wallets.keys()].map(n=>trade(n))};
    if(path.endsWith('/balances')) {
      const n=[...wallets.keys()].find(n=>path.includes(address(n)));
      const balances=wallets.get(n);
      return {data:{attributes:{balances,total_value_usd:String(balances.reduce((s,b)=>s+Number(b.value_usd),0)),total_holdings:balances.length}}};
    }
    if(path==='/simple/price') return {'usd-coin':{usd:1,ars:100,try:30,php:50,ngn:1000,eur:0.9},tether:{usd:1}};
    if(path.endsWith('/tickers')) return {tickers:[]};
    if(path.includes('/market_chart')) {
      const id=path.split('/')[2];
      if(id==='solana') return chart(i=>i<180?100:60);
      if(id==='young') return chart(()=>1,29);
      if(id==='usd-coin') return chart(i=>query.vs_currency==='ars'?(i<180?200:100):1);
    }
    throw new Error('Unmapped fake request');
  }};
  return {client,requests};
}

test('wallet selection filters lookalike/equal-symbol pools, anomalous trades and addresses occurring 3+ times across pools', async()=>{
  const requested=[];
  const client={get:async(path,query)=>{
    requested.push({path,query});
    if(path.endsWith('/pools')) return {data:query.page===1?[pool(1),pool(2,'USDC / USDC'),pool(3,'СОЛ / USDC')]:[pool(4,'JUP / USDC')]};
    if(path.includes(address(1))) return {data:[trade(10),trade(11),trade(12),trade(13,true),trade(10)]};
    return {data:[trade(10),trade(11),trade(14),{attributes:{tx_from_address:'bad'}}]};
  }};
  const selected=await selectWallets(client,{candidates:20,seed:'fixed'});
  assert.equal(selected.poolsUsed,2); assert.equal(selected.tradesRead,9);assert.equal(selected.highFrequencyDropped,1);
  assert.deepEqual(new Set(selected.addresses),new Set([address(11),address(12),address(14)]));
  assert.deepEqual(requested.slice(0,2).map(r=>r.query),[{sort:'h24_volume_usd_desc',page:1},{sort:'h24_volume_usd_desc',page:2}]);
  assert.equal(usablePool(pool(5,'usdc / USDC')),false);
  assert.deepEqual(seededShuffle([1,2,3,4,5],'fixed'),seededShuffle([1,2,3,4,5],'fixed'));
  assert.notDeepEqual(seededShuffle([1,2,3,4,5],'fixed'),seededShuffle([1,2,3,4,5],'another'));
  assert.equal((await selectWallets(client,{candidates:2,seed:'fixed'})).addresses.length,2);
});

test('pool selection deduplicates pages, sorts by volume, and stops at twenty usable pools', async()=>{
  const pages=Array.from({length:25},(_,i)=>pool(i+1,'SOL / USDC',i));
  const requested=[];
  const result=await selectWallets({get:async(path,query)=>{
    if(path.endsWith('/pools'))return {data:query.page===1?pages.slice(0,20):pages.slice(15)};
    requested.push(path);return {data:[]};
  }});
  assert.equal(result.poolsUsed,20);assert.equal(requested.length,20);
  assert.ok(requested[0].includes(address(25)));assert.ok(requested.at(-1).includes(address(6)));
});

test('cohort filters wallet value and history share, caches histories by mint, and evaluates each currency with the engine',async()=>{
  const young=amount=>balance(amount,{mint:address(240),symbol:'NEW',id:'young',price:1});
  const wallets=new Map([
    [10,[balance(10)]], [11,[balance(1000,{mint:TARGETS.USDC.mint,symbol:'USDC',id:'usd-coin',price:1})]],
    [12,[balance(0.99)]], [13,[balance(250.01)]], [14,[young(1000)]],
    [15,[balance(8),young(200)]], [16,[balance(9.5),young(50)]],
    [17,[balance(1)]], [18,[balance(250)]],
    [19,[balance(8.96),young(96),balance(8,{mint:TARGETS.USDC.mint,symbol:'USDC',id:'usd-coin',price:1})]],
  ]);
  const {client,requests}=clientFor(wallets);
  const {cohort,raw}=await buildCohort({client,now:NOW,wallets:100,candidates:100,progress:()=>{}});
  assert.equal(cohort._meta.candidatesTried,10);assert.equal(cohort._meta.walletsKept,6);
  assert.deepEqual(new Set(raw.wallets.map(w=>w.address)),new Set([10,11,16,17,18,19].map(address)));
  for(const id of ['solana','young','usd-coin']) assert.equal(requests.filter(r=>r.path===`/coins/${id}/market_chart`&&r.query.vs_currency==='usd').length,1,id);
  assert.equal(cohort.USD.walletsShort,5);assert.equal(cohort.USD.walletsChecked,6);assert.equal(cohort.USD.pctShort,83.33);
  assert.equal(cohort.ARS.walletsShort,6);
  assert.ok(raw.wallets.every(w=>COHORT_CURRENCIES.every(c=>Number.isFinite(w.currencies[c].worstRatio)&&Number.isInteger(w.currencies[c].drops))));
  assert.equal(cohort.USD.sensitivity[0].walletsShort,5);assert.equal(cohort.USD.sensitivity[1].walletsShort,0);
  assert.match(cohort._meta.historyNote,/183 days/);assert.match(cohort._meta.saleValueNote,/without Jupiter/);
  assert.doesNotMatch(JSON.stringify(cohort),/[1-9A-HJ-NP-Za-km-z]{32,44}/);
  assert.ok(!JSON.stringify(cohort).includes('"saleUsd":'));
  assert.equal(cohort.wallets,undefined);
});

test('aggregate percentages, median fall and 1.25/2 sensitivities are calculated from wallet rows',()=>{
  const rows=[0.6,0.8,1].map(worstRatio=>({currencies:Object.fromEntries(COHORT_CURRENCIES.map(c=>[c,{worstRatio,short:worstRatio<1/1.5,drops:1}]))}));
  const a=aggregateCohort(rows).USD;
  assert.equal(a.walletsShort,1);assert.equal(a.pctShort,33.33);assert.equal(a.medianWorstFallPct,20);
  assert.deepEqual(a.sensitivity.map(s=>s.pctShort),[33.33,0]);
  assert.equal(aggregateCohort([]).USD.medianWorstFallPct,null);
});

test('cohort stops at the requested kept count, reports every 25 wallets, and puts addresses only in raw output',async()=>{
  const wallets=new Map(Array.from({length:30},(_,i)=>[i+10,[balance(10)]]));
  let fake=clientFor(wallets);
  const two=await buildCohort({client:fake.client,now:NOW,wallets:2,candidates:30,progress:()=>{}});
  assert.equal(two.cohort._meta.candidatesTried,2);assert.equal(fake.requests.filter(r=>r.path.endsWith('/balances')).length,2);
  const dir=await mkdtemp(join(tmpdir(),'covered-cohort-'));
  try {
    const messages=[];fake=clientFor(wallets);
    await buildCohort({client:fake.client,now:NOW,wallets:30,candidates:30,outputDir:dir,progress:s=>messages.push(s)});
    assert.match(messages[0],/^Tried 25 wallets; kept 25 of 30/);
    const publicText=await readFile(join(dir,'cohort.json'),'utf8');
    assert.doesNotMatch(publicText,/[1-9A-HJ-NP-Za-km-z]{32,44}/);
    const raw=JSON.parse(await readFile(join(dir,'raw','cohort-2026-12-04.json'),'utf8'));
    assert.equal(raw.wallets.length,30);assert.ok(raw.wallets.every(w=>w.address));
    assert.deepEqual((await readdir(dir)).sort(),['cohort.json','raw']);
  } finally {await rm(dir,{recursive:true,force:true});}
});

test('cohort CLI accepts only positive integer limits and no duplicates',()=>{
  assert.deepEqual(parseArgs(['--wallets','150','--candidates','400']),{wallets:150,candidates:400});
  assert.deepEqual(parseArgs([]),{});
  for(const args of [['--wallets','0'],['--wallets','1.5'],['--wallets'],['--key','secret'],['--wallets','1','--wallets','2']]) assert.throws(()=>parseArgs(args));
});

test('getCohort returns a validated clone of data/cohort.json and null when missing or malformed', () => {
  const cohort = getCohort();
  assert.ok(cohort && cohort._meta.walletsKept > 0);
  assert.ok(cohort.USD && Number.isFinite(cohort.USD.pctShort));
  // Mutating the returned copy must not affect later calls.
  const kept = cohort._meta.walletsKept;
  cohort._meta.walletsKept = 999999;
  assert.equal(getCohort()._meta.walletsKept, kept);

  // Missing or malformed inputs return null cleanly.
  const valid = getCohort();
  for (const bad of [
    null,
    undefined,
    {},
    [],
    { ...valid, _meta: null },
    { ...valid, _meta: { ...valid._meta, date: '2026-02-30' } },
    { ...valid, _meta: { ...valid._meta, walletsKept: 0 } },
    { ...valid, _meta: { ...valid._meta, dropped: { underMinimum: -1, overMaximum: 0, shortHistory: 0 } } },
    { ...valid, USD: undefined },
    { ...valid, USD: { ...valid.USD, pctShort: NaN } },
    { ...valid, USD: { ...valid.USD, sensitivity: [] } },
    { ...valid, ARS: { ...valid.ARS, walletsShort: valid.ARS.walletsChecked + 1 } },
  ]) {
    assert.equal(getCohort(bad), null);
    assert.equal(validateCohort(bad), null);
  }

  // Valid _meta.dropped passes validation.
  const withDropped = { ...valid, _meta: { ...valid._meta, dropped: { underMinimum: 40, overMaximum: 12, shortHistory: 80 } } };
  assert.deepEqual(getCohort(withDropped)._meta.dropped, { underMinimum: 40, overMaximum: 12, shortHistory: 80 });

  // Currency lookup matches cohort currencies and falls back to USD for others.
  for (const code of COHORT_CURRENCIES) {
    const picked = cohortRowForCurrency(valid, code);
    assert.equal(picked.code, code);
    assert.equal(picked.fallbackToUsd, false);
    assert.equal(picked.row.pctShort, valid[code].pctShort);
  }
  for (const other of ['BRL', 'VND', 'GBP', '']) {
    const picked = cohortRowForCurrency(valid, other);
    assert.equal(picked.code, 'USD');
    assert.equal(picked.fallbackToUsd, true);
    assert.equal(picked.row.pctShort, valid.USD.pctShort);
  }
  assert.equal(formatCohortPct(67.14), '67%');
  assert.equal(formatCohortPct(8.57), '9%');
  assert.equal(formatCohortPct(0.3), '<1%');
  assert.equal(formatCohortPct(0), '0%');
  assert.equal(sensitivityPct(valid.USD, 2), valid.USD.sensitivity.find(s => s.holdingsToBill === 2).pctShort);
  assert.equal(sensitivityPct(valid.USD, 1.25), valid.USD.sensitivity.find(s => s.holdingsToBill === 1.25).pctShort);
});

test('a call budget stops new wallets once spent and is recorded', async () => {
  const wallets=new Map([[10,[balance(10)]],[11,[balance(10)]],[12,[balance(10)]],[13,[balance(10)]]]);
  const {client}=clientFor(wallets);
  const full=await buildCohort({client,now:NOW,wallets:100,candidates:100,progress:()=>{}});
  assert.equal(full.cohort._meta.candidatesTried,4); assert.equal(full.cohort._meta.callBudget,undefined);
  const capped=await buildCohort({client:clientFor(wallets).client,now:NOW,wallets:100,candidates:100,progress:()=>{},callBudget:1});
  assert.equal(capped.cohort._meta.candidatesTried,0); assert.equal(capped.cohort._meta.stoppedForBudget,true);
  assert.ok(capped.cohort._meta.calls>=1);
});

test('cohort uses client.stats.calls when present and skips sub-1% unlisted dust tokens', async () => {
  const dustMint = address(241);
  const dust = balance(1, { mint: dustMint, symbol: 'DUST', id: null, price: 0.5 });
  const wallets = new Map([[10, [balance(10), dust]]]);
  const { client, requests } = clientFor(wallets);
  const stats = { calls: 0 };
  const tracked = { stats, get: async (...args) => { stats.calls++; return client.get(...args); } };
  const res = await buildCohort({ client: tracked, now: NOW, wallets: 10, candidates: 10, progress: () => {}, callBudget: 100 });
  assert.equal(res.cohort._meta.walletsKept, 1);
  assert.equal(res.cohort._meta.calls, stats.calls);
  assert.equal(requests.some(r => r.path.includes(dustMint)), false);
});

test('the daily job writes dated copies and puts the checkout data back', async () => {
  const { gatherDaily, parseDailyArgs } = await import('../scripts/daily-gather.mjs');
  const dataDir=new URL('../data/',import.meta.url);
  const before=await Promise.all(['samples.json','savings.json','recheck.json'].map(n=>readFile(new URL(n,dataDir),'utf8')));
  const out=await mkdtemp(join(tmpdir(),'covered-daily-'));
  try {
    const { writeFile } = await import('node:fs/promises');
    const derive=async()=>{ await writeFile(new URL('samples.json',dataDir),'[{"changed":true}]\n'); await writeFile(new URL('savings.json',dataDir),'{}\n'); await writeFile(new URL('recheck.json',dataDir),'{"changed":true}\n');
      return { calls: 84, samples:[{verdict:'short',shortBy:10.4,funnel:{shortDrops:[{}]}}] }; };
    let budget;
    const cohort=async opts=>{ budget=opts.callBudget; return { cohort:{ _meta:{walletsKept:3,candidatesTried:9,calls:20,stoppedForBudget:false},
      USD:{walletsShort:2,walletsChecked:3,pctShort:66.67,sensitivity:[{holdingsToBill:2,pctShort:0}]} } }; };
    const {dir,line}=await gatherDaily({out,budget:1500,now:Date.parse('2026-12-05T03:10:00Z'),derive,cohort});
    assert.equal(budget,1416); assert.match(dir,/2026-12-05$/);
    assert.equal(await readFile(join(dir,'samples.json'),'utf8'),'[{"changed":true}]\n');
    const after=await Promise.all(['samples.json','savings.json','recheck.json'].map(n=>readFile(new URL(n,dataDir),'utf8')));
    assert.equal(await readFile(join(dir,'recheck.json'),'utf8'),'{"changed":true}\n');
    assert.deepEqual(after,before);
    assert.match(await readFile(join(out,'daily.log'),'utf8'),/^2026-12-05 .* sampleARS=short:10 drops=1 wallets=3\/9 usdShort=2\/3\(66.67%\) x2=0% calls=104 budgetStop=false\n$/);
    assert.throws(()=>parseDailyArgs([]),/Usage/); assert.equal(parseDailyArgs(['--out','x','--budget','900']).budget,900);
  } finally { await rm(out,{recursive:true,force:true}); }
});
