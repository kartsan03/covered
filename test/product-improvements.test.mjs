import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, utcDay } from '../lib/engine/time.mjs';
import { shortDrops, prepareHoldings, applyHistory, evaluate, replay } from '../lib/engine/replay.mjs';
import { formatStretchCount, stretchStrip, formatHistoryFill, formatObserved, formatChartPrices, formatFullDate } from '../lib/ui/format.mjs';
import { parseCardQuery, buildCardPath } from '../lib/ui/card-query.mjs';

const now = Date.parse('2026-12-04T00:00:00Z');
const dates = Array.from({length:365}, (_,i) => utcDay(now - (364-i)*DAY));
const series = fn => new Map(dates.map((d,i)=>[d,fn(i)]));
const inputs = {window:21,bill:75,currency:'ARS',dueDate:'2026-12-25'};
const assess = (prices, bill=75) => {
  const h=prepareHoldings([{mint:'a',symbol:'AAA',amount:100,priceUsd:1,reserveUsd:1e12}]);
  applyHistory(h[0], prices);
  return {...evaluate(h, series(()=>1), {...inputs,bill},1,now), inputs};
};

test('short starts chain into a drop with gaps strictly less than the window', () => {
  const map='100100100000100000010';
  assert.deepEqual(shortDrops(map,'2026-01-15',7), [
    {firstStart:'2026-01-15',lastStart:'2026-01-27'},
    {firstStart:'2026-02-03',lastStart:'2026-02-03'},
  ]);
  const a=assess(series(i=>i<100?1:0.5));
  assert.equal(a.funnel.shortStretches,21);
  assert.equal(a.funnel.shortDrops.length,1);
  assert.deepEqual(assess(series(()=>1),1).funnel.shortDrops,[]);
});

test('drop copy uses real dates, singular starts and omits long sets of ranges', () => {
  const drop={firstStart:'2026-01-15',lastStart:'2026-01-29'};
  assert.equal(formatStretchCount('short',11,344,21,[drop]),'One drop in the past year would have left you short: the 21-day stretches starting 15–29 Jan 2026.');
  assert.equal(formatStretchCount('short',1,344,21,[{...drop,firstStart:drop.lastStart}]),'One drop in the past year would have left you short: the 21-day stretch starting 29 Jan 2026.');
  assert.equal(formatStretchCount('short',20,344,21,Array(4).fill(drop)),'4 separate drops in the past year would have left you short.');
  assert.match(formatStretchCount('short',20,344,21,[drop,drop]),/2026; 15–29 Jan 2026\.$/);
});

test('share drop parameter is optional, round trips, and invalid input is ignored', () => {
  const a=assess(series(i=>i<100?1:0.5));
  const path=buildCardPath({...a,shortBy:25,inputs});
  assert.equal(parseCardQuery(path.split('?')[1]).card.drops,1);
  const base='c=ARS&b=75&d=2026-12-25&short=25';
  for(const value of ['-1','1.2','366','NaN','1&drops=2','']) {
    const result=parseCardQuery(`${base}&drops=${value}`);
    assert.equal(result.ok,true); assert.equal(result.card.drops,undefined);
  }
});

test('filled stretches mark missing token endpoints and disclose the first measured day', () => {
  const a=assess(new Map([...series(i=>i<250?1:0.5)].slice(182)));
  assert.equal(a.holdings[0].historyFrom,dates[182]);
  assert.equal(a.funnel.fillMap.length,a.funnel.shortMap.length);
  assert.equal(a.funnel.filledStretches,182);
  assert.equal(a.funnel.fillMap,'1'.repeat(182)+'0'.repeat(162));
  assert.equal(stretchStrip(a).filled.filter(Boolean).length,182);
  assert.equal(formatHistoryFill(a),`No CoinGecko price for AAA before 5 Jun 2026, so in 182 of 344 stretches its own worst 21 days stand in.`);
  // Answers stored before missing days were listed keep the late-start wording.
  const several={...a,funnel:{...a.funnel,estimated:undefined},holdings:[...a.holdings,{...a.holdings[0],symbol:'BBB',historyFrom:'2026-06-10'}]};
  assert.match(formatHistoryFill(several),/^Before 10 Jun 2026: AAA, BBB have no/);
  for(const fillMap of ['x'.repeat(344),'0','']) assert.equal(stretchStrip({...a,funnel:{...a.funnel,fillMap}}),null);
  const legacy={...a,funnel:{...a.funnel}}; delete legacy.funnel.fillMap;
  assert.ok(stretchStrip(legacy).filled.every(v=>!v));
  const gap=series(()=>1); gap.delete(dates[300]);
  assert.equal(assess(gap).funnel.filledStretches,2);
});

