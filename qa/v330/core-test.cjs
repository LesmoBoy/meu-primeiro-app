'use strict';
// Pure public-data contract. All records are synthetic; no network or GPS.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'../..'),core=require('../../fuel-core.js');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',O='33333333-3333-4333-8333-333333333333';
const now=Date.parse('2026-11-28T12:00:00Z');
const clone=value=>JSON.parse(JSON.stringify(value));
const source=(id='synthetic-official',kind='official')=>({id,label:'Dados sintéticos de homologação',url:'https://example.test/fuel',kind,freshnessHours:kind==='official'?168:24,synthetic:true,redistributionAllowed:true,licenseStatus:'synthetic-fixture'});
const observation=(more={})=>({id:O,stationId:A,fuel:'gasolina-comum',unit:'L',priceMicros:5799000,observedOn:'2026-11-27',observedAt:null,importedAt:'2026-11-28T00:00:00Z',sourceId:'synthetic-official',validationStatus:'validated',conditions:null,...more});
const station=(more={})=>({id:A,cnpj:'AB.CDE.FGH/1234-56',officialId:'000045',name:'Posto sintético A',legalName:'Empresa de homologação',brand:null,address:{street:'Via sintética',number:'1',district:null,city:'CURITIBA',state:'PR',ibgeCode:null},latitude:-25.43,longitude:-49.27,coordinateSource:'Fixture explícita',coordinateConfidence:'declared',coordinateMetadata:{srid:'EPSG:4674',accuracyMeters:null,validation:'Não validada',collectedOn:'2026-11-27',source:'Fixture'},status:'active',sourceId:'synthetic-official',observations:[observation()],...more});
const dataset=(more={})=>({version:1,generatedAt:'2026-11-28T00:00:00Z',synthetic:true,sources:[source()],stations:[station()],...more});
const passed=[];function check(name,run){run();passed.push(name);console.log('PASS',name);}
const rejects=(run,code)=>assert.throws(run,error=>!code||error.code===code);

