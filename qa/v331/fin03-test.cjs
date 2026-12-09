'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const engine=require('../../fuel-economy.js');
const base={fuel:'gasolina-comum',unit:'L',referencePriceMicros:6000000,candidatePriceMicros:5799000,quantity:'20',consumptionKmPerUnit:'10',additionalDistanceKm:'2',distanceKind:'additional-road',operatingCostPerKm:'0.6',operatingCostIncludesFuel:true,additionalCosts:'0'};
const cases=[];
function check(name,fn){fn();cases.push(name);}
check('inclusive cost below fuel alone fails closed',()=>{const r=engine.recommend({...base,operatingCostPerKm:'0.599999'});assert.equal(r.reason,'INCONSISTENT_INCLUSIVE_COST');assert.equal(r.recommended,false);assert.equal(r.operationalSavingsCents,null);});
check('exact equality is valid and fuel is not counted twice',()=>{const r=engine.recommend(base);assert.equal(r.available,true);assert.equal(r.costs.totalAdditionalOperationalCents,120);});
check('a sub-cent discrepancy is detected before monetary rounding',()=>assert.equal(engine.recommend({...base,travelFuelPriceMicros:6000001}).reason,'INCONSISTENT_INCLUSIVE_COST'));
check('explicit travel price controls consistency',()=>assert.equal(engine.recommend({...base,travelFuelPriceMicros:5000000,operatingCostPerKm:'0.5'}).available,true));
check('zero detour does not legitimize an inconsistent declared rate',()=>assert.equal(engine.recommend({...base,additionalDistanceKm:'0',operatingCostPerKm:'0'}).reason,'INCONSISTENT_INCLUSIVE_COST'));
check('cost excluding fuel remains a separate valid component',()=>assert.equal(engine.recommend({...base,operatingCostIncludesFuel:false,operatingCostPerKm:'0.1'}).available,true));
check('GNV is checked per cubic metre without litre conversion',()=>assert.equal(engine.recommend({...base,fuel:'gnv',unit:'M3',consumptionKmPerUnit:'12',operatingCostPerKm:'0.499999'}).reason,'INCONSISTENT_INCLUSIVE_COST'));
const sourceSha256=Object.fromEntries(['fuel-economy.js','fuel-ui.js','qa/v331/fin03-test.cjs'].map(n=>[n,crypto.createHash('sha256').update(fs.readFileSync(n)).digest('hex')]));
fs.writeFileSync('qa/v331/fin03-report.json',JSON.stringify({finding:'FIN-03',classification:'automated-local-pure-engine-synthetic-only',passed:cases,failed:0,sourceSha256,browserVerified:false,productionChanged:false},null,2)+'\n');
console.log('PASS',cases.length,'FIN-03 regressions');