import { loadSaleQuotes } from '../lib/server/sale-quotes.mjs';
import { SOL, TARGETS } from '../lib/currencies.mjs';
import { decimalToAtomic, saleCap } from '../lib/engine/value.mjs';
import { chooseSource, inputForOutput, maxOutput, KEEP_SOL } from '../lib/engine/protect.mjs';
import { fetchProtectQuote, canApproveRefreshedQuote, formatQuoteSummary } from '../lib/client/protect.mjs';
import { formatProtectSource } from '../lib/ui/format.mjs';
const JUP='JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
const token = {mint:JUP,symbol:'JUP',decimals:6,amount:250,amountString:'250',priceUsd:0.25,reserveUsd:1e6};
const quoteBody = u => ({inputMint:u.searchParams.get('inputMint'),outputMint:TARGETS.USDC.mint,
  inAmount:u.searchParams.get('amount'),outAmount:'55148317',otherAmountThreshold:'54872576',
  swapMode:'ExactIn',slippageBps:50,priceImpactPct:'0.004673110253111677',routePlan:[{}]});

test('sale quotes use exact movable atomic amounts, USDC price and a maximum of four concurrent requests', async () => {
  const requests=[]; let active=0,peak=0;
  const holdings=Array.from({length:7},(_,i)=>({...token,mint:`token${i}`}));
  holdings[0]={...token,mint:'token0',amount:9007199254.740993,amountString:'9007199254.740993',lockedAmount:0.000001};
  const result=await loadSaleQuotes([...holdings,{...TARGETS.USDC,amount:10,priceUsd:0.99},
    {...token,mint:'no-decimals',decimals:undefined},{...token,mint:'locked',lockedAmount:250},{...token,mint:'unpriced',priceUsd:0}],{
    concurrency:10,fetchImpl:async (url,init)=>{
      const u=new URL(url); requests.push(u); peak=Math.max(peak,++active);
      assert.equal(init.cache,'no-store'); assert.ok(init.signal);
      await new Promise(resolve=>setTimeout(resolve,2)); active--;
      return Response.json(quoteBody(u));
    },
  });
  assert.equal(peak,4); assert.equal(requests.length,7); assert.equal(result.size,7);
  assert.equal(requests[0].searchParams.get('amount'),'9007199254740992');
  assert.equal(requests[1].searchParams.get('amount'),'250000000');
  for(const u of requests) {
    assert.equal(u.origin+u.pathname,'https://api.jup.ag/swap/v1/quote');
    assert.equal(u.searchParams.get('restrictIntermediateTokens'),'true'); assert.equal(u.searchParams.get('slippageBps'),'50');
  }
  assert.equal(result.get('token0').couldSellUsd,55.148317*0.99);
  assert.ok(Math.abs(result.get('token0').impactPct-0.4673110253111677)<1e-12);
  assert.equal(decimalToAtomic('1e-7',9),100n);
  const improved=await loadSaleQuotes([token],{fetchImpl:async url=>Response.json({...quoteBody(new URL(url)),priceImpactPct:'-0.01'})});
  assert.equal(improved.get(JUP).impactPct,-1);
});

test('sale quote failures distinguish no route from unanswered without leaking upstream text', async () => {
  for(const errorCode of ['TOKEN_NOT_TRADABLE','COULD_NOT_FIND_ANY_ROUTE','NO_ROUTES_FOUND']) {
    const q=await loadSaleQuotes([token],{fetchImpl:async()=>Response.json({error:'secret upstream text',errorCode},{status:400})});
    assert.deepEqual(q.get(JUP),{status:'no_route'});
  }
  for(const fetchImpl of [
    async()=>Response.json({error:'secret upstream text'},{status:400}),
    async()=>Response.json({},{status:429}), async()=>Response.json({},{status:503}),
    async()=>new Response('bad json'), async()=>{throw new Error('secret upstream text');},
    async url=>Response.json({...quoteBody(new URL(url)),priceImpactPct:'bad'}),
    async url=>Response.json({...quoteBody(new URL(url)),inAmount:'1'}),
    async()=>new Promise(()=>{}),
  ]) {
    const q=await loadSaleQuotes([token],{fetchImpl,timeoutMs:5});
    assert.deepEqual(q.get(JUP),{status:'unanswered'});
    assert.ok(!JSON.stringify([...q]).includes('secret'));
  }
});

