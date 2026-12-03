// Real app/profile/financial modules and Radar handoff/community modules.
// DOM, clock and public Auth boundary are simulated; no network or production.
import {boot,flush,legacy,recordKey} from '../harness.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {createHash} from 'node:crypto';

const root=new URL('../../',import.meta.url);
const files=['fuel-core.js','fuel-refuel.js','fuel-community.js'];
const source=Object.fromEntries(await Promise.all(files.map(async name=>[name,await fs.readFile(new URL(name,root),'utf8')])));
const cloudSource=await fs.readFile(new URL('cloud-client.js',root),'utf8');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const A=id(9001),B=id(9002),NOW='2026-11-13T12:00:00.000Z';
const json=value=>JSON.parse(JSON.stringify(value));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function observation({fuel='gasolina-comum',priceMicros=5799123,stationId=id(1)}={}){
 return {id:id(101),stationId,fuel,unit:fuel==='gnv'?'M3':'L',priceMicros,observedOn:'2026-11-13',observedAt:null,importedAt:NOW,sourceId:'synthetic-official',validationStatus:'validated',conditions:null};
}
function station(o=observation()){
 return {id:id(1),cnpj:'SYNTHETIC00100',officialId:'SYNTHETIC-ANP-1',name:'Posto sintético <img src=x onerror=alert(1)>',legalName:'Estabelecimento de homologação',brand:'Bandeira fictícia',
  address:{street:'Rua sintética',number:'1',district:'Centro',city:'CURITIBA',state:'PR',ibgeCode:null},latitude:-25.43,longitude:-49.27,
  coordinateSource:'Declaração sintética',coordinateConfidence:'declared',coordinateMetadata:{srid:'EPSG:4674',accuracyMeters:null,validation:null,collectedOn:null,source:null},status:'active',sourceId:'synthetic-official',observations:[o]};
}
function submitInput(extra={}){return {stationId:id(1),fuel:'gasolina-comum',unit:'L',priceMicros:5799123,observedAt:'2026-11-13T11:59:00.000Z',consent:true,...extra};}
async function setup({enabled=true,communityEnabled=false,cloud=true}={}){
 const store=new Map([[recordKey,JSON.stringify({versao:1,registros:[legacy]})],['minha-rodagem-supabase-auth-v1','synthetic-private-auth-bytes'],['minha-rodagem-business-v1','synthetic-private-company-bytes']]);
 const a=boot(store);const initial=new Map(store),calls=[];let listener,current={user:{id:A}},verifyImpl=async()=>current,callImpl=async()=>({id:id(500),reportId:id(500),status:'pending',revision:1,published:false});
 a.window.RodagemFuelConfig={enabled,communityEnabled};
 a.window.RodagemCloud={configured:()=>cloud,onAuth(fn){calls.push({method:'onAuth'});listener=fn;fn('INITIAL_SESSION',current);return()=>{};},async verifySession(){calls.push({method:'verifySession'});return verifyImpl();},async call(name,params,expectedUserId){calls.push({method:'call',name,params,expectedUserId});return callImpl(name,params,expectedUserId);}};
 for(const name of files)vm.runInContext(source[name],a.context,{filename:name});
 const api=a.window.RodagemFuelRefuel,community=a.window.RodagemFuelCommunity;
 return {...a,api,community,calls,initial,
  async prefill(o=observation()){return api.prefill({station:station(o),observation:o});},
  paid(price='5,799123',amount='20'){a.get('radar-preco-pago').value=price;a.get('radar-quantidade-paga').value=amount;},
  verify(fn){verifyImpl=fn;},rpc(fn){callImpl=fn;},auth(idValue){current=idValue?{user:{id:idValue}}:null;listener?.('SIGNED_IN',current);},
  assertUnchanged(){assert.deepEqual([...store],[...initial]);},
  async apply(confirm=true){const pending=api.applyToForm();await flush();await a.confirm(confirm);return pending;}
 };
}
async function realCloud({enabled=true,communityEnabled=true}={}){
 const a=await setup({enabled,communityEnabled}),calls=[];
 const user=idValue=>({id:idValue,email:'synthetic@example.test',user_metadata:{name:'Pessoa sintética'},app_metadata:{provider:'google',providers:['google']}});
 const state={session:{user:user(A),access_token:'synthetic-private-access',refresh_token:'synthetic-private-refresh',expires_at:1900000000},authoritative:null,rpc:async()=>({data:{id:id(600),reportId:id(600),status:'pending',revision:1,published:false},error:null})};
 let listener;
 const sdk={auth:{
  async getSession(){calls.push({method:'getSession'});return {data:{session:state.session},error:null};},
  async getUser(){calls.push({method:'getUser'});return {data:{user:state.authoritative||state.session?.user},error:null};},
  onAuthStateChange(fn){listener=fn;return {data:{subscription:{unsubscribe(){}}}};}
 },async rpc(name,params){calls.push({method:'rpc',name,params});return state.rpc(name,params);}};
 a.window.RodagemCloudConfig={url:'https://abcdefghijklmnopqrst.supabase.co',publishableKey:'sb_publishable_synthetic_public_key',providers:['google']};
 a.window.supabase={createClient(_url,_key,options){calls.push({method:'createClient',options});return sdk;}};
 a.context.queueMicrotask=queueMicrotask;a.context.AbortController=AbortController;
 vm.runInContext(cloudSource,a.context,{filename:'cloud-client.js'});
 return {...a,cloudApi:a.window.RodagemCloud,cloudCalls:calls,cloudState:state,
  changeAccount(idValue){state.session={...state.session,user:user(idValue)};listener?.('SIGNED_IN',state.session);}};
}
const passed=[];
async function check(name,run){await run();passed.push(name);console.log('PASS',name);}
const rejects=(promise,code)=>assert.rejects(promise,e=>e.code===code);

