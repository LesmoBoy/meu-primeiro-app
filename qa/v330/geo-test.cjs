// Synthetic geometric fixtures. No real station, location permission or routing service.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {createHash}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const geo=require('../../fuel-geo.js');
const root=path.resolve(__dirname,'../..');
const passed=[];
const measurements={};
const station=(id,latitude,longitude,srid='EPSG:4326')=>({id,latitude,longitude,coordinateMetadata:{srid}});
const center={latitude:0,longitude:0};
const almost=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} should be within ${tolerance} of ${b}`);
const code=(fn,value)=>assert.throws(fn,error=>error.code===value);
const sha=filename=>createHash('sha256').update(fs.readFileSync(path.join(root,filename))).digest('hex');
async function check(name,fn){await fn();passed.push(name);console.log('PASS',name);}

(async()=>{
 await check('Haversine distances use metres on a mean-radius sphere, never driving distance',()=>{
  almost(geo.distanceMeters(center,station('one-degree',1,0)),111195.0802335329);
  almost(geo.distanceMeters(center,station('antipodal',0,180)),Math.PI*6371008.8);
  almost(geo.distanceMeters({latitude:1,longitude:0},station('return',0,0)),111195.0802335329);
  assert.equal(geo.distanceMeters(center,station('same',0,0)),0);
 });
 await check('the same poles and equivalent antimeridian positions have zero distance',()=>{
  for(const latitude of [-90,90]){
   assert.equal(geo.distanceMeters({latitude,longitude:0},station('pole',latitude,180)),0);
   assert.equal(geo.withinRadius([station('pole',latitude,180)],{latitude,longitude:0},0).length,1);
  }
  assert.equal(geo.distanceMeters({latitude:20,longitude:180},station('dateline',20,-180)),0);
  const nearby=geo.distanceMeters({latitude:0,longitude:179.99},station('across',0,-179.99));
  almost(nearby,2223.901604670658,1e-5);
 });
 await check('unknown, unsupported or invalid coordinates are unavailable instead of invented',()=>{
  for(const value of [station('none',null,null),station('unsupported',0,0,'EPSG:3857'),{id:'metadata-absent',latitude:0,longitude:0},
   station('too-north',91,0),station('too-east',0,181),station('nan',NaN,0),station('infinite',0,Infinity),station('text','0',0)]){
   assert.equal(geo.stationCoordinates(value),null);assert.equal(geo.distanceMeters(center,value),null);
  }
  assert.equal(geo.distanceMeters({latitude:Infinity,longitude:0},station('valid',0,0)),null);
  const sirgas=geo.stationCoordinates(station('declared',-25.4,-49.2,'EPSG:4674'));
  assert.equal(sirgas.latitude,-25.4);assert.equal(sirgas.longitude,-49.2);
  assert.equal(sirgas.approximate,true);assert.match(sirgas.notice,/aproximada.*sem transformação/);
  assert.match(geo.stationCoordinates(station('unverified',0,0)).notice,/não foram verificadas/);
 });
 await check('bounds enforce a finite zero-to-50km search with explicit antimeridian ranges',()=>{
  for(const value of [-1,50.001,Infinity,NaN,'5'])code(()=>geo.bounds(center,value),'GEO_RADIUS');
  for(const point of [null,{latitude:91,longitude:0},{latitude:0,longitude:-181}])code(()=>geo.bounds(point,5),'GEO_COORDINATES');
  const zero=geo.bounds(center,0);assert.deepEqual(zero.longitudeRanges,[[0,0]]);assert.equal(zero.south,0);assert.equal(zero.north,0);
  const wrap=geo.bounds({latitude:0,longitude:179.99},5);
  assert.equal(wrap.crossesAntimeridian,true);assert.equal(wrap.longitudeRanges.length,2);
  for(const latitude of [-90,90])assert.deepEqual(geo.bounds({latitude,longitude:70},50).longitudeRanges,[[-180,180]]);
  assert.deepEqual(geo.bounds({latitude:0,longitude:180},0).longitudeRanges,[[-180,-180],[180,180]]);
 });
 await check('bounding boxes enclose independently generated destinations near poles and the dateline',()=>{
  const rad=x=>x*Math.PI/180,deg=x=>x*180/Math.PI;
  function destination(start,bearing,distance){
   const lat=rad(start.latitude),lon=rad(start.longitude),angle=distance/6371008.8,b=rad(bearing);
   const targetLat=Math.asin(Math.sin(lat)*Math.cos(angle)+Math.cos(lat)*Math.sin(angle)*Math.cos(b));
   const targetLon=lon+Math.atan2(Math.sin(b)*Math.sin(angle)*Math.cos(lat),Math.cos(angle)-Math.sin(lat)*Math.sin(targetLat));
   return {latitude:deg(targetLat),longitude:((deg(targetLon)+540)%360)-180};
  }
  let points=0;
  for(const start of [center,{latitude:-25.4,longitude:-49.2},{latitude:89.99,longitude:179.99},{latitude:-89.99,longitude:-179.99}]){
   for(const radius of [1,50]){
    const box=geo.bounds(start,radius);
    for(let bearing=0;bearing<360;bearing+=10){
     const target=destination(start,bearing,radius*1000*.999);
     assert.ok(target.latitude>=box.south-1e-9&&target.latitude<=box.north+1e-9);
     assert.ok(box.longitudeRanges.some(([west,east])=>target.longitude>=west-1e-9&&target.longitude<=east+1e-9));points++;
    }
   }
  }
  measurements.independentBoundingDestinations=points;
 });
 await check('radius results exclude unknown/far positions and have a stable order with straight-line labels',()=>{
  const values=[station('same-b',0,.01),station('far',0,.1),station('unknown',null,null),station('same-a',0,.01),station('origin',0,0)];
  const rows=geo.withinRadius(values,center,5);
  assert.deepEqual(rows.map(row=>row.station.id),['origin','same-a','same-b']);
  assert.ok(rows.every(row=>row.distanceKind==='straight-line'&&row.approximate&&row.distanceMeters<=5000));
  assert.ok(Object.isFrozen(rows)&&rows.every(Object.isFrozen));
 });
 await check('invalid, duplicate, sparse or excessive station collections fail explicitly',()=>{
  code(()=>geo.withinRadius(null,center,5),'GEO_INPUT');
  code(()=>geo.cluster([station('same',0,0),station('same',0,0)]),'GEO_STATION');
  code(()=>geo.cluster([{id:'',latitude:0,longitude:0}]),'GEO_STATION');
  const sparse=[];sparse.length=1;code(()=>geo.cluster(sparse),'GEO_STATION');
  code(()=>geo.cluster(Array.from({length:10001},(_,i)=>station('station-'+i,0,0))),'GEO_LIMIT');
 });
 await check('clusters preserve every known station exactly once within the marker budget',()=>{
  const values=Array.from({length:1000},(_,i)=>station('s-'+String(i).padStart(4,'0'),-40+(i%100)*.6,-150+Math.floor(i/100)*30));
  values.push(station('unknown',null,null));
  const pins=geo.cluster(values,{zoom:12,maxMarkers:12});
  assert.ok(pins.length<=12);
  const ids=pins.flatMap(pin=>pin.kind==='station'?[pin.stationId]:pin.memberIds).sort();
  assert.equal(ids.length,1000);assert.equal(new Set(ids).size,1000);assert.equal(ids.includes('unknown'),false);
  assert.equal(pins.reduce((sum,pin)=>sum+pin.count,0),1000);
  for(const pin of pins)if(pin.kind==='cluster'){
   assert.equal(pin.stationId,undefined);assert.equal(pin.station,undefined);assert.equal(pin.priceMicros,undefined);
   assert.match(pin.label,/postos agrupados/);assert.ok(Object.isFrozen(pin.memberIds));
  }
  assert.deepEqual(geo.cluster([...values].reverse(),{zoom:12,maxMarkers:12}),pins);
 });
 await check('antimeridian aggregation is labelled as an aggregate rather than a fictitious station',()=>{
  const pins=geo.cluster([station('east',10,179.99),station('west',10,-179.99)],{zoom:12,maxMarkers:1});
  assert.equal(pins.length,1);assert.equal(pins[0].kind,'cluster');assert.equal(pins[0].count,2);
  assert.ok(Math.abs(pins[0].longitude)>179.9);
  assert.deepEqual(geo.cluster([station('without-coordinates',null,null)]),[]);
 });
 await check('marker and zoom options are bounded instead of silently increasing work',()=>{
  for(const options of [null,{zoom:-1},{zoom:23},{zoom:1.1},{maxMarkers:0},{maxMarkers:201},{maxMarkers:'10'}])code(()=>geo.cluster([],options),'GEO_OPTIONS');
  assert.equal(geo.cluster([station('one',0,0)],{zoom:0,maxMarkers:1}).length,1);
  assert.equal(geo.cluster([station('one',90,180)],{zoom:22,maxMarkers:200}).length,1);
 });
 await check('geographic operations preserve frozen source data and never mutate station history',()=>{
  const value=Object.freeze({...station('frozen',-25,-49),coordinateMetadata:Object.freeze({srid:'EPSG:4674'}),observations:Object.freeze([{priceMicros:5799000}])});
  const values=Object.freeze([value]),before=JSON.stringify(values);
  geo.stationCoordinates(value);geo.distanceMeters({latitude:-25,longitude:-49},value);geo.withinRadius(values,{latitude:-25,longitude:-49},5);geo.cluster(values);
  assert.equal(JSON.stringify(values),before);
 });
 await check('route increments use matching external totals and preserve zero-cost exact ties',()=>{
  const original={distanceMeters:10000,durationSeconds:1200,provider:'authorized-test-provider',profile:'driving',vehicleId:'synthetic-vehicle',contextId:'synthetic-plan',timeReference:'2026-11-28T12:00:00Z'};
  const via={...original,distanceMeters:13500,durationSeconds:1500};
  const result=geo.compareRoutes(original,via);
  assert.equal(result.additionalDistanceMeters,3500);assert.equal(result.additionalDurationSeconds,300);assert.equal(result.distanceKind,'route-incremental');
  assert.match(result.notice,/não verificou/);assert.equal(geo.compareRoutes(original,original).additionalDistanceMeters,0);
  const noTime={...original};delete noTime.durationSeconds;assert.equal(geo.compareRoutes(noTime,{...noTime,distanceMeters:13000}).additionalDurationSeconds,null);
  const before=JSON.stringify([original,via]);geo.compareRoutes(Object.freeze(original),Object.freeze(via));assert.equal(JSON.stringify([original,via]),before);
 });
 await check('route context, invalid totals and inconsistent increments cannot claim a detour',()=>{
  const original={distanceMeters:1000,durationSeconds:100,provider:'provider',profile:'driving',vehicleId:'v',contextId:'route',timeReference:'2026-11-28T12:00:00Z'};
  for(const name of ['provider','profile','vehicleId','contextId','timeReference']){
   const changed={...original,[name]:name==='timeReference'?'2026-11-28T12:00:01Z':'other'};
   code(()=>geo.compareRoutes(original,changed),'ROUTE_CONTEXT');
  }
  for(const value of [null,{...original,distanceMeters:NaN},{...original,distanceMeters:-1},{...original,timeReference:'2026-02-30T12:00:00Z'},
   {...original,durationSeconds:-1},{...original,distanceMeters:100000001}])code(()=>geo.compareRoutes(original,value),'ROUTE_INPUT');
  code(()=>geo.compareRoutes(original,{...original,distanceMeters:999}),'ROUTE_INCONSISTENT');
  code(()=>geo.compareRoutes(original,{...original,durationSeconds:99}),'ROUTE_INCONSISTENT');
 });
 await check('the public routing adapter remains disabled and performs no request',async()=>{
  assert.equal(geo.routingAdapter.enabled,false);assert.equal(geo.routingAdapter.provider,null);
  await assert.rejects(geo.routingAdapter.route(),error=>error.code==='ROUTING_DISABLED');
 });
 await check('the module initializes and works without browser, location, storage, network or timers',()=>{
  let forbidden=0;const sandbox={module:{exports:{}}};
  for(const name of ['navigator','localStorage','fetch','setTimeout','document'])Object.defineProperty(sandbox,name,{get(){forbidden++;throw Error('Unexpected browser effect');}});
  vm.runInNewContext(fs.readFileSync(path.join(root,'fuel-geo.js'),'utf8'),sandbox,{filename:'fuel-geo.js'});
  const api=sandbox.module.exports;assert.equal(api.distanceMeters(center,station('a',0,0)),0);api.cluster([station('a',0,0)]);
  assert.equal(forbidden,0);
 });
 await check('the explicit 10000-station workload keeps 200 or fewer markers without dropping members',()=>{
  // Criterion defined before measurement: <=1000ms in this Node test process;
  // no claim about mobile rendering, SQL p95 or physical Android performance.
  const values=Array.from({length:10000},(_,i)=>station('limit-'+i,-80+(i%160)*1,-179+Math.floor(i/160)*5.7));
  const start=performance.now(),pins=geo.cluster(values,{zoom:14,maxMarkers:200});
  measurements.cluster10000Ms=Number((performance.now()-start).toFixed(3));
  assert.ok(measurements.cluster10000Ms<=1000,'Local clustering exceeded the predefined 1000ms criterion');
  assert.ok(pins.length<=200);assert.equal(pins.reduce((sum,pin)=>sum+pin.count,0),10000);
 });
 const report={classification:'automated-local-pure-geography-and-disabled-routing-contract',timestampUTC:new Date().toISOString(),
  syntheticDataOnly:true,physicalGPS:false,liveRouting:false,networkRequests:0,productionChanges:false,
  passed,failed:0,measurements,performanceCriterion:{workload:10000,maxMarkers:200,localMaximumMs:1000},
  sourceSha256:{'fuel-geo.js':sha('fuel-geo.js'),'qa/v330/geo-test.cjs':sha('qa/v330/geo-test.cjs')},
  limits:['Haversine and bounding boxes are spherical approximations, not road distances.','Synthetic fixtures do not measure station coordinate accuracy, GPS or Android battery.','Route totals supplied to compareRoutes are not verified with an external provider.']};
 fs.mkdirSync(path.join(root,'qa/v330'),{recursive:true});fs.writeFileSync(path.join(root,'qa/v330/geo-report.json'),JSON.stringify(report,null,2)+'\n');
 console.log('GEO_REPORT '+JSON.stringify({passed:passed.length,failed:0,measurements}));
})().catch(error=>{console.error(error);process.exitCode=1;});
