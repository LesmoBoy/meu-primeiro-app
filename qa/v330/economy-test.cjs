'use strict';
// Estimates use synthetic prices/vehicle parameters. Existing ledgers are untouched.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'../..'),economy=require('../../fuel-economy.js');
const base=(more={})=>({fuel:'gasolina-comum',unit:'L',referencePriceMicros:6000000,candidatePriceMicros:5799000,quantity:'20',consumptionKmPerUnit:'10',additionalDistanceKm:'2',distanceKind:'additional-road',maintenancePerKm:'0.10',additionalCosts:'0',...more});
const passed=[];function check(name,run){run();passed.push(name);console.log('PASS',name);}
const unavailable=(input,code)=>{const value=economy.recommend(input);assert.equal(value.available,false);assert.equal(value.reason,code);assert.equal(value.recommended,false);assert.equal(value.operationalSavingsCents,null);return value;};

check('direct and operational savings count observed-price precision, fuel, wear and other costs once',()=>{
 const result=economy.recommend(base());assert.equal(result.available,true);assert.equal(result.grossSavingsCents,402);assert.equal(result.costs.additionalFuelCents,120);
 assert.equal(result.costs.maintenanceCents,20);assert.equal(result.directFinancialSavingsCents,282);assert.equal(result.operationalSavingsCents,262);assert.equal(result.classification,'saving');assert.equal(result.recommended,true);
 const toll=economy.recommend(base({additionalCosts:'1.50'}));assert.equal(toll.directFinancialSavingsCents,132);assert.equal(toll.operationalSavingsCents,112);
});
check('a cheaper unit price can lose to a closer station after the effective additional distance',()=>{
 const cheap=economy.recommend(base({candidatePriceMicros:5790000,additionalDistanceKm:'10'}));
 const close=economy.recommend(base({candidatePriceMicros:5900000,additionalDistanceKm:'0'}));
 assert.equal(cheap.grossSavingsCents,420);assert.equal(cheap.operationalSavingsCents,-280);assert.equal(cheap.recommended,false);
 assert.equal(close.operationalSavingsCents,200);assert.equal(close.recommended,true);
});
check('zero net savings is neutral instead of recommending a trip',()=>{
 const result=economy.recommend(base({candidatePriceMicros:5800000,quantity:'10',maintenancePerKm:'0.4'}));
 assert.equal(result.grossSavingsCents,200);assert.equal(result.costs.totalAdditionalOperationalCents,200);assert.equal(result.operationalSavingsCents,0);assert.equal(result.classification,'neutral');assert.equal(result.recommended,false);
});
check('negative unit-price differences and extra charges remain losses',()=>{
 const result=economy.recommend(base({candidatePriceMicros:6500000,additionalCosts:'1'}));assert.equal(result.grossSavingsCents,-1000);assert.equal(result.operationalSavingsCents,-1240);assert.equal(result.classification,'loss');
});
check('half-cent monetary boundaries round symmetrically only at the final value',()=>{
 const more={quantity:'1',additionalDistanceKm:'0',maintenancePerKm:'0'};
 assert.equal(economy.recommend(base({...more,candidatePriceMicros:5995000})).operationalSavingsCents,1);
 assert.equal(economy.recommend(base({...more,candidatePriceMicros:6005000})).operationalSavingsCents,-1);
 const tiny=economy.recommend(base({...more,candidatePriceMicros:5996000}));assert.equal(tiny.operationalSavingsCents,0);assert.equal(tiny.belowCent,true);assert.equal(tiny.recommended,false);
});
check('three and six decimal prices are not rounded to cents before multiplication',()=>{
 assert.equal(economy.recommend(base({referencePriceMicros:5800000,candidatePriceMicros:5799000,quantity:'1000',additionalDistanceKm:'0',maintenancePerKm:'0'})).grossSavingsCents,100);
 assert.equal(economy.recommend(base({referencePriceMicros:5799001,candidatePriceMicros:5799000,quantity:'1000000',additionalDistanceKm:'0',maintenancePerKm:'0'})).grossSavingsCents,100);
});
check('sub-cent components are added exactly before net monetary rounding',()=>{
 const result=economy.recommend(base({referencePriceMicros:1000000,candidatePriceMicros:990000,quantity:'1',consumptionKmPerUnit:'100',additionalDistanceKm:'0.4',maintenancePerKm:'0.01'}));
 // Gross R$0.01; fuel R$0.004 and maintenance R$0.004 leave R$0.002.
 assert.equal(result.grossSavingsCents,1);assert.equal(result.costs.additionalFuelCents,0);assert.equal(result.costs.maintenanceCents,0);assert.equal(result.operationalSavingsCents,0);
});
check('all-in operating costs already include fuel and do not count it again',()=>{
 const result=economy.recommend(base({maintenancePerKm:undefined,operatingCostPerKm:'1',operatingCostIncludesFuel:true}));
 assert.equal(result.operationalSavingsCents,202);assert.equal(result.directFinancialSavingsCents,282);assert.equal(result.costs.operatingCostCents,200);assert.equal(result.costs.fuelIncludedInOperatingCost,true);assert.equal(result.costs.totalAdditionalOperationalCents,200);
});
check('operating cost excluding fuel adds the computed fuel component once',()=>{
 const result=economy.recommend(base({maintenancePerKm:undefined,operatingCostPerKm:'1',operatingCostIncludesFuel:false}));
 assert.equal(result.operationalSavingsCents,82);assert.equal(result.costs.totalAdditionalOperationalCents,320);assert.equal(result.costs.fuelIncludedInOperatingCost,false);
});
check('ambiguous operating and maintenance costs, or unknown composition, are unavailable',()=>{
 unavailable(base({operatingCostPerKm:'1',operatingCostIncludesFuel:true}),'AMBIGUOUS_OPERATING_COST');
 unavailable(base({maintenancePerKm:undefined,operatingCostPerKm:'1'}),'OPERATING_COST_SCOPE_REQUIRED');
 unavailable(base({maintenancePerKm:undefined}),'MISSING_OPERATING_COST');
 assert.equal(economy.recommend(base({maintenancePerKm:'0'})).available,true);
});
check('missing, zero or invalid consumption is never replaced by a vehicle preset',()=>{
 unavailable(base({consumptionKmPerUnit:undefined}),'MISSING_CONSUMPTION');
 for(const value of ['0','-1','NaN','Infinity','1e3',10,'0.0000001'])unavailable(base({consumptionKmPerUnit:value}),'INVALID_CONSUMPTION');
 unavailable(base({consumptionKmPerUnit:undefined,maintenancePerKm:undefined,operatingCostPerKm:'1',operatingCostIncludesFuel:true}),'MISSING_CONSUMPTION');
});
check('straight-line distances, missing distances and unsupported route declarations are not detours',()=>{
 for(const value of ['straight-line','haversine',undefined,'road-distance'])unavailable(base({distanceKind:value}),'EFFECTIVE_DISTANCE_REQUIRED');
 for(const value of [undefined,'','-1','Infinity',2,'1.0000001'])unavailable(base({additionalDistanceKm:value}),'INVALID_ADDITIONAL_DISTANCE');
 assert.equal(economy.recommend(base({distanceKind:'route-incremental'})).available,true);
});
check('fuel units and optional vehicle compatibility lists cannot be mixed',()=>{
 unavailable(base({fuel:'gnv',unit:'L'}),'INCOMPATIBLE_UNIT');unavailable(base({unit:'M3'}),'INCOMPATIBLE_UNIT');unavailable(base({fuel:'eletrico'}),'INCOMPATIBLE_FUEL');
 unavailable(base({compatibleFuels:['diesel-s10','diesel-s500']}),'INCOMPATIBLE_FUEL');
 const gnv=economy.recommend(base({fuel:'gnv',unit:'M3',consumptionKmPerUnit:'8'}));assert.equal(gnv.available,true);assert.equal(gnv.operationalSavingsCents,232);
});
check('unknown quantity, price representations and negative extra costs fail closed',()=>{
 for(const value of ['0','-1','',undefined,'1e2',20])unavailable(base({quantity:value}),'INVALID_QUANTITY');
 for(const value of [0,-1,'6000000',NaN,Infinity,1000000001])unavailable(base({referencePriceMicros:value}),'INVALID_PRICE');
 for(const value of ['-1','not-known',Infinity,'1e3'])unavailable(base({additionalCosts:value}),'INVALID_OPERATING_COST');
});
check('an explicit travel-fuel price can replace the stated reference-price assumption',()=>{
 const result=economy.recommend(base({travelFuelPriceMicros:5000000}));assert.equal(result.costs.additionalFuelCents,100);assert.equal(result.operationalSavingsCents,282);assert.match(result.assumptions[0],/deslocamento informado/);
 const ordinary=economy.recommend(base());assert.match(ordinary.assumptions[0],/referência informado/);
});
check('time is monetized only with an explicit hourly value and remains operational',()=>{
 const costed=economy.recommend(base({additionalTimeMinutes:'30',timeValuePerHour:'10'}));assert.equal(costed.costs.timeCostCents,500);assert.equal(costed.operationalSavingsCents,-238);assert.equal(costed.directFinancialSavingsCents,282);assert.equal(costed.timeCostIncluded,true);
 const uncosted=economy.recommend(base({additionalTimeMinutes:'30'}));assert.equal(uncosted.operationalSavingsCents,262);assert.equal(uncosted.timeCostIncluded,false);assert.equal(uncosted.additionalTimeMinutes,30);
 unavailable(base({timeValuePerHour:'10'}),'INVALID_TIME_COST');unavailable(base({additionalTimeMinutes:'-1'}),'INVALID_TIME_COST');
});
check('decimal strings with comma and dot give the same exact estimate',()=>{
 const dot=economy.recommend(base({quantity:'20.5',consumptionKmPerUnit:'10.25',additionalDistanceKm:'2.25',maintenancePerKm:'0.125',additionalCosts:'1.25'}));
 const comma=economy.recommend(base({quantity:'20,5',consumptionKmPerUnit:'10,25',additionalDistanceKm:'2,25',maintenancePerKm:'0,125',additionalCosts:'1,25'}));assert.deepEqual(comma,dot);
});
check('calculating never mutates inputs and exposes JSON-safe frozen results',()=>{
 const input=base(),before=JSON.stringify(input);Object.freeze(input);const output=economy.recommend(input);assert.equal(JSON.stringify(input),before);assert.doesNotThrow(()=>JSON.stringify(output));
 assert.equal(Object.isFrozen(output),true);assert.equal(Object.isFrozen(output.costs),true);assert.equal(Object.isFrozen(output.assumptions),true);assert.throws(()=>{output.costs.additionalFuelCents=0;},TypeError);
});
check('getters and custom input classes cannot inject calculation parameters',()=>{
 let calls=0;const input=base();Object.defineProperty(input,'quantity',{get(){calls++;return'100';}});unavailable(input,'INVALID_INPUT');assert.equal(calls,0);
 const compatible=[];Object.defineProperty(compatible,'0',{get(){calls++;return'gasolina-comum';}});compatible.length=1;unavailable(base({compatibleFuels:compatible}),'INCOMPATIBLE_FUEL');assert.equal(calls,0);
 class VehicleInput{};unavailable(Object.assign(new VehicleInput(),base()),'INVALID_INPUT');
});
check('gasoline and ethanol compare real cost per distance instead of a fixed price percentage',()=>{
 const result=economy.compareGasolineEthanol({gasolinePriceMicros:5799000,ethanolPriceMicros:4099000,gasolineConsumptionKmPerUnit:'10',ethanolConsumptionKmPerUnit:'8'});
 assert.equal(result.available,true);assert.equal(result.preferred,'ethanol');assert.equal(result.gasolineCostPer100KmCents,5799);assert.equal(result.ethanolCostPer100KmCents,5124);assert.equal(result.savingsPer100KmCents,675);
 // Here ethanol costs under70% of gasoline but the much poorer measured consumption loses.
 const not70=economy.compareGasolineEthanol({gasolinePriceMicros:6000000,ethanolPriceMicros:4000000,gasolineConsumptionKmPerUnit:'15',ethanolConsumptionKmPerUnit:'8'});assert.equal(not70.preferred,'gasoline');
});
check('equal per-distance costs remain equal even when the per-litre prices differ',()=>{
 const result=economy.compareGasolineEthanol({gasolinePriceMicros:6000000,ethanolPriceMicros:4000000,gasolineConsumptionKmPerUnit:'12',ethanolConsumptionKmPerUnit:'8'});assert.equal(result.preferred,'equal');assert.equal(result.savingsPer100KmCents,0);
});
check('flex comparison needs separate real consumption for both fuels and liquid units',()=>{
 const input={gasolinePriceMicros:6000000,ethanolPriceMicros:4000000,gasolineConsumptionKmPerUnit:'12',ethanolConsumptionKmPerUnit:'8'};
 for(const field of ['gasolineConsumptionKmPerUnit','ethanolConsumptionKmPerUnit']){
  assert.equal(economy.compareGasolineEthanol({...input,[field]:undefined}).reason,'MISSING_CONSUMPTION');assert.equal(economy.compareGasolineEthanol({...input,[field]:'0'}).reason,'INVALID_CONSUMPTION');
 }
 assert.equal(economy.compareGasolineEthanol({...input,unit:'M3'}).reason,'INCOMPATIBLE_UNIT');
});
check('bounded extremes stay finite and deterministic without silent input rounding',()=>{
 const output=economy.recommend(base({quantity:'1000000',referencePriceMicros:1000000000,candidatePriceMicros:1,additionalDistanceKm:'100000',consumptionKmPerUnit:'0.000001',maintenancePerKm:'1000000',additionalCosts:'1000000000'}));
 assert.equal(output.available,false);assert.equal(output.reason,'RESULT_OUT_OF_RANGE');
 unavailable(base({quantity:'1000001'}),'INVALID_QUANTITY');unavailable(base({maintenancePerKm:'1000001'}),'INVALID_OPERATING_COST');
});
check('ten thousand deterministic cases preserve monotonicity of cost and distance',()=>{
 for(let i=1;i<=10000;i++){
  const whole=i%20+1,ref=(i%7+3)*1000000,candidate=ref-1000000;
  const a=economy.recommend(base({quantity:String(whole),referencePriceMicros:ref,candidatePriceMicros:candidate,additionalDistanceKm:'0',maintenancePerKm:'0'}));
  const b=economy.recommend(base({quantity:String(whole),referencePriceMicros:ref,candidatePriceMicros:candidate,additionalDistanceKm:'0',maintenancePerKm:'0',additionalCosts:'1'}));
  const c=economy.recommend(base({quantity:String(whole),referencePriceMicros:ref,candidatePriceMicros:candidate,additionalDistanceKm:'1',maintenancePerKm:'1'}));
  assert.equal(a.operationalSavingsCents,whole*100);assert.equal(b.operationalSavingsCents,a.operationalSavingsCents-100);assert.ok(c.operationalSavingsCents<=a.operationalSavingsCents-100);
 }
});
check('the pure engine never accesses profiles, network, geolocation or existing financial storage',()=>{
 const sandbox={module:{exports:{}}};for(const name of ['fetch','navigator','localStorage','RodagemProfiles'])Object.defineProperty(sandbox,name,{get(){throw Error('Unexpected '+name);}});
 vm.runInNewContext(fs.readFileSync(path.join(root,'fuel-economy.js'),'utf8'),sandbox);assert.equal(sandbox.module.exports.recommend(base()).operationalSavingsCents,262);
});
const report={classification:'local-pure-rational-money-estimates-synthetic-data',passed,failed:0,deterministicInvariantCases:10000,productionChanges:false,existingFinancialRulesChanged:false,physicalTests:false,sourceSha256:createHash('sha256').update(fs.readFileSync(path.join(root,'fuel-economy.js'))).digest('hex')};
fs.writeFileSync(path.join(__dirname,'economy-report.json'),JSON.stringify(report,null,2)+'\n');console.log('FUEL_ECONOMY_REPORT '+JSON.stringify({passed:passed.length,invariantCases:10000,failed:0}));
