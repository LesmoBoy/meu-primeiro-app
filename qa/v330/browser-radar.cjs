/* Real Chromium, real Radar client/cache/core/Leaflet, synthetic HTTP catalog.
 * Device permission/geolocation and the public Auth boundary are explicit fakes.
 * Run only in CI where local navigation is permitted. Never targets production.
 * No approval report is emitted by node --check; scenarios run only on execution.
 */
'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'../..');
const NOW='2026-11-28T12:00:00.000Z', NOW_MS=Date.parse(NOW);
const recordKey='minha-rodagem-v1',settingsKey='minha-rodagem-perfil-v2';
const registryKey='minha-rodagem-perfis-v1',cacheKey='minha-rodagem-fuel-public-v1';
const gpsKey='minha-rodagem-gps-preferencias-v1';
const userA='10000000-0000-4000-8000-000000000001',userB='10000000-0000-4000-8000-000000000002';
const uid=n=>'33000000-0000-4000-8000-'+String(n).padStart(12,'0');
const source={id:'hml-official',label:'Dados sintéticos de homologação',url:'https://example.test/official',kind:'official',freshnessHours:168,synthetic:true,redistributionAllowed:true,licenseStatus:'synthetic-fixture'};
const community={...source,id:'hml-community',label:'Relato comunitário sintético',kind:'community',freshnessHours:24};
function observation(n,fuel='gasolina-comum',priceMicros=5799000,extra={}){
 return {id:uid(1000+n),stationId:uid(n),fuel,unit:fuel==='gnv'?'M3':'L',priceMicros,
  observedOn:'2026-11-27',observedAt:null,importedAt:NOW,sourceId:source.id,validationStatus:'validated',conditions:null,...extra};
}
function station(n,extra={}){
 return {id:uid(n),cnpj:String(n).padStart(12,'0')+'00',name:'Posto sintético '+n,legalName:'Estabelecimento fictício '+n,brand:'Bandeira fictícia',
  address:{street:'Rua de homologação',number:String(n),district:'Centro sintético',city:'CURITIBA',state:'PR',ibgeCode:null},
  latitude:-25.43-n*0.0001,longitude:-49.27-n*0.0001,coordinateSource:'Fixture declarada',coordinateConfidence:'declared',
  coordinateMetadata:{srid:'EPSG:4674',accuracyMeters:null,validation:'Posição sintética não verificada',collectedOn:null,source:'Fixture de teste'},
  status:'active',sourceId:source.id,observations:[observation(n)],...extra};
}
function catalog(kind='normal'){
 const stations=['large','volume'].includes(kind)?Array.from({length:kind==='volume'?200:65},(_,i)=>station(i+1)):[
  station(1,{name:'Posto sintético A',observations:[observation(1,'gasolina-comum',5799000)]}),
  station(2,{name:'Posto sintético B antigo',observations:[observation(2,'gasolina-comum',5699000,{observedOn:'2026-11-01'})]}),
  station(3,{name:'Posto sintético sem preço',observations:[]}),
  station(4,{name:'Posto sintético sem coordenadas',latitude:null,longitude:null,coordinateSource:null,coordinateConfidence:'unknown',coordinateMetadata:{srid:null,accuracyMeters:null,validation:null,collectedOn:null,source:null}}),
  station(5,{name:'Posto sintético GNV',observations:[observation(5,'gnv',4555001)]}),
  station(6,{name:'Posto <img src=x onerror="window.__radarXss=1">',address:{street:'Rua <script>window.__radarXss=2</script>',number:'6',district:'Centro',city:'CURITIBA',state:'PR',ibgeCode:null}}),
  station(7,{name:'Posto sintético Etanol',observations:[observation(7,'etanol',3999123)]}),
  station(8,{name:'Posto sintético fontes distintas',observations:[observation(8,'gasolina-comum',5999000,{observedOn:'2026-11-02'}),observation(8,'gasolina-comum',4999000,{id:uid(2008),sourceId:community.id,observedOn:'2026-11-28',observedAt:'2026-11-28T10:00:00.000Z'})]})
 ];
 return {version:1,generatedAt:NOW,synthetic:true,sources:[source,community],stations};
}
const profile={versao:2,nome:'Pessoa sintética',trabalho:'apps',jornada:6,meta:20000,categoria:'moto',modelo:'Veículo de homologação',ano:2025,combustivel:'Gasolina',configurado:true};
const seed={
 [recordKey]:JSON.stringify({versao:1,registros:[{id:'day-synthetic',tipo:'dia',data:'2026-11-27',ganhos:18000,combustivel:2500,outros:500,entregas:20,horas:600,km:12000}]}),
 [settingsKey]:JSON.stringify(profile),
 [registryKey]:JSON.stringify({version:1,activeId:'principal',profiles:[{id:'principal',name:'Pessoa sintética',createdAt:0},{id:'second',name:'Outro sintético',createdAt:0}]}),
 [gpsKey]:JSON.stringify({enabled:true,mode:'eco'}),
 ['minha-rodagem-usuario-v1:second:'+recordKey]:JSON.stringify({versao:1,registros:[]})
};
const transparentPNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2xZ4AAAAASUVORK5CYII=','base64');
const report={version:'3.3.0',classification:'real-Chromium-synthetic-catalog-with-real-Radar-modules',
 financialData:'synthetic-only',catalogData:'synthetic-only',liveAuthentication:false,physicalGPS:false,
 googleOIDC:false,productionOperations:0,passed:[],errors:[],browserErrors:[],unexpectedExternalRequests:[],
 mapTiles:'intercepted synthetic image; no OSM network calls',catalogRequests:0};