test('quoted sale values bypass the reserve estimate, stay below movable value, and no route counts as zero', () => {
  const h={...token,lockedAmount:50,reserveUsd:null};
  const [quoted]=prepareHoldings([h],new Map([[JUP,{status:'quoted',couldSellUsd:99,impactPct:2}]]));
  assert.equal(quoted.valueUsd,62.5); assert.equal(quoted.couldSellUsd,50); assert.equal(quoted.saleSource,'jupiter'); assert.equal(quoted.counted,true);
  const [blocked]=prepareHoldings([token],new Map([[JUP,{status:'no_route'}]]));
  assert.equal(blocked.couldSellUsd,0); assert.equal(blocked.counted,false); assert.equal(blocked.saleSource,undefined);
  assert.equal(blocked.reason,'no route to sell on Jupiter: counted as zero');
  const [fallback]=prepareHoldings([token],new Map([[JUP,{status:'unanswered'}]]));
  assert.equal(fallback.couldSellUsd,saleCap(token.amount,token.priceUsd,token.reserveUsd).couldSellUsd); assert.equal(fallback.saleSource,'pool');
  assert.deepEqual(prepareHoldings([token]),prepareHoldings([token],new Map([[JUP,{status:'unanswered'}]])));
  const [usdc]=prepareHoldings([{...TARGETS.USDC,amount:100,priceUsd:0.99,reserveUsd:1}],new Map());
  assert.equal(usdc.couldSellUsd,99);
});

test('source ranks losses on the joint worst dates, skips target, locked and uncounted tokens, and requires SOL fees', () => {
  const holdings=[{...SOL,amount:1,priceUsd:100,couldSellUsd:100,counted:true},
    {...token,couldSellUsd:200,counted:true},{...TARGETS.USDC,amount:1000,priceUsd:1,couldSellUsd:1000,counted:true}];
  const ratios=new Map([[SOL.mint,0.9],[JUP,0.2],[TARGETS.USDC.mint,0.1]]);
  const before={holdings:[{mint:SOL.mint,worstRatio:0.1},{mint:JUP,worstRatio:0.9}]};
  let result=chooseSource(holdings,TARGETS.USDC,before,ratios);
  assert.equal(result.source.mint,JUP); assert.ok(Math.abs(result.riskShare-160/1070)<1e-10);
  for(const overrides of [{lockedAmount:1},{counted:false},{couldSellUsd:0}]) {
    result=chooseSource([holdings[0],{...holdings[1],...overrides}],TARGETS.USDC,before,ratios);
    assert.equal(result.source.mint,SOL.mint);
  }
  assert.equal(chooseSource([{...holdings[0],amount:KEEP_SOL-0.001},holdings[1]],TARGETS.USDC,before,ratios).source,null);
  assert.equal(chooseSource([{...holdings[0],amount:KEEP_SOL},holdings[1]],TARGETS.USDC,before,ratios).source.mint,JUP);
  const quoted={...token,saleSource:'jupiter',couldSellUsd:50};
  assert.equal(inputForOutput(10,quoted,{priceUsd:1}),10/0.995/0.8/0.25);
  assert.equal(maxOutput(quoted,{priceUsd:1}),49.75);
});