await check('disabled flags reject before mounting UI, accessing Auth or changing stored data',async()=>{
 const a=await setup({enabled:false,communityEnabled:false});const before=new Map(a.store);
 await rejects(a.prefill(),'FEATURE_DISABLED');await rejects(a.api.applyToForm(),'FEATURE_DISABLED');await rejects(a.community.submit(submitInput()),'FEATURE_DISABLED');
 await rejects(a.community.denounce({observationId:id(101),reason:'Preço sintético divergente',consent:true}),'FEATURE_DISABLED');
 assert.equal(a.get('radar-abastecimento-contexto'),null);assert.equal(a.calls.length,0);assert.deepEqual(a.store,before);
});
await check('choosing a station provides literal advisory text and preserves every financial draft and byte',async()=>{
 const a=await setup();a.fill('posto',{odometro:'1000',litros:'3,125',valor:'20,00'});const draft=a.evaluate('assinaturaFormulario($("posto"))');
 const value=await a.prefill();assert.equal(value.changedFinancialData,false);assert.equal(a.get('consumo').hidden,false);
 assert.match(a.get('radar-preco-observado').textContent,/R\$ 5,799123\/L/);assert.match(a.get('radar-preco-observado').textContent,/<img src=x/);
 assert.equal(a.get('radar-preco-observado').querySelector('img'),null);assert.equal(a.get('radar-preco-pago').value,'');assert.equal(a.get('radar-quantidade-paga').value,'');
 assert.equal(a.evaluate('assinaturaFormulario($("posto"))'),draft);a.assertUnchanged();
});
await check('handoff rejects mismatched station, incompatible fuels and GNV without litre conversion',async()=>{
 const a=await setup();const bad=observation({stationId:id(2)});await assert.rejects(a.api.prefill({station:station(),observation:bad}),e=>e.code==='STATION_MISMATCH');
 await rejects(a.prefill(observation({fuel:'gnv'})),'INCOMPATIBLE_UNIT');await rejects(a.prefill(observation({fuel:'etanol'})),'INCOMPATIBLE_UNIT');
 a.evaluate('perfilRodagem={...perfilRodagem,combustivel:"Elétrico"}');await rejects(a.prefill(),'INCOMPATIBLE_UNIT');a.assertUnchanged();
});
await check('actual paid price and quantity are mandatory and invalid entries never open confirmation',async()=>{
 const a=await setup();await a.prefill();
 for(const [price,amount]of [['','20'],['5,79',''],['0','1'],['5,1234567','1'],['5','0'],['5','1,0001'],['5','-1']]){
  a.paid(price,amount);await assert.rejects(a.api.applyToForm());assert.equal(a.get('confirmacao').open,false);a.assertUnchanged();
 }
});
await check('confirmation cancellation leaves the old form, paid input and storage unchanged',async()=>{
 const a=await setup();a.fill('posto',{litros:'3',valor:'20'});await a.prefill();a.paid();const draft=a.evaluate('assinaturaFormulario($("posto"))');
 const result=await a.apply(false);assert.equal(result,null);assert.equal(a.evaluate('assinaturaFormulario($("posto"))'),draft);assert.equal(a.get('radar-preco-pago').value,'5,799123');a.assertUnchanged();
});
await check('six-decimal price and three-decimal quantity round half up only at the final cent',async()=>{
 for(const [price,quantity,milli,cents]of [['5,799123','20',20000,11598],['5','0,001',1,1],['4,999999','0,001',1,0],['5.799123','1.001',1001,580],['5.799123','1.002',1002,581]]){
  const a=await setup();await a.prefill();a.paid(price,quantity);const result=await a.apply();
  assert.equal(result.litersMilli,milli);assert.equal(result.totalCents,cents);assert.equal(result.saved,false);
  assert.equal(a.get('posto').elements.litros.value,Math.floor(milli/1000)+','+String(milli%1000).padStart(3,'0'));
  assert.equal(a.get('posto').elements.valor.value,Math.floor(cents/100)+','+String(cents%100).padStart(2,'0'));a.assertUnchanged();
 }
});
await check('an unrelated change event never claims that a merely prefilled refuel was saved',async()=>{
 const a=await setup();await a.prefill();a.paid();const result=await a.apply();assert.equal(result.saved,false);
 assert.equal(a.records().filter(r=>r.tipo==='posto').length,0);a.document.dispatchEvent(new a.window.CustomEvent('rodagem:changed',{detail:{kind:'profile-settings'}}));
 assert.match(a.get('radar-abastecimento-status').textContent,/conclua o formulário habitual se necessário/);assert.doesNotMatch(a.get('radar-abastecimento-status').textContent,/abastecimento salvo/);
 assert.equal(a.records().filter(r=>r.tipo==='posto').length,0);a.assertUnchanged();
});
await check('a newer form edit while confirmation waits prevents replacement of that draft',async()=>{
 const a=await setup();await a.prefill();a.paid();const pending=a.api.applyToForm(),rejected=rejects(pending,'CONFLICT');await flush();a.fill('posto',{valor:'99,99'});await a.confirm();await rejected;
 assert.equal(a.get('posto').elements.valor.value,'99,99');assert.equal(a.get('posto').elements.litros.value,'');a.assertUnchanged();
});
await check('editing paid parameters or selecting another station invalidates the old confirmation',async()=>{
 for(const change of ['paid','context']){
  const a=await setup();await a.prefill();a.paid();const pending=a.api.applyToForm(),rejected=rejects(pending,'CONFLICT');await flush();
  if(change==='paid')a.get('radar-preco-pago').value='6,00';else await a.prefill(observation({priceMicros:6999000}));
  await a.confirm();await rejected;assert.equal(a.get('posto').elements.valor.value,'');a.assertUnchanged();
 }
});
await check('a financial write in another tab cancels handoff confirmation without overwriting the winner',async()=>{
 const a=await setup();await a.prefill();a.paid();const pending=a.api.applyToForm(),rejected=assert.rejects(pending,/registros mudaram/i);await flush();
 const winner=JSON.stringify({versao:1,registros:[{...legacy,ganhos:19000}]});a.store.set(recordKey,winner);await a.confirm();await rejected;
 assert.equal(a.store.get(recordKey),winner);assert.equal(a.get('posto').elements.valor.value,'');
});
await check('profile, device and account context changes clear only the transient handoff',async()=>{
 for(const name of ['rodagem:profile-will-change','rodagem:profile-stale','rodagem:device-data-changed']){
  const a=await setup();await a.prefill();a.paid();a.document.dispatchEvent(new a.window.CustomEvent(name));
  assert.equal(a.get('radar-abastecimento-contexto').hidden,true);await rejects(a.api.applyToForm(),'STALE_CONTEXT');a.assertUnchanged();
 }
 const a=await setup();await a.prefill();a.auth(B);assert.equal(a.get('radar-abastecimento-contexto').hidden,true);a.assertUnchanged();
});
await check('handoff only populates the original form and its ordinary save creates exactly one compatible record',async()=>{
 const a=await setup();await a.prefill();a.paid('5,799','20');await a.apply();assert.equal(a.records().filter(r=>r.tipo==='posto').length,0);
 a.fill('posto',{data:'2026-11-13',odometro:'1000',tanque:'cheio'});await a.submit('posto');
 const rows=a.records(),refuel=rows.find(r=>r.tipo==='posto');assert.equal(rows.length,2);assert.equal(refuel.litros,20000);assert.equal(refuel.valor,11598);assert.equal(refuel.odometro,100000);
 assert.deepEqual(Object.keys(refuel).sort(),['id','tipo','data','odometro','litros','valor','tanque'].sort());
 assert.deepEqual(json(a.evaluate('validarBackup(JSON.parse(localStorage.getItem(chave)))')),rows);
 assert.deepEqual(rows.find(r=>r.id===legacy.id),legacy);await a.submit('posto');assert.equal(a.records().length,2);
 assert.equal(a.calls.filter(c=>c.method==='verifySession'||c.method==='call').length,0);assert.equal(a.store.get('minha-rodagem-supabase-auth-v1'),a.initial.get('minha-rodagem-supabase-auth-v1'));
});
await check('dispensing a suggestion changes no financial fields and never sends a price',async()=>{
 const a=await setup();a.fill('posto',{valor:'17,50'});await a.prefill();a.paid();a.api.clear();assert.equal(a.get('radar-abastecimento-contexto').hidden,true);assert.equal(a.get('posto').elements.valor.value,'17,50');assert.equal(a.calls.filter(c=>c.method==='call').length,0);a.assertUnchanged();
});
await check('community remains disabled before Auth despite the Radar itself being enabled',async()=>{
 const a=await setup();const before=a.calls.length;await rejects(a.community.submit(submitInput()),'FEATURE_DISABLED');await rejects(a.community.denounce({observationId:id(101),reason:'Preço divergente',consent:true}),'FEATURE_DISABLED');assert.equal(a.calls.length,before);a.assertUnchanged();
});
await check('community accepts only explicitly consented price fields and refuses identity or financial payloads',async()=>{
 const a=await setup({communityEnabled:true});const before=a.calls.length;
 for(const extra of [{consent:false},{stationId:'wrong'},{unit:'M3'},{fuel:'electric'},{priceMicros:5.799},{priceMicros:0},{observedAt:''},{observedAt:'2026-11-14T11:00:00.000Z'},
  {userId:B},{driverEmail:'synthetic-private@example.test'},{companyId:id(999)},{plate:'SYNTHETIC'},{financialHistory:[legacy]}])await assert.rejects(a.community.submit(submitInput(extra)));
 assert.equal(a.calls.length,before);a.assertUnchanged();
});
await check('community verifies the account and forwards only the bounded server RPC contract',async()=>{
 const a=await setup({communityEnabled:true});a.rpc(async()=>({id:id(500),status:'pending',revision:1,authorUid:'SYNTHETIC-PRIVATE',email:'SYNTHETIC-PRIVATE',access_token:'SYNTHETIC-PRIVATE'}));
 const receipt=await a.community.submit(submitInput());const calls=a.calls.filter(c=>c.method==='verifySession'||c.method==='call');assert.equal(calls[0].method,'verifySession');assert.equal(calls[1].name,'fuel_submit_report');assert.equal(calls[1].expectedUserId,A);
 assert.deepEqual(Object.keys(calls[1].params).sort(),['p_station_id','p_fuel','p_unit','p_price_micros','p_observed_at','p_consent'].sort());assert.equal(calls[1].params.p_price_micros,5799123);
 assert.deepEqual(json(receipt),{id:id(500),status:'pending',revision:1});assert.ok(!JSON.stringify(receipt).includes('SYNTHETIC-PRIVATE'));assert.ok(Object.isFrozen(receipt));a.assertUnchanged();
});
await check('missing or rejected server session cannot reach the price report RPC',async()=>{
 const a=await setup({communityEnabled:true});a.verify(async()=>null);await rejects(a.community.submit(submitInput()),'AUTH_REQUIRED');assert.equal(a.calls.filter(c=>c.method==='call').length,0);
 a.verify(async()=>{throw Object.assign(Error('Synthetic session rejected'),{code:'AUTH_REQUIRED'});});await rejects(a.community.submit(submitInput()),'AUTH_REQUIRED');assert.equal(a.calls.filter(c=>c.method==='call').length,0);a.assertUnchanged();
});
await check('a pending contribution blocks duplicate client requests and releases the guard after failure',async()=>{
 const a=await setup({communityEnabled:true}),wait=deferred();a.rpc(()=>wait.promise);
 const pending=a.community.submit(submitInput()),rejected=rejects(pending,'RATE_LIMITED');await flush();await rejects(a.community.submit(submitInput()),'BUSY');assert.equal(a.calls.filter(c=>c.method==='call').length,1);
 wait.reject(Object.assign(Error('Synthetic throttle'),{code:'RATE_LIMITED'}));await rejected;a.rpc(async()=>({id:id(501),status:'pending',revision:1}));assert.equal((await a.community.submit(submitInput())).id,id(501));a.assertUnchanged();
});
await check('a profile switch during verified Auth cannot submit a report for the stale profile',async()=>{
 const a=await setup({communityEnabled:true}),wait=deferred();a.verify(()=>wait.promise);const pending=a.community.submit(submitInput()),rejected=assert.rejects(pending,/perfil|Recarregue/i);await flush();
 const registry={version:1,activeId:'second',profiles:[{id:'principal',name:'Principal',createdAt:0},{id:'second',name:'Segundo',createdAt:0}]};a.store.set('minha-rodagem-perfis-v1',JSON.stringify(registry));wait.resolve({user:{id:A}});await rejected;
 assert.equal(a.calls.filter(c=>c.method==='call').length,0);assert.equal(a.store.get(recordKey),a.initial.get(recordKey));
});
await check('a rejected account-switch RPC returns no receipt and preserves local history',async()=>{
 const a=await setup({communityEnabled:true});a.rpc(async()=>{throw Object.assign(Error('Synthetic account changed'),{code:'SESSION_CHANGED'});});await rejects(a.community.submit(submitInput()),'SESSION_CHANGED');a.assertUnchanged();
});
await check('denunciation requires consent and a brief reason and cannot carry personal metadata',async()=>{
 const a=await setup({communityEnabled:true});const good={observationId:id(101),reason:'Preço sintético divergente',consent:true};
 for(const extra of [{consent:false},{reason:'x'},{reason:'x'.repeat(301)},{reason:'wrong\ncontrol'},{observationId:'wrong'},{authorUid:B}])await assert.rejects(a.community.denounce({...good,...extra}));
 a.rpc(async()=>({received:true,authorUid:'SYNTHETIC-PRIVATE'}));
 const receipt=await a.community.denounce(good);assert.deepEqual(json(receipt),{received:true});const call=a.calls.find(c=>c.method==='call');assert.equal(call.name,'fuel_denounce_observation');assert.equal(call.expectedUserId,A);assert.deepEqual(Object.keys(call.params).sort(),['p_observation_id','p_reason']);a.assertUnchanged();
});
await check('the SQL report receipt is accepted without inventing identity or an unavailable revision',async()=>{
 const a=await setup({communityEnabled:true});a.rpc(async()=>({reportId:id(610),status:'flagged',published:false,authorUid:'SYNTHETIC-PRIVATE'}));
 const receipt=await a.community.submit(submitInput());assert.deepEqual(json(receipt),{id:id(610),status:'flagged',revision:null});assert.ok(!JSON.stringify(receipt).includes('SYNTHETIC-PRIVATE'));a.assertUnchanged();
});
await check('missing or malformed report receipts never become a fabricated successful contribution',async()=>{
 const a=await setup({communityEnabled:true});
 for(const response of [null,{},[],{reportId:'wrong',status:'pending',published:false},{reportId:id(611),status:'unrecognized',published:false}]){
  a.rpc(async()=>response);await rejects(a.community.submit(submitInput()),'INVALID_RESPONSE');
 }
 a.assertUnchanged();
});
await check('a missing or false denunciation receipt is not silently presented as received',async()=>{
 const a=await setup({communityEnabled:true});
 for(const response of [null,{},[],{received:false},{received:'true'}]){
  a.rpc(async()=>response);await rejects(a.community.denounce({observationId:id(101),reason:'Preço sintético divergente',consent:true}),'INVALID_RESPONSE');
 }
 a.assertUnchanged();
});
await check('real cloud wrapper opens only the two enabled fuel RPCs and overwrites caller-supplied UID',async()=>{
 const disabled=await realCloud({communityEnabled:false});await rejects(disabled.cloudApi.call('fuel_submit_report',{expected_user_id:B},A),'INVALID_DATA');assert.equal(disabled.cloudCalls.length,0);
 const a=await realCloud();await rejects(a.cloudApi.call('fuel_moderate_report',{},A),'INVALID_DATA');
 await a.cloudApi.call('fuel_submit_report',{expected_user_id:B,p_station_id:id(1)},A);
 await a.cloudApi.call('fuel_denounce_observation',{expected_user_id:B,p_observation_id:id(101)},A);
 const calls=a.cloudCalls.filter(c=>c.method==='rpc');assert.equal(calls.length,2);assert.ok(calls.every(c=>c.params.expected_user_id===A));
 assert.equal(a.cloudCalls.filter(c=>c.method==='getUser').length,2);assert.equal(a.cloudCalls.find(c=>c.method==='createClient').options.db.retry,false);a.assertUnchanged();
});
await check('real cloud community path verifies identity, sanitizes the receipt and preserves public error codes',async()=>{
 const a=await realCloud();a.cloudState.rpc=async()=>({data:{id:id(601),status:'pending',revision:2,authorUid:'SYNTHETIC-PRIVATE',refresh_token:'SYNTHETIC-PRIVATE'},error:null});
 const receipt=await a.community.submit(submitInput());assert.deepEqual(json(receipt),{id:id(601),status:'pending',revision:2});assert.ok(!JSON.stringify(receipt).includes('SYNTHETIC-PRIVATE'));
 assert.equal(a.cloudCalls.filter(c=>c.method==='getUser').length,2);assert.equal(a.cloudCalls.find(c=>c.method==='rpc').params.expected_user_id,A);
 for(const [serverCode,expected]of [['PT429','RATE_LIMITED'],['PT403','FORBIDDEN'],['42501','FORBIDDEN'],['PT400','INVALID_DATA'],['PT409','CONFLICT']]){
  a.cloudState.rpc=async()=>({data:null,error:{code:serverCode,message:'SYNTHETIC-PRIVATE-SERVER-CONTENT'}});
  await assert.rejects(a.community.submit(submitInput()),e=>e.code===expected&&!e.message.includes('SYNTHETIC-PRIVATE'));
 }
 a.assertUnchanged();
});
await check('real cloud session and profile guards reject stale fuel RPC responses after A-B-A or profile switch',async()=>{
 const mismatch=await realCloud();mismatch.cloudState.authoritative={id:B};await rejects(mismatch.community.submit(submitInput()),'SESSION_CHANGED');assert.equal(mismatch.cloudCalls.filter(c=>c.method==='rpc').length,0);
 const a=await realCloud(),wait=deferred();a.cloudApi.onAuth(()=>{});a.cloudState.rpc=()=>wait.promise;
 const pending=a.community.submit(submitInput()),rejected=rejects(pending,'SESSION_CHANGED');await flush();assert.equal(a.cloudCalls.filter(c=>c.method==='rpc').length,1);
 a.changeAccount(B);a.changeAccount(A);wait.resolve({data:{id:id(602),status:'pending',revision:1},error:null});await rejected;a.assertUnchanged();
 const b=await realCloud(),hold=deferred();b.cloudState.rpc=()=>hold.promise;const request=b.community.submit(submitInput()),profileRejected=rejects(request,'SESSION_CHANGED');await flush();
 b.store.set('minha-rodagem-perfis-v1',JSON.stringify({version:1,activeId:'second',profiles:[{id:'principal',name:'Principal',createdAt:0},{id:'second',name:'Segundo',createdAt:0}]}));
 hold.resolve({data:{id:id(603),status:'pending',revision:1},error:null});await profileRejected;assert.equal(b.store.get(recordKey),b.initial.get(recordKey));
});

const sourceSha256={};
for(const name of [...files,'app.js','profiles-core.js','experience.js','vehicle-catalog.js','cloud-client.js'])sourceSha256[name]=createHash('sha256').update(source[name]??await fs.readFile(new URL(name,root),'utf8')).digest('hex');
const report={classification:'local-real-app-and-fuel-handoff-modules-with-simulated-DOM-and-public-Auth-boundary',passed,failed:[],
 syntheticDataOnly:true,liveAuthentication:false,physicalDevice:false,networkRequests:0,productionOperations:0,
 sourceSha256,testSha256:createHash('sha256').update(await fs.readFile(new URL(import.meta.url))).digest('hex')};
await fs.writeFile(new URL('./handoff-community-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log('FUEL_HANDOFF_COMMUNITY_REPORT '+JSON.stringify({passed:passed.length,failed:0,liveAuthentication:false,productionOperations:0}));