check('prices preserve three to six decimals and format units without cent truncation',()=>{
 for(const [value,expected]of [['5,799',5799000],['5.799001',5799001],['0,000001',1],['1000.000000',1000000000]])assert.equal(core.parsePrice(value),expected);
 assert.equal(core.formatPrice(5799000),'R$ 5,799/L');assert.equal(core.formatPrice(5799001),'R$ 5,799001/L');assert.equal(core.formatPrice(5799000,'M3'),'R$ 5,799/m³');
});
check('prices reject floats, scientific values, zero, overflow and excess precision',()=>{
 for(const value of [5.799,'0','-1','1e2','1.0000001','1000.000001','1,2,3','NaN','Infinity','  '])rejects(()=>core.parsePrice(value),'INVALID_PRICE');
 rejects(()=>core.formatPrice(1,'kWh'),'INCOMPATIBLE_UNIT');
});
check('CNPJ normalization preserves zeros and alphanumeric identifiers without asserting fiscal validation',()=>{
 assert.equal(core.normalizeCnpj('AB.CDE.FGH/1234-56'),'ABCDEFGH123456');assert.equal(core.normalizeCnpj('00.000.000/0001-91'),'00000000000191');
 for(const value of ['00000000000000','123',12345678901234,'AB.CDE.FGH/1234-5X','AB#CDEFGH123456'])rejects(()=>core.normalizeCnpj(value));
});
check('canonical round trip preserves official ID, price precision and explicit coordinate provenance',()=>{
 const data=core.validateDataset(dataset());assert.equal(data.stations[0].officialId,'000045');assert.equal(data.stations[0].observations[0].priceMicros,5799000);
 assert.equal(data.stations[0].coordinateMetadata.srid,'EPSG:4674');assert.equal(data.stations[0].coordinateConfidence,'declared');assert.equal(data.synthetic,true);
 assert.deepEqual(core.validateDataset(clone(data)),data);
});
check('validation does not mutate input and deeply freezes canonical results',()=>{
 const input=dataset(),before=JSON.stringify(input),data=core.validateDataset(input);assert.equal(JSON.stringify(input),before);
 for(const value of [data,data.sources,data.sources[0],data.stations[0].address,data.stations[0].observations[0],data.stations[0].coordinateMetadata])assert.equal(Object.isFrozen(value),true);
 assert.throws(()=>{data.stations[0].observations[0].priceMicros=1;},TypeError);
});
check('unknown author and financial fields never enter the public canonical data',()=>{
 const input=dataset();input.stations[0].authorUid='private-synthetic';input.stations[0].email='synthetic@example.test';input.stations[0].observations[0].plate='SYNTHETIC';
 const text=JSON.stringify(core.validateDataset(input));assert.equal(text.includes('private-synthetic'),false);assert.equal(text.includes('synthetic@example.test'),false);assert.equal(text.includes('plate'),false);
});
check('station-observation association and source references are exact',()=>{
 rejects(()=>core.validateStation(station({observations:[observation({stationId:B})]})),'STATION_MISMATCH');
 rejects(()=>core.validateDataset(dataset({stations:[station({sourceId:'missing'})]})),'UNKNOWN_SOURCE');
 rejects(()=>core.validateDataset(dataset({stations:[station({observations:[observation({sourceId:'missing'})]})]})),'UNKNOWN_SOURCE');
});
check('liquid fuels and GNV never share a comparison unit',()=>{
 for(const [fuel,unit]of Object.entries(core.UNITS))assert.equal(core.validateObservation(observation({fuel,unit})).unit,unit);
 rejects(()=>core.validateObservation(observation({fuel:'gnv',unit:'L'})),'INCOMPATIBLE_UNIT');rejects(()=>core.validateObservation(observation({unit:'M3'})),'INCOMPATIBLE_UNIT');
 rejects(()=>core.validateObservation(observation({fuel:'eletrico'})),'INCOMPATIBLE_FUEL');
});
check('missing coordinates remain null and never become municipal centroids',()=>{
 const s=core.validateStation(station({latitude:null,longitude:null,coordinateSource:null,coordinateConfidence:'unknown',coordinateMetadata:null}));
 assert.equal(s.latitude,null);assert.equal(s.longitude,null);assert.equal(s.coordinateMetadata.accuracyMeters,null);
});
check('coordinates require supported CRS, both finite axes and explicit source',()=>{
 for(const bad of [{latitude:91},{longitude:-181},{latitude:NaN},{longitude:Infinity},{longitude:null},{coordinateMetadata:{srid:'EPSG:31982'}},{coordinateSource:null},{coordinateMetadata:{srid:null}}])rejects(()=>core.validateStation(station(bad)));
 assert.equal(core.validateStation(station({coordinateMetadata:{srid:'4674'}})).coordinateMetadata.srid,'EPSG:4674');
 rejects(()=>core.validateStation(station({latitude:null,longitude:null,coordinateConfidence:'declared'})));
});
check('unvalidated accuracy is not invented and invalid accuracy is rejected',()=>{
 assert.equal(core.validateStation(station()).coordinateMetadata.accuracyMeters,null);
 for(const value of [-1,Infinity,'10'])rejects(()=>core.validateStation(station({coordinateMetadata:{srid:'EPSG:4326',accuracyMeters:value}})));
});
check('duplicates are rejected across normalized CNPJ, station IDs, observation IDs and logical rows',()=>{
 rejects(()=>core.validateDataset(dataset({stations:[station(),station({id:B,cnpj:'ABCDEFGH123456',observations:[]})]})),'DUPLICATE_STATION');
 rejects(()=>core.validateDataset(dataset({stations:[station(),station({observations:[]})]})),'DUPLICATE_STATION');
 rejects(()=>core.validateStation(station({observations:[observation(),observation()]})),'DUPLICATE_OBSERVATION');
 rejects(()=>core.validateDataset(dataset({stations:[station({observations:[observation(),observation({id:B})]})]})),'DUPLICATE_OBSERVATION');
});
check('limits bound rows and observations without silently slicing data',()=>{
 rejects(()=>core.validateDataset(dataset(),{maxStations:0}));rejects(()=>core.validateDataset(dataset(),{maxStations:200001}));
 rejects(()=>core.validateDataset(dataset({stations:[station(),station({id:B,cnpj:null,observations:[]})]}),{maxStations:1}),'FUEL_DATA_LIMIT');
 rejects(()=>core.validateDataset(dataset({stations:[station({observations:[observation(),observation({id:B,priceMicros:5800000})]})]}),{maxObservations:1}),'FUEL_DATA_LIMIT');
});
check('invalid dates and future-to-import observations fail before publication',()=>{
 for(const day of ['2026-02-29','2026-13-01','1899-12-31','2200-01-02','27/11/2026'])rejects(()=>core.validateObservation(observation({observedOn:day})));
 rejects(()=>core.validateObservation(observation({observedOn:'2026-11-29'})));rejects(()=>core.validateObservation(observation({observedAt:'2026-11-29T00:00:00Z'})));
 assert.equal(core.validateObservation(observation({observedOn:'2024-02-29',importedAt:'2026-11-28T00:00:00Z'})).observedOn,'2024-02-29');
});
check('staleness follows observation day rather than a recent import timestamp',()=>{
 const old=observation({observedOn:'2026-10-01',importedAt:'2026-11-28T00:00:00Z'});
 const state=core.observationState(old,source(),{now});assert.equal(state.state,'stale');assert.equal(state.timePrecision,'day');assert.equal(state.ageHours,null);assert.equal(state.ageDays,58);
});
check('community recency requires its real observed timestamp and respects the 24h boundary',()=>{
 const s=source('synthetic-community','community');
 const dayOnly=observation({sourceId:s.id});assert.equal(core.observationState(dayOnly,s,{now}).reason,'unknown-observation-time');
 const exact=observation({sourceId:s.id,observedAt:'2026-11-27T12:00:00Z',importedAt:'2026-11-28T12:00:00Z'});
 assert.equal(core.observationState(exact,s,{now}).state,'recent');assert.equal(core.observationState(exact,s,{now:now+1}).state,'stale');
});
check('future or unvalidated values cannot become eligible prices',()=>{
 assert.equal(core.observationState(observation(),source(),{now:Date.parse('2026-11-26T12:00:00Z')}).state,'unavailable');
 for(const status of ['pending','flagged'])assert.equal(core.selectObservation(station({observations:[observation({validationStatus:status})]}),'gasolina-comum',{sources:[source()],now}).observation,null);
 assert.equal(core.observationState({...observation(),observedOn:'invalid'},source(),{now}).state,'unavailable');
});
check('latest effective observation wins within official data, not the last imported file',()=>{
 const newer=observation({id:B,observedOn:'2026-11-27',priceMicros:6000000});
 const importedLater=observation({observedOn:'2026-11-20',importedAt:'2026-11-28T11:00:00Z',priceMicros:5000000});
 assert.equal(core.selectObservation(station({observations:[importedLater,newer]}),'gasolina-comum',{sources:[source()],now}).observation.id,B);
});
check('community remains separate and never overwrites an official observation',()=>{
 const community=source('synthetic-community','community'),newer=observation({id:B,sourceId:community.id,observedOn:'2026-11-28',observedAt:'2026-11-28T10:00:00Z',importedAt:'2026-11-28T11:00:00Z',priceMicros:4000000});
 const official=observation({observedOn:'2026-10-01'}),s=station({observations:[newer,official]});
 const chosen=core.selectObservation(s,'gasolina-comum',{sources:[source(),community],includeCommunity:true,now});
 assert.equal(chosen.observation.id,O);assert.equal(chosen.state,'stale');assert.equal(chosen.alternatives.length,1);
 assert.equal(core.selectObservation(station({observations:[newer]}),'gasolina-comum',{sources:[community],now}).observation,null);
 assert.equal(core.selectObservation(station({observations:[newer]}),'gasolina-comum',{sources:[community],includeCommunity:true,now}).observation.id,B);
});
check('equal-date conflicting prices remain ambiguous instead of choosing a cheaper source',()=>{
 const second=source('synthetic-second');
 const s=station({observations:[observation(),observation({id:B,priceMicros:4999000,sourceId:second.id})]});
 const chosen=core.selectObservation(s,'gasolina-comum',{sources:[source(),second],now});assert.equal(chosen.observation,null);assert.equal(chosen.reason,'ambiguous-price');assert.equal(chosen.alternatives.length,2);
});
check('synthetic and license flags are explicit and cannot be truthy strings',()=>{
 const real=core.validateSource({...source(),synthetic:false,redistributionAllowed:false});assert.equal(real.synthetic,false);assert.equal(real.redistributionAllowed,false);
 rejects(()=>core.validateSource({...source(),redistributionAllowed:'true'}));rejects(()=>core.validateDataset(dataset({synthetic:'true'})));
});
check('URLs and text stay data and reject active protocols, credential URLs and invalid Unicode',()=>{
 for(const url of ['javascript:alert(1)','data:text/html,x','http://example.test','https://user:password@example.test/'])rejects(()=>core.validateSource({...source(),url}));
 assert.equal(core.validateStation(station({name:'<img src=x onerror=alert(1)>'})).name,'<img src=x onerror=alert(1)>');
 rejects(()=>core.validateStation(station({name:'bad\u0000name'})));rejects(()=>core.validateStation(station({name:'bad\ud800'})));
});
check('plain-data validation never invokes getters, custom serialization or array overrides',()=>{
 let calls=0;const s=source();Object.defineProperty(s,'label',{get(){calls++;return'unsafe';}});rejects(()=>core.validateSource(s));assert.equal(calls,0);
 const a=[source()];Object.defineProperty(a,'map',{get(){calls++;throw Error('unsafe');}});rejects(()=>core.validateDataset(dataset({sources:a})));assert.equal(calls,0);
 const serial=station();serial.toJSON=()=>{calls++;throw Error('unsafe');};assert.equal(core.validateStation(serial).name,'Posto sintético A');assert.equal(calls,0);
 const sparse=new Array(1);rejects(()=>core.validateDataset(dataset({stations:sparse})));
 const polluted=JSON.parse('{"__proto__":{"admin":true}}');rejects(()=>core.validateSource(polluted));assert.equal({}.admin,undefined);
});
check('text boundaries match backend limits by Unicode character, including surrogate pairs',()=>{
 assert.equal(Array.from(core.validateStation(station({name:'😀'.repeat(180)})).name).length,180);rejects(()=>core.validateStation(station({name:'x'.repeat(181)})));
 rejects(()=>core.validateStation(station({address:{...station().address,number:'1'.repeat(31)}})));rejects(()=>core.validateSource({...source(),freshnessHours:8761}));
});
check('vehicle compatibility never invents consumption or substitutes electric and GNV units',()=>{
 assert.deepEqual(core.compatibility({categoria:'carro',combustivel:'Flex / alternado'}).fuels,['gasolina-comum','gasolina-aditivada','etanol']);
 assert.equal(core.compatibility({categoria:'carro',combustivel:'GNV'}).unit,'M3');
 for(const profile of [{categoria:'carro',combustivel:'Elétrico'},{categoria:'bicicleta',combustivel:'Gasolina'},{categoria:'carro',combustivel:'Híbrido'}])assert.equal(core.compatibility(profile).available,false);
});
check('initializing the module performs no network, GPS or device-data access',()=>{
 const sandbox={URL,module:{exports:{}}};for(const key of ['fetch','localStorage','navigator'])Object.defineProperty(sandbox,key,{get(){throw Error('Unexpected '+key);}});
 vm.runInNewContext(fs.readFileSync(path.join(root,'fuel-core.js'),'utf8'),sandbox);assert.equal(typeof sandbox.module.exports.validateDataset,'function');
});
const report={classification:'local-pure-JavaScript-synthetic-data',passed,failed:0,productionChanges:false,externalGoogleOIDC:false,physicalGPS:false,sourceSha256:createHash('sha256').update(fs.readFileSync(path.join(root,'fuel-core.js'))).digest('hex')};
fs.writeFileSync(path.join(__dirname,'core-report.json'),JSON.stringify(report,null,2)+'\n');console.log('FUEL_CORE_REPORT '+JSON.stringify({passed:passed.length,failed:0}));