test('source ratios in the joint worst window include missing-price fallback', () => {
  // JUP (own worst 0.8) has no prices on days 195-205 while BBB halves on day 200: the worst stretch needs JUP's stand-in.
  const h=prepareHoldings([{...token,amount:400,priceUsd:1},{mint:'b',symbol:'BBB',amount:400,priceUsd:1,reserveUsd:1e12}]);
  const jup=series(i=>i>=100&&i<120?0.8:1); for (let i=195;i<206;i++) jup.delete(dates[i]);
  applyHistory(h[0],jup); applyHistory(h[1],series(i=>i<200?1:0.5));
  const r=replay(h,series(()=>1),21,now);
  assert.equal(r.fills[r.worstIndex],true); assert.equal(r.worstWindowRatios.get(JUP),0.8);
  // A single token's stand-in ties its own real worst: the stretch with real prices is kept.
  const one=prepareHoldings([{...token,amount:400,priceUsd:1}]);
  applyHistory(one[0],new Map([...series(i=>i<250?1:0.5)].slice(182)));
  const r1=replay(one,series(()=>1),21,now);
  assert.equal(r1.fills[r1.worstIndex],false); assert.equal(r1.worstWindowRatios.get(JUP),0.5);
});

test('generic protect client forwards an atomic ceiling, renders the source and checks refreshed ceilings exactly', async () => {
  let request;
  const quote={transaction:'AQID',inputMint:JUP,inputAmountAtomic:'90000000',inputMaxAtomic:'90450000',outAmount:'20.000000'};
  const result=await fetchProtectQuote({account:SOL.mint,currency:'ARS',outAmountAtomic:'20000000',inputMint:JUP,inputDecimals:6,inputLimit:91},
    {fetchImpl:async(_,init)=>{request=JSON.parse(init.body);return Response.json(quote);}});
  assert.equal(request.inputMint,JUP); assert.equal(request.inputLimit,'91000000'); assert.equal(result.quote.inputMax,90.45);
  assert.match(formatQuoteSummary(result.quote,'USDC',{protect:{fromSymbol:'JUP'}}),/^Swaps about 90 JUP \(at most 90.45\) for 20.00 USDC/);
  assert.equal(formatProtectSource({fromSymbol:'JUP',riskShare:0.857}),'JUP caused 86% of the drop in the worst stretch.');
  assert.equal(canApproveRefreshedQuote(quote,{...quote,inputMaxAtomic:'90449999'}),true);
  assert.equal(canApproveRefreshedQuote(quote,{...quote,inputMaxAtomic:'90450001'}),false);
  assert.equal(canApproveRefreshedQuote(quote,{...quote,inputMint:SOL.mint}),false);
  await assert.rejects(fetchProtectQuote({inputMint:JUP,inputDecimals:6,inputLimit:89},{fetchImpl:async()=>Response.json(quote)}),/price moved/);
});

test('risk share includes unchecked losses and stays between zero and one when another token gains', () => {
  const sol={...SOL,amount:1,priceUsd:100,couldSellUsd:100,counted:true};
  const unknown={...token,couldSellUsd:100,counted:false};
  assert.equal(chooseSource([sol,unknown],TARGETS.USDC,{},new Map([[SOL.mint,0.5]])).riskShare,1/3);
  assert.equal(chooseSource([sol,{...unknown,counted:true}],TARGETS.USDC,{},new Map([[SOL.mint,0.5],[JUP,1.4]])).riskShare,1);
});

test('quote review identifies native SOL by mint even when another token shares its symbol', () => {
  const line=formatQuoteSummary({inputIn:90,inputMax:91,outAmount:'20.000000'},'USDC',{protect:{fromSymbol:'SOL',fromMint:JUP}});
  assert.match(line,/Swaps about 90 SOL \(at most 91\)/);
});