let server,browser,base,origin,lastPage;
let transport={mode:'ok',kind:'normal',requests:[],held:[]};
const contexts=[];
const text=async locator=>(await locator.innerText()).replace(/\s+/g,' ').trim();
const currentRows=page=>page.locator('#radar-lista [data-radar-station]');
const records=page=>page.evaluate(key=>localStorage.getItem(key),recordKey);
const cache=page=>page.evaluate(key=>localStorage.getItem(key),cacheKey);
function resetTransport(kind='normal'){transport.mode='ok';transport.kind=kind;transport.requests=[];}
function releaseHeld(value=catalog()){
 for(const held of transport.held.splice(0))if(!held.destroyed&&!held.writableEnded){held.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});held.end(JSON.stringify(value));}
}
async function check(name,run){
 const started=Date.now(),contextStart=contexts.length;
 await run();report.passed.push(name);console.log('PASS',name);
 report.timings=report.timings||[];report.timings.push({test:name,durationMs:Date.now()-started});
 // Release each isolated browser as soon as its scenario passes, rather than
 // keeping dozens of complete PWAs and SDK instances alive during the suite.
 while(contexts.length>contextStart){
  const context=contexts.pop();
  for(const page of context.pages()){
   if(!page.isClosed())try{report.geolocationWatchRequests=(report.geolocationWatchRequests||0)+await page.evaluate(()=>window.__radarGeo?.watchCalls||0);}catch{}
  }
  await context.close();
 }
}
async function navigate(page,panel){
 await page.locator(`.main-nav [data-panel="${panel}"]`).click();
 await page.locator('#'+panel).waitFor({state:'visible'});
}
async function settled(page){await page.waitForFunction(()=>window.RodagemFuelUI&&!RodagemFuelUI.getState().busy);}
async function open(page){await page.locator('#radar-abrir').click();await page.locator('#radar').waitFor({state:'visible'});await settled(page);}
async function search(page,values={}){
 for(const[name,value]of Object.entries(values)){
  const field=page.locator('#radar-'+name);
  if(await field.evaluate(node=>node.tagName==='SELECT'))await field.selectOption(String(value));else await field.fill(String(value));
 }
 await page.locator('#radar-pesquisar').click();await settled(page);
}
async function select(page,n=1){await page.locator(`[data-radar-station="${uid(n)}"]`).click();await page.locator('#radar-detalhe').waitFor({state:'visible'});}
async function pageFixture({enabled=true,kind='normal',fuel='Gasolina'}={}){
 resetTransport(kind);
 const context=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true,locale:'pt-BR',timezoneId:'America/Sao_Paulo'});
 context.setDefaultTimeout(10000);contexts.push(context);
 const metrics={tiles:0,requests:0};
 await context.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(!['http:','https:'].includes(url.protocol))return route.continue();
  if(url.hostname==='tile.openstreetmap.org'){metrics.tiles++;return route.fulfill({status:200,contentType:'image/png',body:transparentPNG});}
  if(url.origin!==origin){report.unexpectedExternalRequests.push(url.origin+url.pathname);return route.abort();}
  return route.continue();
 });
 await context.addInitScript(({seed,origin,enabled,fuel,userA,userB})=>{
  if(location.origin!==origin)return;
  if(!localStorage.getItem('__radar_seeded')){
   for(const[k,v]of Object.entries(seed))localStorage.setItem(k,v);
   const profile=JSON.parse(localStorage.getItem('minha-rodagem-perfil-v2'));profile.combustivel=fuel;localStorage.setItem('minha-rodagem-perfil-v2',JSON.stringify(profile));
   localStorage.setItem('__radar_seeded','1');
  }
  const config=Object.freeze({enabled,communityEnabled:false,provider:'static',staticURL:new URL('__fuel_fixture/catalog.json',location.href).href,
   cacheTtlMs:21600000,maxResults:50,maxResponseBytes:1048576,timeoutMs:10000,requestTimeoutMs:10000,timeout:10000});
  Object.defineProperty(window,'RodagemFuelConfig',{configurable:false,get:()=>config,set(){}});
  const listeners=new Set(),state={session:null,calls:0};
  state.setAccount=number=>{state.session=number?{user:{id:number===1?userA:userB,email:'synthetic@example.test'},expires_at:2000000000}:null;
   for(const listener of listeners)listener(number?'SIGNED_IN':'SIGNED_OUT',state.session);};
  const cloud=Object.freeze({configured:()=>true,configurationIssue:()=>'',ready:async()=>state.session,getSession:async()=>state.session,
   onAuth(callback){listeners.add(callback);queueMicrotask(()=>callback('INITIAL_SESSION',state.session));return()=>listeners.delete(callback);},
   verifySession:async()=>state.session,async signOut(){state.setAccount(0);},async signIn(){throw Error('External sign-in is not part of this UI test');},
   async load(){state.calls++;throw Error('Unexpected financial RPC');},async save(){state.calls++;throw Error('Unexpected financial RPC');},
   async call(){state.calls++;throw Error('Unexpected authenticated RPC');},async invoke(){state.calls++;throw Error('Unexpected service invocation');}});
  window.__radarCloud=state;
  Object.defineProperty(window,'RodagemCloud',{configurable:false,get:()=>cloud,set(){}});
  const permission=new EventTarget();let permissionState='granted';Object.defineProperty(permission,'state',{get:()=>permissionState});
  const geo={calls:0,watchCalls:0,options:[],pending:[],setPermission(value){permissionState=value;permission.dispatchEvent(new Event('change'));},
   succeed(latitude=-25.43123456,longitude=-49.27123456,accuracy=10){const request=this.pending.shift();if(!request)throw Error('No synthetic location request');request.success({timestamp:Date.now(),coords:{latitude,longitude,accuracy}});},
   fail(code=1){const request=this.pending.shift();if(!request)throw Error('No synthetic location request');request.failure({code});}};
  Object.defineProperty(navigator,'permissions',{configurable:true,value:{query:async()=>permission}});
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(success,failure,options){geo.calls++;geo.options.push(options);geo.pending.push({success,failure});},watchPosition(){geo.watchCalls++;throw Error('Radar must not start continuous tracking');},clearWatch(){}}});
  window.__radarGeo=geo;
 },{seed,origin,enabled,fuel,userA,userB});
 const page=await context.newPage();lastPage=page;
 page.on('pageerror',error=>report.browserErrors.push(error.stack||error.message));
 await page.clock.install({time:new Date(NOW)});await page.goto(base);
 await page.waitForFunction(enabled=>Boolean(window.RodagemProfiles&&window.__radarGeo&&(!enabled||window.RodagemFuelCore)),enabled);
 return {context,page,metrics};
}
async function locate(page){await page.locator('#radar-localizar').click();await page.waitForFunction(()=>__radarGeo.pending.length>0);await page.evaluate(()=>__radarGeo.succeed());await page.waitForFunction(()=>RodagemFuelUI.getState().hasLocation);await settled(page);}
async function economy(page,{reference='6,000',quantity='20',consumption='10',distance='4',maintenance='0,10',operating='',other='1'}={}){
 const values={'reference-price':reference,quantity,consumption,'additional-distance':distance,maintenance,operating,'other-costs':other};
 for(const[name,value]of Object.entries(values))await page.locator('#radar-'+name).fill(value);
 await page.locator('#radar-economia-confirmar-consumo').check();await page.locator('#radar-economia-calcular').click();
 return text(page.locator('#radar-economia-resultado'));
}
(async()=>{
 if(process.env.CI!=='true')throw Error('This suite runs only in CI where loopback browser navigation is permitted. Do not bypass the workspace browser policy.');
 if(process.env.APP_URL)throw Error('Radar tests require an isolated checkout server; APP_URL must be empty.');
 server=http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname==='/meu-primeiro-app/__fuel_fixture/catalog.json'){
    transport.requests.push({method:req.method,url:url.pathname+url.search,mode:transport.mode});report.catalogRequests++;
    if(transport.mode==='hold'){transport.held.push(res);return;}
    if(['500','429'].includes(transport.mode)){res.writeHead(Number(transport.mode),{'Content-Type':'application/json','Retry-After':'60','Cache-Control':'no-store'});res.end('{"error":"synthetic-unavailable"}');return;}
    let value=catalog(transport.kind);
    if(transport.mode==='invalid')value.stations[0].observations[0].stationId=uid(99);
    if(transport.mode==='empty')value.stations=[];
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return;
   }
   if(!url.pathname.startsWith('/meu-primeiro-app/')){res.writeHead(404).end();return;}
   const relative=decodeURIComponent(url.pathname.slice('/meu-primeiro-app/'.length))||'index.html';
   const file=path.resolve(root,relative);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
   const body=await fs.readFile(file),types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
   res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(req.method==='HEAD'?undefined:body);
  }catch{res.writeHead(404).end();}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 base=`http://127.0.0.1:${server.address().port}/meu-primeiro-app/`;origin=new URL(base).origin;
 browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-crashpad-for-testing','--disable-breakpad']});report.browserVersion=browser.version();

 await check('feature flag off mounts no Radar and starts no public query or location',async()=>{
  const {page}=await pageFixture({enabled:false});
  assert.equal(await page.locator('#radar').count(),0);assert.equal(await page.locator('#radar-abrir').count(),0);
  assert.equal(transport.requests.length,0);assert.equal(await page.evaluate(()=>__radarGeo.calls),0);assert.equal(await cache(page),null);
  assert.equal(await records(page),seed[recordKey]);assert.equal(await page.evaluate(key=>localStorage.getItem(key),gpsKey),seed[gpsKey]);
 });
 await check('manual Radar search is synthetic-labelled and never starts a journey or GPS',async()=>{
  const {page}=await pageFixture();await open(page);await search(page,{city:'CURITIBA',state:'PR',fuel:'gasolina-comum'});
  assert.deepEqual(await page.evaluate(()=>{const main=document.querySelector('main#conteudo'),radar=document.querySelector('#radar'),footer=main?.querySelector(':scope > footer.app-footer');return{radarDirectChild:Boolean(main&&radar?.parentElement===main),footerDirectChild:Boolean(main&&footer?.parentElement===main),radarBeforeFooter:Boolean(radar&&footer&&(radar.compareDocumentPosition(footer)&Node.DOCUMENT_POSITION_FOLLOWING))};}),{radarDirectChild:true,footerDirectChild:true,radarBeforeFooter:true});
  assert.ok(await currentRows(page).count());assert.match(await text(page.locator('#radar')),/sintétic/i);
  assert.equal(await page.evaluate(()=>__radarGeo.calls),0);assert.equal(await page.evaluate(()=>localStorage.getItem('minha-rodagem-jornada-v2')),null);assert.equal(await records(page),seed[recordKey]);
 });
 await check('address and region text filters work without geocoding or location consent',async()=>{
  const {page}=await pageFixture();await open(page);await search(page,{term:'Posto sintético A'});
  assert.equal(await currentRows(page).count(),1);assert.match(await text(page.locator('#radar-lista')),/Posto sintético A/);assert.equal(await page.evaluate(()=>__radarGeo.calls),0);
 });
 await check('an empty municipality result keeps the original financial pages usable',async()=>{
  const {page}=await pageFixture();await open(page);await search(page,{city:'MUNICIPIO INEXISTENTE'});
  assert.equal(await currentRows(page).count(),0);assert.match(await text(page.locator('#radar')),/nenhum|sem postos|não.*encontr/i);
  await navigate(page,'historico');assert.equal(await records(page),seed[recordKey]);
 });
 await check('three and six decimal public prices remain exact instead of becoming cents',async()=>{
  const {page}=await pageFixture();await open(page);await search(page,{fuel:'gasolina-comum'});await select(page,1);
  assert.match(await text(page.locator('#radar-detalhe')),/5,799/);
  await search(page,{fuel:'etanol'});await select(page,7);assert.match(await text(page.locator('#radar-detalhe')),/3,999123/);
 });
 await check('GNV is displayed in cubic metres and never offered as a litre refuel',async()=>{
  const {page}=await pageFixture({fuel:'GNV'});await open(page);await search(page,{fuel:'gnv'});await select(page,5);
  assert.match(await text(page.locator('#radar-detalhe')),/4,555001/);assert.match(await text(page.locator('#radar-detalhe')),/m³/);
  assert.ok(await page.locator('#radar-registrar-abastecimento').isDisabled()||!await page.locator('#radar-registrar-abastecimento').isVisible());
  assert.equal(await records(page),seed[recordKey]);
 });
 await check('effective observation date and stale status are distinct from import time',async()=>{
  const {page}=await pageFixture();await open(page);await select(page,2);const content=await text(page.locator('#radar-detalhe'));
  assert.match(content,/01\/11\/2026|2026-11-01/);assert.match(content,/antig|desatualiz/i);
  assert.ok(!/observad[oa].{0,20}28\/11\/2026/i.test(content));
 });
 await check('stations without a known price remain explicitly available as establishments',async()=>{
  const {page}=await pageFixture();await open(page);await select(page,3);assert.match(await text(page.locator('#radar-detalhe')),/sem preço|preço.*indispon|não.*preço/i);assert.equal(await records(page),seed[recordKey]);
 });
 await check('unknown coordinates keep a station in the list without an invented map position',async()=>{
  const {page}=await pageFixture();await open(page);await select(page,4);assert.match(await text(page.locator('#radar-detalhe')),/coordenad|localização.*indispon/i);
  const point=await page.evaluate(id=>{const saved=RodagemFuelCache.read();const station=saved.dataset.stations.find(x=>x.id===id);if(!station)throw Error('Expected cached public station');return RodagemFuelGeo.stationCoordinates(station);},uid(4));assert.equal(point,null);
 });
 await check('synthetic establishments are never offered as real external driving destinations',async()=>{
  const {page}=await pageFixture();await open(page);await select(page,1);
  assert.equal(await page.locator('#radar-navegar').isDisabled(),true);
  assert.equal(await page.locator('#radar-navegar').getAttribute('href'),null);
  assert.match(await text(page.locator('#radar-detalhe')),/não é um destino real/);
 });
 await check('station names and addresses render literally without executable markup',async()=>{
  const {page}=await pageFixture();await open(page);await select(page,6);
  assert.match(await text(page.locator('#radar-detalhe')),/<img src=x/);assert.match(await text(page.locator('#radar-detalhe')),/<script>/);
  assert.equal(await page.evaluate(()=>window.__radarXss),undefined);assert.equal(await page.locator('#radar img[src="x"]').count(),0);
 });
 await check('opening list mode does not request map tiles; map mode uses real Leaflet',async()=>{
  const {page,metrics}=await pageFixture();await open(page);assert.equal(metrics.tiles,0);
  await page.locator('#radar-mapa-aba').click();await page.locator('#radar-mapa .leaflet-container, #radar-mapa.leaflet-container').waitFor({state:'visible'});
  await page.waitForFunction(()=>document.querySelectorAll('#radar-mapa .leaflet-marker-icon').length>0);assert.ok(metrics.tiles>0);
  assert.match(await text(page.locator('#radar-mapa')),/OpenStreetMap/);
 });
 await check('large synthetic catalogs paginate instead of loading every station into the result list',async()=>{
  const {page}=await pageFixture({kind:'large'});await open(page);await search(page,{fuel:'gasolina-comum'});
  assert.equal(await currentRows(page).count(),50);assert.equal(await page.locator('#radar-proximo').isDisabled(),false);
  await page.locator('#radar-proximo').click();await settled(page);assert.equal(await currentRows(page).count(),15);
  await page.locator('#radar-anterior').click();await settled(page);assert.equal(await currentRows(page).count(),50);
 });
 await check('price and update ordering are deterministic and retain missing price entries',async()=>{
  const {page}=await pageFixture();await open(page);await search(page,{sort:'price',fuel:'gasolina-comum'});
  assert.equal(await currentRows(page).first().getAttribute('data-radar-station'),uid(2));
  await search(page,{sort:'updated'});assert.ok((await currentRows(page).count())>=6);
  assert.ok(await page.locator(`[data-radar-station="${uid(3)}"]`).count());
 });
 await check('one explicit location fix enables radius search and labels straight-line distance',async()=>{
  const {page}=await pageFixture();await open(page);await locate(page);await search(page,{radius:'5',sort:'distance'});
  assert.match(await text(page.locator('#radar')),/linha reta/i);assert.equal(await page.evaluate(()=>__radarGeo.calls),1);assert.equal(await page.evaluate(()=>__radarGeo.watchCalls),0);
  const options=await page.evaluate(()=>__radarGeo.options[0]);assert.equal(options.enableHighAccuracy,false);
 });
 await check('denied geolocation preserves manual search, timer and consent preferences',async()=>{
  const {page}=await pageFixture();await open(page);await page.evaluate(()=>__radarGeo.setPermission('denied'));await page.locator('#radar-localizar').click();
  await page.waitForFunction(()=>/autoriz|manual/i.test(document.querySelector('#radar-localizacao-status').textContent));
  await search(page,{term:'Posto sintético A'});assert.equal(await currentRows(page).count(),1);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),gpsKey),seed[gpsKey]);assert.equal(await page.evaluate(()=>localStorage.getItem('minha-rodagem-jornada-v2')),null);
 });
 await check('cancelled and late position callbacks cannot update the Radar or public cache',async()=>{
  const {page}=await pageFixture();await open(page);const before=await cache(page);await page.locator('#radar-localizar').click();await page.waitForFunction(()=>__radarGeo.pending.length===1);
  await page.locator('#radar-cancelar-localizacao').click();await page.evaluate(()=>__radarGeo.succeed());
  assert.equal(await page.evaluate(()=>RodagemFuelUI.getState().hasLocation),false);assert.equal(await cache(page),before);
 });
 await check('revoking a granted permission back to prompt clears the one-shot location',async()=>{
  const {page}=await pageFixture();await open(page);await locate(page);await page.evaluate(()=>__radarGeo.setPermission('prompt'));
  await page.waitForFunction(()=>!RodagemFuelUI.getState().hasLocation);assert.match(await text(page.locator('#radar-localizacao-status')),/permiss|autoriz|manual|remov/i);
 });
 await check('leaving the Radar invalidates pending geolocation and precise fixes never persist',async()=>{
  const {page}=await pageFixture();await open(page);await page.locator('#radar-localizar').click();await page.waitForFunction(()=>__radarGeo.pending.length===1);
  await navigate(page,'inicio');await page.evaluate(()=>__radarGeo.succeed());
  assert.equal(await page.evaluate(()=>RodagemFuelUI.getState().hasLocation),false);
  const stored=await page.evaluate(()=>JSON.stringify({...localStorage}));assert.ok(!stored.includes('-25.43123456'));assert.ok(!stored.includes('-49.27123456'));
 });
 await check('an account change cancels a pending request without financial or community RPCs',async()=>{
  const {page}=await pageFixture();await page.evaluate(()=>__radarCloud.setAccount(1));await open(page);transport.mode='hold';
  await page.locator('#radar-pesquisar').click();await page.waitForFunction(()=>RodagemFuelUI.getState().busy);await page.evaluate(()=>__radarCloud.setAccount(2));
  releaseHeld({...catalog(),stations:[station(90,{name:'Resposta antiga proibida'})]});await settled(page);
  assert.ok(!await page.locator('#radar').textContent().then(t=>t.includes('Resposta antiga proibida')));assert.equal(await page.evaluate(()=>__radarCloud.calls),0);assert.equal(await records(page),seed[recordKey]);
 });
 await check('a profile becoming stale cancels old results instead of mixing local namespaces',async()=>{
  const {page}=await pageFixture();await open(page);transport.mode='hold';await page.locator('#radar-pesquisar').click();await page.waitForFunction(()=>RodagemFuelUI.getState().busy);
  await page.evaluate(key=>{const next=JSON.parse(localStorage.getItem(key));next.activeId='second';localStorage.setItem(key,JSON.stringify(next));window.dispatchEvent(new StorageEvent('storage',{key,newValue:JSON.stringify(next)}));},registryKey);
  releaseHeld({...catalog(),stations:[station(90,{name:'Resultado do perfil anterior'})]});
  await page.waitForFunction(()=>!RodagemFuelUI.getState().busy);assert.equal(await records(page),seed[recordKey]);assert.equal(await page.evaluate(()=>localStorage.getItem('minha-rodagem-usuario-v1:second:minha-rodagem-v1')),seed['minha-rodagem-usuario-v1:second:'+recordKey]);
 });
 await check('switching to the company area closes Radar location and stale query lifecycle',async()=>{
  const {page}=await pageFixture();await open(page);await locate(page);await navigate(page,'empresa');
  assert.equal(await page.evaluate(()=>RodagemFuelUI.getState().active),false);assert.equal(await page.evaluate(()=>RodagemFuelUI.getState().hasLocation),false);assert.equal(await records(page),seed[recordKey]);
 });
 await check('HTTP failures preserve the last valid public cache and financial records',async()=>{
  const {page}=await pageFixture();await open(page);const before=await cache(page);assert.ok(before);transport.mode='500';await search(page);
  assert.equal(await cache(page),before);assert.equal(await records(page),seed[recordKey]);
  const status=await text(page.locator('#radar-status'));
  assert.match(status,/não foi possível atualizar/i);assert.match(status,/cópia guardada em/i);
 });
 await check('rate limiting does not retry the same request automatically or erase the valid copy',async()=>{
  const {page}=await pageFixture();await open(page);const before=await cache(page);transport.mode='429';const count=transport.requests.length;await search(page);
  assert.equal(transport.requests.length-count,1);assert.equal(await cache(page),before);assert.equal(await records(page),seed[recordKey]);
 });
 await check('invalid station-price associations are rejected without replacing valid cached data',async()=>{
  const {page}=await pageFixture();await open(page);const before=await cache(page);transport.mode='invalid';await search(page);
  assert.equal(await cache(page),before);assert.equal(await records(page),seed[recordKey]);
 });
 await check('offline uses the explicitly aged public copy and marks it as unavailable to refresh',async()=>{
  const {page,context}=await pageFixture();await open(page);
  await page.evaluate(({data,now})=>RodagemFuelCache.write(data,{now}),{data:catalog(),now:NOW_MS-7*3600000});
  await context.setOffline(true);await search(page);assert.ok(await currentRows(page).count());
  assert.match(await text(page.locator('#radar-status')),/offline|sem internet|desatualiz|últim|salv/i);assert.equal(await records(page),seed[recordKey]);
  await context.setOffline(false);
 });
 await check('public fuel cache is absent from personal backup snapshots and technical profile exports',async()=>{
  const {page}=await pageFixture();await open(page);assert.ok(await cache(page));
  const snapshot=await page.evaluate(()=>RodagemSync.capture());assert.ok(!JSON.stringify(snapshot).includes('Dados sintéticos de homologação'));assert.ok(!JSON.stringify(snapshot).includes('priceMicros'));
  await navigate(page,'ajustes');const event=page.waitForEvent('download');await page.locator('#dados-aparelho-exportar').click();const downloaded=await event;
  const stream=await downloaded.createReadStream();let technical='';for await(const chunk of stream)technical+=chunk.toString('utf8');
  assert.ok(!technical.includes(cacheKey));assert.ok(!technical.includes('priceMicros'));assert.ok(!technical.includes('Dados sintéticos de homologação'));
  assert.equal(await records(page),seed[recordKey]);
 });
 await check('missing consumption and unknown road detour never produce an invented recommendation',async()=>{
  const {page}=await pageFixture();await open(page);await select(page,1);await page.locator('#radar-economia-calcular').click();
  assert.match(await text(page.locator('#radar-economia-resultado')),/informe|indispon|consumo|distância|confirm/i);
  const result=await page.evaluate(()=>RodagemFuelEconomy.recommend({referencePriceMicros:6000000,candidatePriceMicros:5799000,quantity:'20',fuel:'gasolina-comum',unit:'L',consumptionKmPerUnit:'10',additionalDistanceKm:'1',distanceKind:'straight-line',maintenancePerKm:'0',additionalCosts:'0'}));
  assert.equal(result.available,false);assert.equal(await records(page),seed[recordKey]);
 });
 await check('the UI estimates direct and operational savings from explicit actual road detour',async()=>{
  const {page}=await pageFixture();await open(page);await select(page,1);const result=await economy(page);
  assert.match(result,/0,22/);assert.match(result,/0,62/);assert.match(result,/estimad|operacional/i);assert.equal(await records(page),seed[recordKey]);
 });
 await check('the cheapest per litre is not declared best when extra travel consumes the savings',async()=>{
  const {page}=await pageFixture();await open(page);await select(page,2);const result=await economy(page,{distance:'10'});
  assert.match(result,/-|não compensa|negativ/i);assert.match(result,/1,98/);assert.equal(await records(page),seed[recordKey]);
 });
 await check('exact zero savings are distinguished from positive savings without financial writes',async()=>{
  const {page}=await pageFixture();await open(page);await select(page,1);const result=await economy(page,{reference:'5,799',distance:'0',maintenance:'0',other:'0'});
  assert.match(result,/0,00|zero|sem economia/i);assert.equal(await records(page),seed[recordKey]);
 });
 await check('gasoline and ethanol comparison requires both real consumption values',async()=>{
  const {page}=await pageFixture();await open(page);
  const result=await page.evaluate(()=>({missing:RodagemFuelEconomy.compareGasolineEthanol({gasolinePriceMicros:6000000,ethanolPriceMicros:4000000,gasolineConsumptionKmPerUnit:'10'}),valid:RodagemFuelEconomy.compareGasolineEthanol({gasolinePriceMicros:6000000,ethanolPriceMicros:4000000,gasolineConsumptionKmPerUnit:'10',ethanolConsumptionKmPerUnit:'8'})}));
  assert.equal(result.missing.available,false);assert.equal(result.valid.available,true);assert.equal(result.valid.preferred,'ethanol');assert.equal(await records(page),seed[recordKey]);
 });
 await check('register refuel only hands off advisory station and price before explicit user confirmation',async()=>{
  const {page}=await pageFixture();await open(page);await select(page,1);const before=await records(page);await page.locator('#radar-registrar-abastecimento').click();
  await page.locator('#consumo').waitFor({state:'visible'});assert.equal(await records(page),before);
  assert.match(await text(page.locator('#consumo')),/Posto sintético A|5,799/);assert.equal(await page.locator('#posto [name="odometro"]').inputValue(),'');
 });
 await check('canceling a station handoff preserves an existing unsaved refuel draft',async()=>{
  const {page}=await pageFixture();await navigate(page,'consumo');
  await page.locator('#posto [name="odometro"]').fill('22222');await page.locator('#posto [name="litros"]').fill('2,000');await page.locator('#posto [name="valor"]').fill('11,11');
  await open(page);await select(page,1);await page.locator('#radar-registrar-abastecimento').click();await page.locator('#consumo').waitFor({state:'visible'});
  assert.equal(await page.locator('#posto [name="valor"]').inputValue(),'11,11');
  await page.locator('#radar-preco-pago').fill('5,811');await page.locator('#radar-quantidade-paga').fill('10,125');await page.locator('#radar-aplicar-abastecimento').click();
  await page.locator('#confirmacao').waitFor({state:'visible'});await page.locator('#confirmacao button[value="cancelar"]').click();
  assert.equal(await page.locator('#posto [name="odometro"]').inputValue(),'22222');assert.equal(await page.locator('#posto [name="litros"]').inputValue(),'2,000');assert.equal(await page.locator('#posto [name="valor"]').inputValue(),'11,11');
  assert.equal(await records(page),seed[recordKey]);
 });
 await check('actual paid price and quantity require handoff confirmation and ordinary refuel save only once',async()=>{
  const {page}=await pageFixture();await open(page);await select(page,1);await page.locator('#radar-registrar-abastecimento').click();await page.locator('#consumo').waitFor({state:'visible'});
  await page.locator('#radar-preco-pago').fill('5,811');await page.locator('#radar-quantidade-paga').fill('10,125');await page.locator('#radar-aplicar-abastecimento').click();
  await page.locator('#confirmacao').waitFor({state:'visible'});assert.equal(await records(page),seed[recordKey]);
  await page.locator('#confirmacao button[value="confirmar"]').click();
  await page.waitForFunction(()=>document.querySelector('#posto [name="litros"]').value==='10,125'&&document.querySelector('#posto [name="valor"]').value==='58,84');
  assert.equal(Number((await page.locator('#posto [name="litros"]').inputValue()).replace(',','.')),10.125);
  assert.equal(Number((await page.locator('#posto [name="valor"]').inputValue()).replace(',','.')),58.84);
  assert.equal(await records(page),seed[recordKey]);await page.locator('#posto [name="odometro"]').fill('12000');await page.locator('#posto button[value="salvar"]').click();
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).registros.filter(x=>x.tipo==='posto').length===1,recordKey);
  const after=await records(page);const paid=JSON.parse(after).registros.find(x=>x.tipo==='posto');assert.equal(paid.litros,10125);assert.equal(paid.valor,5884);
  await page.locator('#posto [name="odometro"]').fill('12000');await page.locator('#posto [name="litros"]').fill('10,125');await page.locator('#posto [name="valor"]').fill('58,84');await page.locator('#posto button[value="salvar"]').click();
  assert.equal(await records(page),after);assert.equal(await page.evaluate(()=>__radarCloud.calls),0);
 });
 await check('community sharing stays disabled and public cache contains no account identifiers',async()=>{
  const {page}=await pageFixture();await open(page);await select(page,1);
  assert.match(await text(page.locator('#radar')),/comunit|compartilh|homologa/i);
  const cached=await cache(page);assert.ok(!cached.includes(userA));assert.ok(!cached.includes(userB));assert.ok(!cached.includes('synthetic@example.test'));
  assert.equal(await page.evaluate(()=>__radarCloud.calls),0);assert.equal(await records(page),seed[recordKey]);
 });
 await check('331 privacy opt-out and exclusive cleanup preserve financial records',async()=>{
  const {page}=await pageFixture();await open(page);assert.ok(await cache(page));const before=await records(page);
  await navigate(page,'ajustes');await page.locator('#radar-offline-enabled').uncheck();await page.locator('#radar-strict-expiry').check();await page.locator('#radar-privacy-save').click();
  await page.waitForFunction(()=>localStorage.getItem('minha-rodagem-fuel-public-v1')===null);
  await open(page);assert.ok(await currentRows(page).count());assert.equal(await cache(page),null);assert.match(await text(page.locator('#radar-status')),/offline desativado/);
  await navigate(page,'ajustes');await page.locator('#radar-cache-clear').click();assert.equal(await records(page),before);
 });
 await check('331 inconsistent inclusive operating cost blocks recommendation visibly',async()=>{
  const {page}=await pageFixture();await open(page);await select(page,1);const result=await economy(page,{operating:'0,10'});
  await page.locator('#radar-operating-includes-fuel').check();await page.locator('#radar-economia-calcular').click();
  assert.match(await text(page.locator('#radar-economia-resultado')),/inferior ao custo estimado/);assert.equal(await records(page),seed[recordKey]);
 });
 await check('service worker caches Radar code without caching map tiles, catalog responses or personal queries',async()=>{
  const {page}=await pageFixture();await open(page);await page.locator('#radar-mapa-aba').click();await page.evaluate(async()=>navigator.serviceWorker.ready);
  const cached=await page.evaluate(async()=>{
   const keys=await caches.keys();const all=[];for(const key of keys){const c=await caches.open(key);for(const request of await c.keys())all.push(request.url);}return all;
  });
  for(const name of ['fuel-core.js','fuel-client.js','fuel-cache.js','fuel-ui.js','fuel-location.js','fuel-economy.js','fuel-geo.js'])assert.ok(cached.some(url=>new URL(url).pathname.endsWith('/'+name)),name);
  assert.ok(!cached.some(url=>url.includes('tile.openstreetmap.org')||url.includes('__fuel_fixture')||url.includes('/rest/v1/')));
 });
 await check('bounded 200-station queries render 50 results within the predefined local CI p95 budget',async()=>{
  const {page}=await pageFixture({kind:'volume'});await open(page);const samples=[];
  for(const sort of ['name','price','updated','name','price']){
   const began=performance.now();await search(page,{sort,fuel:'gasolina-comum'});samples.push(performance.now()-began);
   assert.equal(await currentRows(page).count(),50);
  }
  const sorted=[...samples].sort((a,b)=>a-b),p95=sorted[Math.ceil(sorted.length*0.95)-1];
  report.performance={classification:'synthetic-local-HTTP-to-real-Chromium-render',stationsInBoundedResponse:200,visibleRows:50,samplesMs:samples,p95Ms:p95,budgetP95Ms:2500};
  assert.ok(p95<=2500,JSON.stringify(report.performance));
 });
 await check('Radar cards fit mobile and desktop, expose labels and keyboard focus, and emit no runtime error',async()=>{
  const {page}=await pageFixture();await open(page);await select(page,1);
  for(const width of [320,390,1280]){
   await page.setViewportSize({width,height:width>500?960:844});
   const size=await page.evaluate(()=>({actual:document.documentElement.scrollWidth,viewport:innerWidth}));assert.ok(size.actual<=size.viewport+1,JSON.stringify(size));
   await page.evaluate(()=>document.querySelector('#radar').scrollIntoView({block:'start',behavior:'instant'}));
   if(width===390)await page.screenshot({path:path.join(__dirname,'radar-mobile.png'),animations:'disabled'});
   if(width===1280)await page.screenshot({path:path.join(__dirname,'radar-desktop.png'),animations:'disabled'});
  }
  const controls=await page.locator('#radar input:not([type="hidden"]),#radar select').evaluateAll(nodes=>nodes.map(node=>({id:node.id,hasLabel:Boolean(node.labels?.length||node.getAttribute('aria-label')||node.getAttribute('aria-labelledby'))})));
  assert.ok(controls.every(control=>control.hasLabel),JSON.stringify(controls));
  await page.locator('#radar-city').focus();await page.keyboard.press('Tab');assert.notEqual(await page.evaluate(()=>document.activeElement.id),'radar-city');
  assert.deepEqual(report.browserErrors,[]);assert.deepEqual(report.unexpectedExternalRequests,[]);
 });
})().catch(async error=>{
 report.errors.push(error.stack||String(error));console.error(error.stack||error);process.exitCode=1;
 if(lastPage&&!lastPage.isClosed())try{
  report.failureState=await lastPage.evaluate(()=>({panel:location.hash,status:document.querySelector('#radar-status')?.textContent,locationStatus:document.querySelector('#radar-localizacao-status')?.textContent,
   state:window.RodagemFuelUI?.getState(),storageKeys:Object.keys(localStorage),refuelStatus:document.querySelector('#radar-abastecimento-status')?.textContent,
   refuelFields:Object.fromEntries(['litros','valor','odometro'].map(name=>[name,document.querySelector('#posto [name="'+name+'"]')?.value]))}));
  await lastPage.screenshot({path:path.join(__dirname,'radar-failure.png'),animations:'disabled'});
 }catch{}
}).finally(async()=>{
 releaseHeld();for(const context of contexts)await context.close();if(browser)await browser.close();
 if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 report.sourceSha256={};for(const file of ['fuel-config.js','fuel-core.js','fuel-economy.js','fuel-geo.js','fuel-location.js','fuel-cache.js','fuel-client.js','fuel-ui.js','fuel-refuel.js']){
  try{report.sourceSha256[file]=createHash('sha256').update(await fs.readFile(path.join(root,file))).digest('hex');}catch{}
 }
 await fs.writeFile(path.join(__dirname,'browser-report.json'),JSON.stringify(report,null,2)+'\n');console.log('RADAR_BROWSER_REPORT',JSON.stringify(report));
});
