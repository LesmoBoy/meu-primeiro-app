/* Estimativas independentes do histórico financeiro. Aritmética racional exata;
 * somente a apresentação monetária final é arredondada para centavos. */
(function(root){
  'use strict';
  const MICROS=1000000n, HUNDRED=100n;
  const FUELS=Object.freeze(['gasolina-comum','gasolina-aditivada','etanol','diesel-s10','diesel-s500','gnv']);
  const MAX_PRICE=1000000000;
  const messages=Object.freeze({
    INVALID_INPUT:'Confira os parâmetros da estimativa.',
    INCOMPATIBLE_FUEL:'Informe um combustível compatível com o veículo.',
    INCOMPATIBLE_UNIT:'GNV usa m³; combustíveis líquidos usam litros.',
    INVALID_PRICE:'Informe os dois preços observados com precisão válida.',
    INVALID_QUANTITY:'Informe uma quantidade positiva para abastecer.',
    MISSING_CONSUMPTION:'Informe o consumo real desse combustível; o veículo não recebe uma média automática.',
    INVALID_CONSUMPTION:'O consumo deve ser positivo e corresponder ao combustível e à unidade.',
    INVALID_ADDITIONAL_DISTANCE:'Informe a distância adicional total efetiva, incluindo a volta quando aplicável.',
    EFFECTIVE_DISTANCE_REQUIRED:'Distância em linha reta não permite calcular o desvio de condução.',
    MISSING_OPERATING_COST:'Informe manutenção/desgaste por km ou um custo operacional por km com composição conhecida.',
    INVALID_OPERATING_COST:'Confira os custos por quilômetro e os custos adicionais.',
    AMBIGUOUS_OPERATING_COST:'Use manutenção/desgaste ou custo operacional por km; não some os dois sem separar sua composição.',
    OPERATING_COST_SCOPE_REQUIRED:'Informe se o custo operacional por km já inclui combustível.',
    INCONSISTENT_INCLUSIVE_COST:'O custo operacional informado como inclusivo de combustível é inferior ao custo estimado do próprio combustível por km. Confira o custo, o consumo e o preço antes de recomendar.',
    INVALID_TIME_COST:'Tempo e valor da hora só entram no custo quando ambos forem informados.',
    RESULT_OUT_OF_RANGE:'O resultado excede os limites seguros da estimativa.'
  });
  class InputError extends Error{constructor(code){super(messages[code]||messages.INVALID_INPUT);this.code=code;}}
  const invalid=code=>{throw new InputError(code);};
  const freeze=value=>{if(value&&typeof value==='object'){for(const item of Object.values(value))freeze(item);Object.freeze(value);}return value;};
  const gcd=(a,b)=>{a=a<0n?-a:a;while(b){const rest=a%b;a=b;b=rest;}return a||1n;};
  function rat(n,d=1n){if(d<=0n)invalid('INVALID_INPUT');const divisor=gcd(n,d);return{n:n/divisor,d:d/divisor};}
  const add=(a,b)=>rat(a.n*b.d+b.n*a.d,a.d*b.d);
  const sub=(a,b)=>rat(a.n*b.d-b.n*a.d,a.d*b.d);
  const mul=(a,b)=>rat(a.n*b.n,a.d*b.d);
  const div=(a,b)=>{if(b.n<=0n)invalid('INVALID_INPUT');return rat(a.n*b.d,a.d*b.n);};
  const zero=()=>rat(0n);
  const provided=value=>value!==undefined&&value!==null&&value!=='';
  function decimal(value,{code,positive=false,max=1000000000n}={}){
    if(typeof value!=='string'||value.length>32||!/^\d{1,12}(?:[.,]\d{1,6})?$/.test(value.trim()))invalid(code||'INVALID_INPUT');
    const [whole,fraction='']=value.trim().replace(',','.').split('.');
    const amount=BigInt(whole)*MICROS+BigInt(fraction.padEnd(6,'0'));
    if((positive?amount<=0n:amount<0n)||amount>max*MICROS)invalid(code||'INVALID_INPUT');
    return rat(amount,MICROS);
  }
  function price(value){if(!Number.isSafeInteger(value)||value<=0||value>MAX_PRICE)invalid('INVALID_PRICE');return rat(BigInt(value),MICROS);}
  function rounded(value,scale=HUNDRED){
    const negative=value.n<0n,n=(negative?-value.n:value.n)*scale;
    const result=n/value.d+(n%value.d*2n>=value.d?1n:0n);
    const signed=negative?-result:result;
    if(signed>BigInt(Number.MAX_SAFE_INTEGER)||signed<BigInt(Number.MIN_SAFE_INTEGER))invalid('RESULT_OUT_OF_RANGE');
    return Number(signed);
  }
  function failed(error){
    const code=error instanceof InputError?error.code:'INVALID_INPUT';
    return freeze({available:false,reasons:[code],reason:code,message:messages[code],recommended:false,
      grossSavingsCents:null,directFinancialSavingsCents:null,operationalSavingsCents:null,costs:null});
  }
  function plain(value){
    if(!value||typeof value!=='object'||Array.isArray(value))invalid('INVALID_INPUT');
    const prototype=Object.getPrototypeOf(value);
    if(prototype!==null&&Object.getPrototypeOf(prototype)!==null)invalid('INVALID_INPUT');
    const fields=Object.getOwnPropertyDescriptors(value);
    if(Reflect.ownKeys(fields).length>40)invalid('INVALID_INPUT');
    for(const key of Reflect.ownKeys(fields))if(typeof key!=='string'||!Object.prototype.hasOwnProperty.call(fields[key],'value')||['__proto__','constructor','prototype'].includes(key))invalid('INVALID_INPUT');
    return value;
  }
  function recommend(input){
    try{
      const v=plain(input);
      if(!FUELS.includes(v.fuel))invalid('INCOMPATIBLE_FUEL');
      if(v.unit!==(v.fuel==='gnv'?'M3':'L'))invalid('INCOMPATIBLE_UNIT');
      if(v.compatibleFuels!==undefined){
        const compatible=v.compatibleFuels;
        if(!Array.isArray(compatible)||compatible.length>FUELS.length)invalid('INCOMPATIBLE_FUEL');
        let matched=false;
        for(let i=0;i<compatible.length;i++){
          const item=Object.getOwnPropertyDescriptor(compatible,String(i));
          if(!item||!Object.prototype.hasOwnProperty.call(item,'value')||!FUELS.includes(item.value))invalid('INCOMPATIBLE_FUEL');
          if(item.value===v.fuel)matched=true;
        }
        if(!matched)invalid('INCOMPATIBLE_FUEL');
      }
      const reference=price(v.referencePriceMicros),candidate=price(v.candidatePriceMicros);
      const quantity=decimal(v.quantity,{code:'INVALID_QUANTITY',positive:true,max:1000000n});
      if(!provided(v.consumptionKmPerUnit))invalid('MISSING_CONSUMPTION');
      const consumption=decimal(v.consumptionKmPerUnit,{code:'INVALID_CONSUMPTION',positive:true,max:10000n});
      if(!['additional-road','route-incremental'].includes(v.distanceKind))invalid('EFFECTIVE_DISTANCE_REQUIRED');
      const distance=decimal(v.additionalDistanceKm,{code:'INVALID_ADDITIONAL_DISTANCE',max:100000n});
      const maintenanceGiven=provided(v.maintenancePerKm),operatingGiven=provided(v.operatingCostPerKm);
      if(maintenanceGiven&&operatingGiven)invalid('AMBIGUOUS_OPERATING_COST');
      if(!maintenanceGiven&&!operatingGiven)invalid('MISSING_OPERATING_COST');
      if(operatingGiven&&typeof v.operatingCostIncludesFuel!=='boolean')invalid('OPERATING_COST_SCOPE_REQUIRED');
      const maintenance=maintenanceGiven?decimal(v.maintenancePerKm,{code:'INVALID_OPERATING_COST',max:1000000n}):zero();
      const operating=operatingGiven?decimal(v.operatingCostPerKm,{code:'INVALID_OPERATING_COST',max:1000000n}):zero();
      const others=provided(v.additionalCosts)?decimal(v.additionalCosts,{code:'INVALID_OPERATING_COST'}):zero();
      const travelPrice=provided(v.travelFuelPriceMicros)?price(v.travelFuelPriceMicros):reference;
      // FIN-03: compare exact per-km rationals before rounding, including zero detour.
      if(operatingGiven&&v.operatingCostIncludesFuel===true&&sub(operating,div(travelPrice,consumption)).n<0n)invalid('INCONSISTENT_INCLUSIVE_COST');
      const additionalFuel=mul(div(distance,consumption),travelPrice);
      const maintenanceCost=mul(distance,maintenance),operatingCost=mul(distance,operating);
      const gross=mul(sub(reference,candidate),quantity);
      const direct=sub(sub(gross,additionalFuel),others);
      let time=zero(),timeCost=zero(),timeIncluded=false;
      const hasTime=provided(v.additionalTimeMinutes),hasTimeValue=provided(v.timeValuePerHour);
      if(hasTime)time=decimal(v.additionalTimeMinutes,{code:'INVALID_TIME_COST',max:100000n});
      if(hasTimeValue){
        if(!hasTime)invalid('INVALID_TIME_COST');
        const hourly=decimal(v.timeValuePerHour,{code:'INVALID_TIME_COST',max:1000000n});
        timeCost=mul(div(time,rat(60n)),hourly);timeIncluded=true;
      }
      const fuelInOperating=operatingGiven&&v.operatingCostIncludesFuel===true;
      const travelOperational=fuelInOperating?operatingCost:add(additionalFuel,add(maintenanceCost,operatingCost));
      const totalOperational=add(add(travelOperational,others),timeCost);
      const net=sub(gross,totalOperational),netCents=rounded(net);
      const assumptions=[provided(v.travelFuelPriceMicros)?'Combustível adicional usa o preço de deslocamento informado.':'Combustível adicional usa o preço de referência informado.'];
      if(!provided(v.additionalCosts))assumptions.push('Nenhum outro custo adicional foi informado.');
      if(hasTime&&!hasTimeValue)assumptions.push('O tempo adicional é exibido sem atribuir um valor monetário.');
      return freeze({available:true,reasons:[],reason:null,message:'Estimativa condicionada aos preços observados e aos parâmetros informados.',
        fuel:v.fuel,unit:v.unit,distanceKind:v.distanceKind,
        grossSavingsCents:rounded(gross),directFinancialSavingsCents:rounded(direct),operationalSavingsCents:netCents,
        recommended:netCents>0,classification:netCents>0?'saving':netCents<0?'loss':'neutral',
        costs:{additionalFuelCents:rounded(additionalFuel),maintenanceCents:rounded(maintenanceCost),operatingCostCents:rounded(operatingCost),
          otherCostsCents:rounded(others),timeCostCents:rounded(timeCost),totalAdditionalOperationalCents:rounded(totalOperational),fuelIncludedInOperatingCost:fuelInOperating},
        additionalTimeMinutes:hasTime?Number(time.n)/Number(time.d):null,timeCostIncluded:timeIncluded,
        belowCent:net.n!==0n&&netCents===0,rounding:'half-up-0.01-BRL-final',priceScale:1000000,
        componentRoundingMayDiffer:true,assumptions});
    }catch(error){return failed(error);}
  }
  function compareGasolineEthanol(input){
    try{
      const v=plain(input);
      if(v.unit!==undefined&&v.unit!=='L')invalid('INCOMPATIBLE_UNIT');
      const gasolinePrice=price(v.gasolinePriceMicros),ethanolPrice=price(v.ethanolPriceMicros);
      if(!provided(v.gasolineConsumptionKmPerUnit)||!provided(v.ethanolConsumptionKmPerUnit))invalid('MISSING_CONSUMPTION');
      const gasolineConsumption=decimal(v.gasolineConsumptionKmPerUnit,{code:'INVALID_CONSUMPTION',positive:true,max:10000n});
      const ethanolConsumption=decimal(v.ethanolConsumptionKmPerUnit,{code:'INVALID_CONSUMPTION',positive:true,max:10000n});
      const gasolinePerKm=div(gasolinePrice,gasolineConsumption),ethanolPerKm=div(ethanolPrice,ethanolConsumption);
      const difference=sub(gasolinePerKm,ethanolPerKm),comparison=difference.n===0n?'equal':difference.n>0n?'ethanol':'gasoline';
      const saving=mul(rat(difference.n<0n?-difference.n:difference.n,difference.d),rat(100n));
      return freeze({available:true,reasons:[],reason:null,preferred:comparison,unit:'L',distanceBasisKm:100,
        gasolineCostPer100KmCents:rounded(mul(gasolinePerKm,rat(100n))),ethanolCostPer100KmCents:rounded(mul(ethanolPerKm,rat(100n))),
        savingsPer100KmCents:rounded(saving),rounding:'half-up-0.01-BRL-final',
        message:'Comparação pelo consumo real informado de cada combustível; não usa uma proporção fixa de preços.'});
    }catch(error){return failed(error);}
  }
  const api=Object.freeze({recommend,compareGasolineEthanol});
  root.RodagemFuelEconomy=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window==='undefined'?globalThis:window);