test('observed-only replay: real-price stretches, missing days named, drops marked, wrong late-start note gone', () => {
  // Price falls by half on day 250; days 100-101 and 300 have no price (scattered gaps, history starts on day 0).
  const prices=series(i=>i<250?1:0.5); for (const i of [100,101,300]) prices.delete(dates[i]);
  const a=assess(prices);
  const f=a.funnel;
  assert.deepEqual(f.estimated,[{mint:'a',symbol:'AAA',missingDays:3,ranges:[{from:dates[100],to:dates[101]},{from:dates[300],to:dates[300]}]}]);
  // A stretch is filled when its start or end has no price: starts 100,101,300 and ends 100,101,300 (starts 79,80,279).
  assert.equal(f.filledStretches,6);
  assert.equal(f.observed.stretches,f.windowsChecked-6);
  assert.equal(f.observed.worstIsObserved,true);
  assert.equal(f.observed.worst,f.worstStretch);
  assert.equal(f.observed.shortStretches,[...f.shortMap].filter((c,i)=>c==='1'&&f.fillMap[i]==='0').length);
  // The stand-in (the token's own worst 21 days) makes short stretches around each gap: those drops are marked.
  assert.deepEqual(f.shortDrops.map(d=>d.observed),[false,true,false,false]);
  assert.equal(f.worstWindow.start,f.observed.worstWindow.start);
  // The holding starts on the first day of the year, so the old "Before <first day>" note must not appear.
  assert.equal(a.holdings[0].historyFrom,dates[0]);
  assert.equal(formatHistoryFill(a),`No CoinGecko price for AAA on ${formatFullDate(dates[100])}, ${formatFullDate(dates[101])} and ${formatFullDate(dates[300])}, so in 6 of 344 stretches its own worst 21 days stand in.`);
  const legacy={...a,funnel:{...f,estimated:undefined}};
  assert.equal(formatHistoryFill(legacy),'Some days have no CoinGecko price for AAA, so its own worst 21 days stand in.');
  assert.equal(formatObserved(a),`${f.windowsChecked-6} of 344 stretches use real CoinGecko prices only, the worst one included. 1 of 4 drops show in real prices; the others need a stand-in.`);
  // Many missing days read as a count and a span.
  const many=series(i=>1); for (let i=40;i<50;i++) many.delete(dates[i]); for (let i=200;i<203;i++) many.delete(dates[i]);
  assert.match(formatHistoryFill(assess(many)),/^No CoinGecko price for AAA on 13 days between \d+ \w+ and \d+ \w+ 2026, so in \d+ of 344 stretches/);
});

test('when the worst stretch needs a stand-in, the real-price worst is shown beside it', () => {
  // AAA (mild fall to 0.8 in spring) has no prices on days 195-205, exactly when BBB halves on day 200.
  const a1=series(i=>i>=100&&i<120?0.8:1); for (let i=195;i<206;i++) a1.delete(dates[i]);
  const h=prepareHoldings([{mint:'a',symbol:'AAA',amount:100,priceUsd:1,reserveUsd:1e12},{mint:'b',symbol:'BBB',amount:100,priceUsd:1,reserveUsd:1e12}]);
  applyHistory(h[0],a1); applyHistory(h[1],series(i=>i<200?1:0.5));
  const a={...evaluate(h,series(()=>1),{...inputs,bill:140},1,now),inputs:{...inputs,bill:140}};
  const f=a.funnel;
  assert.equal(f.observed.worstIsObserved,false);
  assert.ok(Math.abs(f.worstStretch-130)<1e-6, String(f.worstStretch)); // 100*0.8 + 100*0.5
  assert.ok(Math.abs(f.observed.worst-150)<1e-6, String(f.observed.worst)); // 100*1 + 100*0.5
  assert.match(formatObserved(a),/^\d+ of 344 stretches use real CoinGecko prices only; the worst of those leaves ARS 150(\.00)?, ARS 10(\.00)? to spare\. The worst stretch overall uses a stand-in\. The drop shows only with a stand-in\.$/);
  assert.equal(formatChartPrices(a),formatHistoryFill(a));
});

test('chart line says every price is real only when the drawn stretch has no stand-in, and the switch turns it off', () => {
  const a=assess(series(i=>i<250?1:0.5));
  assert.equal(a.funnel.worstPathFilled,false); assert.equal(a.funnel.observed.worstIsObserved,true);
  assert.equal(formatChartPrices(a),'Every price in this stretch is a real CoinGecko price.');
  const saved=process.env.NEXT_PUBLIC_COVERED_EXTRAS;
  try { process.env.NEXT_PUBLIC_COVERED_EXTRAS='off'; assert.equal(formatChartPrices(a),''); }
  finally { if (saved===undefined) delete process.env.NEXT_PUBLIC_COVERED_EXTRAS; else process.env.NEXT_PUBLIC_COVERED_EXTRAS=saved; }
  // Old stored answers without the observed block show nothing new.
  const old={...a,funnel:{...a.funnel,observed:undefined}};
  assert.equal(formatChartPrices(old),'');
  assert.equal(formatObserved(old),'');
});

