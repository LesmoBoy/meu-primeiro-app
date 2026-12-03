// Real fuel core/geo/cache/client with synthetic fetch/SDK/browser boundaries.
// No live service, authentication, personal location or financial data.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
const root=new URL('../../',import.meta.url);
const files=['fuel-core.js','fuel-geo.js','fuel-cache.js','fuel-client.js'];
const sources=Object.fromEntries(await Promise.all(files.map(async name=>[name,await fs.readFile(new URL(name,root),'utf8')])));
const START=Date.parse('2026-11-28T12:00:00Z'),KEY='minha-rodagem-fuel-public-v1';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const json=value=>JSON.parse(JSON.stringify(value));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const flush=async()=>{for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));};
function station(n,{city='CURITIBA',name='Posto sintético '+n,price=5799000,latitude=-25.43,longitude=-49.27,status='active',fuel='gasolina-comum'}={}){
 return{id:id(n),cnpj:'99000000'+String(n).padStart(6,'0'),name,legalName:'Estabelecimento sintético '+n,brand:'Homologação',
 address:{street:'Rua sintética',number:String(n),district:'Centro',city,state:'PR',ibgeCode:null},latitude,longitude,
 coordinateSource:latitude===null?null:'Declaração sintética',coordinateConfidence:latitude===null?'unknown':'declared',
 coordinateMetadata:{srid:latitude===null?null:'EPSG:4674',accuracyMeters:null,validation:null,collectedOn:null,source:null},status,sourceId:'hml-official',
 observations:price===null?[]:[{id:id(100000+n),stationId:id(n),fuel,unit:fuel==='gnv'?'M3':'L',priceMicros:price,
 observedOn:'2026-11-27',observedAt:null,importedAt:'2026-11-28T10:00:00Z',sourceId:'hml-official',validationStatus:'validated',conditions:null}]};
}
function dataset(stations=[station(1),station(2,{price:5799001}),station(3,{price:null,latitude:null,longitude:null}),station(4,{city:'PINHAIS'}),station(5,{status:'inactive'})]){
 return{version:1,generatedAt:'2026-11-28T10:00:00Z',synthetic:true,sources:[{id:'hml-official',label:'Dados sintéticos de homologação',url:'https://sources.example.test/fuel',kind:'official',freshnessHours:168,synthetic:true,redistributionAllowed:true,licenseStatus:'synthetic'}],stations};
}
function boot({enabled=true,config={},store=new Map(),data=dataset()}={}){
 let now=START,profile='principal',handler=async()=>new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}}),nextTimer=0;
 const calls=[],timers=new Map(),storageCalls=[],document=new EventTarget();
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const storage={getItem(key){storageCalls.push(['get',key]);return store.get(key)??null;},setItem(key,value){storageCalls.push(['set',key]);if(storage.fail)throw Error('Synthetic quota');store.set(key,String(value));},removeItem(key){storageCalls.push(['remove',key]);store.delete(key);}};
 const window={document,localStorage:storage,location:{href:'https://app.example.test/meu-primeiro-app/'},navigator:{onLine:true},
  RodagemFuelConfig:{enabled,communityEnabled:false,provider:'static',staticURL:'__fuel_fixture/catalog.json',cacheTtlMs:21600000,timeoutMs:10000,maxResponseBytes:1048576,...config},
  RodagemProfiles:{assertCurrent(){if(window.stale)throw Object.assign(Error('Synthetic stale'),{code:'STALE_CONTEXT'});},current:()=>({id:profile})},
  fetch:async(url,options)=>{calls.push({url,options});return handler(url,options);}};
 const context=vm.createContext({window,URL,Date:Clock,Blob,Response,Headers,Request,AbortController,ReadableStream,TextDecoder,TextEncoder,Event,EventTarget,DOMException,
  setTimeout(fn,delay){const key=++nextTimer;timers.set(key,{fn,delay});return key;},clearTimeout:key=>timers.delete(key),console});
 for(const name of files)vm.runInContext(sources[name],context,{filename:name});
 return{window,context,store,calls,timers,storageCalls,storage,cache:window.RodagemFuelCache,client:window.RodagemFuelClient,
  setFetch(fn){handler=fn;},advance(ms){now+=ms;},expire(){for(const {fn}of [...timers.values()])fn();},
  setProfile(value){profile=value;},event(name){document.dispatchEvent(new Event(name));},
  query(input={}){return window.RodagemFuelClient.query({city:'CURITIBA',state:'PR',fuel:'gasolina-comum',...input});}};
}
const passed=[];
async function check(name,fn){await fn();passed.push(name);console.log('PASS',name);}
const rejects=(value,code)=>assert.rejects(value,e=>e.code===code);
await check('flag disabled refuses queries/cache operations before storage, network or SDK access',async()=>{
 const a=boot({enabled:false});await rejects(a.query(),'FEATURE_DISABLED');assert.throws(()=>a.cache.read(),e=>e.code==='FEATURE_DISABLED');assert.throws(()=>a.cache.write(dataset()),e=>e.code==='FEATURE_DISABLED');
 assert.equal(a.calls.length,0);assert.equal(a.storageCalls.length,0);assert.equal(a.timers.size,0);a.cache.clear();assert.deepEqual(a.storageCalls,[['remove',KEY]]);
});
await check('offline opt out returns a clear receipt and never recreates the cache',async()=>{const a=boot();a.cache.setPrivacy({offlineEnabled:false,strictExpiry:true});const result=await a.query();assert.equal(result.cacheNotice,'CACHE_DISABLED');assert.equal(result.cacheStoredAt,null);assert.equal(a.store.has(KEY),false);});
await check('cache whitelists public fields and leaves personal/auth/company bytes intact',async()=>{
 const store=new Map([['minha-rodagem-v1','synthetic-financial-bytes'],['minha-rodagem-supabase-auth-v1','synthetic-auth-bytes'],['minha-rodagem-business-v1','synthetic-company-bytes']]);
 const a=boot({store}),input=dataset();input.center={latitude:1.23456789};input.query='SYNTHETIC-SENSITIVE';input.userId='SYNTHETIC-SENSITIVE';input.stations[0].driverEmail='SYNTHETIC-SENSITIVE';input.stations[0].observations[0].authorUid='SYNTHETIC-SENSITIVE';
 assert.equal(a.cache.write(input),true);const raw=store.get(KEY);assert.ok(!raw.includes('SYNTHETIC-SENSITIVE'));assert.ok(!raw.includes('1.23456789'));assert.equal(store.get('minha-rodagem-v1'),'synthetic-financial-bytes');assert.equal(store.get('minha-rodagem-supabase-auth-v1'),'synthetic-auth-bytes');assert.equal(store.get('minha-rodagem-business-v1'),'synthetic-company-bytes');
 assert.equal(a.cache.read().dataset.stations[0].observations[0].priceMicros,5799000);assert.ok(Object.isFrozen(a.cache.read().dataset));
});
await check('clearing the public cache never clears personal financial, profile or Auth storage',async()=>{
 const store=new Map([['minha-rodagem-v1','synthetic-financial'],['minha-rodagem-perfil-v2','synthetic-profile'],['minha-rodagem-supabase-auth-v1','synthetic-auth']]);
 const a=boot({store});a.cache.write(dataset());a.cache.clear();assert.equal(store.has(KEY),false);
 assert.deepEqual([...store],[['minha-rodagem-v1','synthetic-financial'],['minha-rodagem-perfil-v2','synthetic-profile'],['minha-rodagem-supabase-auth-v1','synthetic-auth']]);
 assert.deepEqual(a.storageCalls.filter(c=>c[0]==='remove'),[['remove',KEY]]);
});
await check('cache age uses storage time while preserving effective observation dates',async()=>{
 const a=boot();a.cache.write(dataset());a.advance(21600001);const cached=a.cache.read();assert.equal(cached.expired,true);assert.equal(cached.dataset.stations[0].observations[0].observedOn,'2026-11-27');assert.equal(cached.storedAt,START);
});
await check('malformed, oversized and future-clock cache reads do not erase stored data',async()=>{
 const a=boot();for(const raw of ['{broken','x'.repeat(1048577)]){a.store.set(KEY,raw);assert.equal(a.cache.read(),null);assert.equal(a.store.get(KEY),raw);}
 a.cache.write(dataset());const value=JSON.parse(a.store.get(KEY));value.storedAt=START+600001;a.store.set(KEY,JSON.stringify(value));assert.equal(a.cache.read().expired,true);
});
await check('invalid input, quota failure and older generation preserve the last valid public cache',async()=>{
 const a=boot();a.cache.write(dataset());const before=a.store.get(KEY);
 assert.throws(()=>a.cache.write({...dataset(),version:2}));assert.equal(a.store.get(KEY),before);
 a.storage.fail=true;assert.throws(()=>a.cache.write(dataset()),e=>e.code==='CACHE_STORAGE');a.storage.fail=false;assert.equal(a.store.get(KEY),before);
 const older=dataset();older.generatedAt='2026-11-27T12:00:00Z';assert.equal(a.cache.write(older),false);assert.equal(a.store.get(KEY),before);
});
await check('structured cache beyond one MiB is rejected without replacing the previous page',async()=>{
 const a=boot();a.cache.write(dataset());const before=a.store.get(KEY),heavy=dataset([]);
 for(let n=1;n<=80;n++){const s=station(n);s.observations=[];for(let i=0;i<40;i++)s.observations.push({...station(n).observations[0],id:id(200000+n*100+i),priceMicros:5000000+i,conditions:'x'.repeat(240)});heavy.stations.push(s);}
 assert.throws(()=>a.cache.write(heavy),e=>e.code==='CACHE_LIMIT');assert.equal(a.store.get(KEY),before);
});
await check('same-origin static query filters city, term, active status and exact price order with pagination',async()=>{
 const data=dataset([station(1,{name:'Posto São José sintético',price:5799001}),station(2,{price:5799000}),station(3,{price:null,latitude:null,longitude:null}),station(4,{city:'PINHAIS'}),station(5,{status:'inactive'})]);
 const a=boot({data}),first=await a.query({limit:2});assert.deepEqual(json(first.dataset.stations.map(s=>s.id)),[id(2),id(1)]);assert.equal(first.pagination.total,3);assert.equal(first.pagination.hasMore,true);
 const second=await a.query({limit:2,offset:2});assert.deepEqual(json(second.dataset.stations.map(s=>s.id)),[id(3)]);assert.equal(second.pagination.hasMore,false);
 const term=await a.query({term:'sao jose'});assert.deepEqual(json(term.dataset.stations.map(s=>s.id)),[id(1)]);
 assert.ok(a.calls.every(c=>c.options.credentials==='omit'&&c.options.cache==='no-store'));assert.equal(a.timers.size,0);
});
await check('fuel ordering never compares litres against cubic metres or hides missing prices',async()=>{
 const a=boot({data:dataset([station(1,{price:1000000}),station(2,{fuel:'gnv',price:5799123})])});
 const answer=await a.query({fuel:'gnv'});assert.equal(answer.dataset.stations[0].id,id(2));assert.equal(answer.dataset.stations[0].observations[0].unit,'M3');assert.equal(answer.dataset.stations.length,2);
});
await check('community-only prices affect ordering only after explicit activation and never replace an official observation',async()=>{
 const catalog=dataset([station(1),station(2),station(3,{price:5900000})]);
 catalog.sources.push({...catalog.sources[0],id:'hml-community',label:'Relato comunitário sintético',kind:'community',freshnessHours:24});
 const report=(n,price)=>({...station(n).observations[0],id:id(300000+n),sourceId:'hml-community',priceMicros:price,
  observedOn:'2026-11-28',observedAt:'2026-11-28T00:00:00Z'});
 catalog.stations[1].observations=[report(2,5100000)];catalog.stations[2].observations.push(report(3,4700000));
 const disabled=boot({data:catalog});const official=await disabled.query();assert.deepEqual(json(official.dataset.stations.map(s=>s.id)),[id(1),id(3),id(2)]);
 const enabled=boot({data:catalog,config:{communityEnabled:true}});const optedIn=await enabled.query();
 assert.deepEqual(json(optedIn.dataset.stations.map(s=>s.id)),[id(2),id(1),id(3)],'a cheaper community alternative must not displace the selected official price');
 const selected=enabled.window.RodagemFuelCore.selectObservation(optedIn.dataset.stations[2],'gasolina-comum',{sources:optedIn.dataset.sources,includeCommunity:true,now:START});
 assert.equal(selected.source.kind,'official');assert.equal(selected.observation.priceMicros,5900000);assert.equal(selected.alternatives.some(x=>x.source.kind==='community'),true);
});
await check('nearby lookup labels geography through real Geo and excludes unknown coordinates only in radius mode',async()=>{
 const a=boot({data:dataset([station(1),station(2,{latitude:-25.7,longitude:-49.27}),station(3,{latitude:null,longitude:null})])});
 const near=await a.query({city:'',center:{latitude:-25.43,longitude:-49.27},radiusKm:1,sort:'distance'});assert.deepEqual(json(near.dataset.stations.map(s=>s.id)),[id(1)]);
 const manual=await a.query({sort:'name'});assert.equal(manual.dataset.stations.length,3);assert.equal(a.window.navigator.geolocation,undefined);
});
await check('invalid or unbounded searches fail before making requests',async()=>{
 const a=boot();for(const input of [{city:'',center:null},{state:'P'},{term:'x'.repeat(121)},{radiusKm:51},{center:{latitude:NaN,longitude:0}},{limit:101},{offset:5001},{sort:'economy'},{fuel:'electric'},{sort:'distance'}])await assert.rejects(a.query(input));assert.equal(a.calls.length,0);
});
await check('static source cannot escape the app scope or send credentials to another origin',async()=>{
 for(const url of ['https://other.example.test/data.json','/another-app/catalog.json','__fuel_fixture/catalog.json?token=x','__fuel_fixture/catalog.json#x']){const a=boot({config:{staticURL:url}});await rejects(a.query(),'SOURCE_DISABLED');assert.equal(a.calls.length,0);}
});
await check('response bytes are bounded before parsing and an oversized stream is cancelled',async()=>{
 const a=boot({config:{maxResponseBytes:128}});let cancelled=false;
 a.setFetch(async()=>new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array(129));},cancel(){cancelled=true;}})));
 await rejects(a.query(),'RESPONSE_LIMIT');assert.equal(cancelled,true);assert.equal(a.store.has(KEY),false);assert.equal(a.timers.size,0);
 const b=boot();let headerCancelled=false;
 b.setFetch(async()=>new Response(new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('{}'));},cancel(){headerCancelled=true;}}),{headers:{'content-length':'1048577'}}));
 await rejects(b.query(),'RESPONSE_LIMIT');assert.equal(headerCancelled,true,'a response refused by declared size must stop its body stream');
});
await check('malformed response and rate limit preserve cache, return its age and never retry automatically',async()=>{
 const a=boot();a.cache.write(dataset());const raw=a.store.get(KEY);a.advance(21600001);
 a.setFetch(async()=>new Response('{broken'));const invalid=await a.query();assert.equal(invalid.fromCache,true);assert.equal(invalid.stale,true);assert.equal(invalid.cacheExpired,true);assert.equal(invalid.errorCode,'INVALID_RESPONSE');assert.equal(invalid.cacheStoredAt,START);assert.equal(a.store.get(KEY),raw);
 a.setFetch(async()=>new Response('pause',{status:429,headers:{'retry-after':'120'}}));const limited=await a.query();assert.equal(limited.errorCode,'RATE_LIMITED');assert.equal(a.calls.length,2);assert.equal(a.timers.size,0);assert.equal(a.store.get(KEY),raw);
});
await check('offline uses only the last bounded public page without network or financial changes',async()=>{
 const a=boot();a.cache.write(dataset());a.window.navigator.onLine=false;const result=await a.query();assert.equal(result.offline,true);assert.equal(result.fromCache,true);assert.equal(result.stale,true);assert.equal(a.calls.length,0);assert.equal(result.dataset.stations.length,3);
});
await check('unlicensed source refuses publication instead of silently falling back to an old licensed cache',async()=>{
 for(const synthetic of [false,true]){
  const a=boot();a.cache.write(dataset());const raw=a.store.get(KEY),unlicensed=dataset();unlicensed.synthetic=synthetic;unlicensed.sources[0].synthetic=false;unlicensed.sources[0].redistributionAllowed=false;
  a.setFetch(async()=>new Response(JSON.stringify(unlicensed)));await rejects(a.query(),'SOURCE_DISABLED');assert.equal(a.store.get(KEY),raw);
 }
});
await check('cancel and a newer query discard late responses before cache writes',async()=>{
 const a=boot(),wait=deferred();a.setFetch(()=>wait.promise);const pending=a.query();await flush();a.client.cancel();wait.resolve(new Response(JSON.stringify(dataset())));await rejects(pending,'ABORTED');assert.equal(a.store.has(KEY),false);assert.equal(a.timers.size,0);
 const b=boot(),first=deferred();let count=0;b.setFetch(()=>++count===1?first.promise:Promise.resolve(new Response(JSON.stringify(dataset([station(7)])))));const stale=b.query();await flush();const winner=await b.query();first.resolve(new Response(JSON.stringify(dataset([station(8)]))));await rejects(stale,'ABORTED');assert.equal(winner.dataset.stations[0].id,id(7));assert.equal(b.cache.read().dataset.stations[0].id,id(7));
});
await check('profile or account context change rejects pending public responses without persisting location',async()=>{
 for(const event of ['rodagem:profile-will-change','rodagem:profile-stale','rodagem:device-data-changed','rodagem:fuel-context-change']){
  const a=boot(),wait=deferred();a.setFetch(()=>wait.promise);const pending=a.query({center:{latitude:-25.43012345,longitude:-49.27012345}});await flush();a.event(event);wait.resolve(new Response(JSON.stringify(dataset())));await rejects(pending,'ABORTED');assert.equal(a.store.has(KEY),false);
 }
 const a=boot(),wait=deferred();a.setFetch(()=>wait.promise);const pending=a.query();await flush();a.setProfile('other');wait.resolve(new Response(JSON.stringify(dataset())));await rejects(pending,'STALE_CONTEXT');assert.equal(a.store.has(KEY),false);
});
await check('timeout aborts a stalled request and uses a valid cache without scheduling retries',async()=>{
 const a=boot();a.cache.write(dataset());a.setFetch((_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true})));
 const pending=a.query();await flush();a.expire();const value=await pending;assert.equal(value.errorCode,'TIMEOUT');assert.equal(value.fromCache,true);assert.equal(a.calls.length,1);assert.equal(a.timers.size,0);
});
await check('a fresh query never claims an offline copy was stored when quota or a newer cache prevents writing',async()=>{
 const a=boot();a.cache.write(dataset());const original=a.store.get(KEY);a.advance(3600000);a.storage.fail=true;
 const quota=await a.query();assert.equal(quota.fromCache,false);assert.equal(quota.cacheNotice,'CACHE_STORAGE');assert.equal(quota.cacheStoredAt,null);assert.equal(a.store.get(KEY),original);
 const b=boot(),newer=dataset();newer.generatedAt='2026-11-28T11:00:00Z';b.cache.write(newer);const preserved=b.store.get(KEY);b.advance(3600000);
 const older=await b.query();assert.equal(older.fromCache,false);assert.equal(older.cacheStoredAt,null);assert.ok(older.cacheNotice,'the response must explain why no fresh offline copy was stored');assert.equal(b.store.get(KEY),preserved);
});
await check('public SDK connection disables persistence and retries and rounds only outbound query coordinates',async()=>{
 const a=boot({config:{provider:'supabase'}});let sdkOptions,params;
 a.window.RodagemCloudConfig={url:'https://abcdefghijklmnopqrst.supabase.co',publishableKey:'sb_publishable_synthetic_public_key'};
 a.window.supabase={createClient(_url,_key,options){sdkOptions=options;return{rpc(name,value){assert.equal(name,'fuel_search_stations');params=value;return{abortSignal:async()=>({data:{...dataset(),pagination:{offset:0,limit:50,hasMore:false,total:3}},error:null,status:200})};}};}};
 const answer=await a.query({center:{latitude:-25.430123456,longitude:-49.270123456}});assert.equal(answer.dataset.stations.length,2,'radius results exclude the station whose coordinates are unknown');
 assert.equal(sdkOptions.auth.persistSession,false);assert.equal(sdkOptions.auth.autoRefreshToken,false);assert.equal(sdkOptions.auth.detectSessionInUrl,false);assert.equal(sdkOptions.db.retry,false);
 assert.equal(params.p_latitude,-25.43);assert.equal(params.p_longitude,-49.27);assert.ok(!a.store.get(KEY).includes('-25.430123456'));assert.equal(a.storageCalls.some(c=>c[1].includes('supabase-auth')),false);
});
function remoteFixture(a,resolve){
 a.window.RodagemCloudConfig={url:'https://abcdefghijklmnopqrst.supabase.co',publishableKey:'sb_publishable_synthetic_public_key'};
 a.window.supabase={createClient(){return{rpc(name,params){assert.equal(name,'fuel_search_stations');return{abortSignal:async signal=>({data:await resolve(params,signal),error:null,status:200})};}};}};
}
await check('remote pagination exposes only bounded fields and rejects a malformed envelope before updating cache',async()=>{
 const a=boot({config:{provider:'supabase'}});remoteFixture(a,params=>({...dataset([station(7),station(8)]),pagination:{offset:params.p_offset,limit:params.p_limit,hasMore:true,total:100,authorUid:'SYNTHETIC-SENSITIVE',query:'SYNTHETIC-SENSITIVE'}}));
 const page=await a.query({offset:50,limit:2});assert.equal(page.dataset.stations.length,2);assert.deepEqual(json(page.pagination),{offset:50,limit:2,hasMore:true,total:100});assert.ok(!JSON.stringify(page).includes('SYNTHETIC-SENSITIVE'));
 const before=a.store.get(KEY);
 for(const bad of [{offset:0,limit:50,hasMore:'true'},{offset:2,limit:50,hasMore:false},{offset:0,limit:51,hasMore:false},{offset:0,limit:50,hasMore:false,total:1.1},null]){
  remoteFixture(a,()=>({...dataset([station(9)]),pagination:bad}));
  // A fresh adapter instance is created for a changed public project key.
  a.window.RodagemCloudConfig.publishableKey+='x';
  const result=await a.query();assert.equal(result.fromCache,true);assert.equal(result.errorCode,'INVALID_RESPONSE');assert.equal(a.store.get(KEY),before);
 }
});
await check('an offline remote page is explicitly a cached subset and does not apply its old network offset twice',async()=>{
 const a=boot({config:{provider:'supabase'}});remoteFixture(a,params=>({...dataset([station(7),station(8)]),pagination:{offset:params.p_offset,limit:params.p_limit,hasMore:true,total:100}}));
 await a.query({offset:50,limit:2});a.window.navigator.onLine=false;
 const answer=await a.query({offset:50,limit:2});assert.deepEqual(json(answer.dataset.stations.map(s=>s.id)),[id(7),id(8)]);
 assert.equal(answer.cachedSubset,true);assert.equal(answer.offline,true);assert.deepEqual(json(answer.pagination),{offset:0,limit:2,total:2,hasMore:false,cacheOnly:true});
 assert.equal(a.calls.length,0,'the fake SDK and offline path never use the fetch boundary');
 assert.ok(!a.store.get(KEY).includes('p_offset'));
});
await check('the pinned SDK enforces response bounds and never persists Auth or retries an oversized public RPC',async()=>{
 const vendor=await fs.readFile(new URL('vendor/supabase/supabase.js',root),'utf8');
 const sandbox={URL,Headers,Request,Response,AbortController,TextEncoder,TextDecoder,WebSocket:globalThis.WebSocket,
  setTimeout,clearTimeout,setInterval,clearInterval,fetch:()=>{throw Error('Unexpected unwrapped network');},console:{log(){},warn(){},error(){}}};
 vm.runInNewContext(vendor,sandbox,{filename:'vendor/supabase/supabase.js'});
 const a=boot({config:{provider:'supabase',maxResponseBytes:128}});let captured,cancelled=false;
 a.window.RodagemCloudConfig={url:'https://abcdefghijklmnopqrst.supabase.co',publishableKey:'sb_publishable_synthetic_public_key'};
 a.window.supabase={createClient(url,key,options){captured=sandbox.supabase.createClient(url,key,options);return captured;}};
 a.setFetch(async()=>new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array(129));},cancel(){cancelled=true;}}),{headers:{'Content-Type':'application/json'}}));
 try{await assert.rejects(a.query());assert.equal(cancelled,true);assert.equal(a.calls.length,1);assert.ok(a.calls[0].url.includes('/rest/v1/rpc/fuel_search_stations'));assert.equal(a.store.has(KEY),false);assert.equal(a.storageCalls.some(c=>c[1].includes('supabase-auth')),false);}
 finally{captured?.auth.stopAutoRefresh();}
});

const report={classification:'automated-local-real-fuel-modules-with-synthetic-fetch-and-sdk-boundaries',passed,failed:[],physicalGPS:false,liveAuthentication:false,pinnedSDKBoundedFetchProbe:true,productionOperations:0,
 executedTestSha256:createHash('sha256').update(await fs.readFile(new URL(import.meta.url))).digest('hex'),
 sourceSha256:{...Object.fromEntries(files.map(name=>[name,createHash('sha256').update(sources[name]).digest('hex')])),
  'vendor/supabase/supabase.js':createHash('sha256').update(await fs.readFile(new URL('vendor/supabase/supabase.js',root))).digest('hex')}};
await fs.writeFile(new URL('./client-cache-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log('FUEL_CLIENT_CACHE_REPORT '+JSON.stringify({passed:passed.length,failed:0,physicalGPS:false,productionOperations:0}));