// Protect tries every eligible token, most exposed first, until one swap can be funded and raises the worst window.
{
  const { sizeProtect, rankSources, NETWORK_FEE_SOL } = await import('../lib/engine/protect.mjs');
  const usdc = { ...TARGETS.USDC, priceUsd: 1, reserveUsd: 1e9, historyUsable: true };
  // The worst window in local money (ARS 100 per USD) with each token's own drop; the swap's USDC holds its value.
  const assessWith = drops => async hs => {
    const worstStretch = 100 * hs.reduce((sum, h) => sum + h.amount * h.priceUsd * (drops[h.mint] ?? 1), 0);
    return { funnel: { worstStretch }, verdict: worstStretch >= 1040 ? 'covered' : 'short', shortBy: Math.max(0, 1040 - worstStretch), spare: Math.max(0, worstStretch - 1040) };
  };
  const wallet = solAmount => [
    { ...SOL, symbol: 'SOL', amount: solAmount, priceUsd: 150, reserveUsd: 1e9, counted: true, couldSellUsd: solAmount * 150 },
    { ...token, amount: 10, priceUsd: 1, reserveUsd: 1e9, counted: true, couldSellUsd: 10 },
  ];
  const ranks = new Map([[SOL.mint, 0.4], [JUP, 0.9]]);

  test('a wallet with 0.02005 SOL and 10 JUP gets the JUP to USDC swap for an ARS 1,040 bill, not "no swap"', async () => {
    const holdings = wallet(0.02005);
    const drops = { [SOL.mint]: 0.4, [JUP]: 0.9 };
    const before = await assessWith(drops)(holdings);
    assert.equal(before.verdict, 'short');
    // SOL above 0.02 but not above the 0.0201 SOL kept back (fees plus the network fee) cannot fund a swap: not ranked.
    assert.deepEqual(rankSources(holdings, usdc, before, ranks).map(r => r.source.symbol), ['JUP']);
    assert.equal(chooseSource(holdings, usdc, before, ranks).source.mint, JUP);
    assert.deepEqual(rankSources(wallet(KEEP_SOL + NETWORK_FEE_SOL + 0.001), usdc, before, ranks).map(r => r.source.symbol), ['SOL', 'JUP']);
    const p = await sizeProtect({ holdings, target: usdc, bill: 1040, code: 'ARS', rate: 100, before, evaluateAfter: assessWith(drops), worstWindowRatios: ranks });
    assert.equal(p.possible, true);
    assert.deepEqual([p.fromSymbol, p.fromMint, p.target], ['JUP', JUP, 'USDC']);
    assert.ok(p.after.worstStretch >= 1040 * 1.02);
    assert.ok(Number(p.outAmount) > 0 && p.inputEstimate <= 10);
    assert.equal(p.limitReason, null);
  });

  test('when the most exposed token\'s swap would not raise the worst window, Protect sizes the next token', async () => {
    const holdings = wallet(0.05);
    // In the replay, SOL falls less than USDC holds against the bill, so selling SOL lowers the worst window; JUP falls more.
    const drops = { [SOL.mint]: 0.6, [JUP]: 0.5, [usdc.mint]: 0.55 };
    const before = await assessWith(drops)(holdings);
    assert.equal(before.verdict, 'short');
    assert.deepEqual(rankSources(holdings, usdc, before, new Map([[SOL.mint, 0.1], [JUP, 0.5]])).map(r => r.source.symbol), ['SOL', 'JUP']);
    const run = d => sizeProtect({ holdings, target: usdc, bill: 1040, code: 'ARS', rate: 100, before, evaluateAfter: assessWith(d), worstWindowRatios: new Map([[SOL.mint, 0.1], [JUP, 0.5]]) });
    const p = await run(drops);
    assert.equal(p.possible, true);
    assert.equal(p.fromSymbol, 'JUP');
    assert.ok(p.after.worstStretch > before.funnel.worstStretch);
    // With no token that helps, the answer keeps the first token's reason.
    const none = await run({ ...drops, [usdc.mint]: 0.4 });
    assert.equal(none.possible, false);
    assert.equal(none.fromSymbol, 'SOL');
    assert.match(none.limitReason, /would not improve/);
  });
}
