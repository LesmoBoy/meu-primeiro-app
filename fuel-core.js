/* Dados públicos de combustível. Módulo puro: sem rede, DOM, GPS ou perfis. */
(function (root) {
  'use strict';
  const PRICE_SCALE = 1000000;
  const MAX_PRICE_MICROS = 1000000000;
  const FUELS = Object.freeze(['gasolina-comum','gasolina-aditivada','etanol','diesel-s10','diesel-s500','gnv']);
  const UNITS = Object.freeze({ 'gasolina-comum':'L','gasolina-aditivada':'L',etanol:'L','diesel-s10':'L','diesel-s500':'L',gnv:'M3' });
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const SOURCE_ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
  class FuelError extends Error {
    constructor(code,message) { super(message); this.name='RodagemFuelError'; this.code=code; }
  }
  function fail(message,code='INVALID_FUEL_DATA') { throw new FuelError(code,message); }
  function object(value,label) {
    if (!value || typeof value!=='object' || Array.isArray(value)) fail(label+' inválido.');
    const prototype=Object.getPrototypeOf(value);
    if(prototype!==null&&Object.getPrototypeOf(prototype)!==null)fail(label+' deve ser um objeto de dados simples.');
    const keys=Reflect.ownKeys(value);
    if(keys.length>64||keys.some(key=>typeof key!=='string'))fail(label+' contém campos incompatíveis.');
    const fields=Object.getOwnPropertyDescriptors(value);
    for(const [key,descriptor] of Object.entries(fields)) {
      if (!Object.prototype.hasOwnProperty.call(descriptor,'value') || ['__proto__','prototype','constructor'].includes(key)) fail(label+' contém campos incompatíveis.');
    }
    return value;
  }
  function validUnicode(value) {
    for(let i=0;i<value.length;i++) {
      const point=value.charCodeAt(i);
      if(point>=0xd800&&point<=0xdbff) { const next=value.charCodeAt(++i); if(!(next>=0xdc00&&next<=0xdfff))return false; }
      else if(point>=0xdc00&&point<=0xdfff)return false;
    }
    return true;
  }
  function text(value,label,max=160,nullable=false) {
    if(nullable&&(value===null||value===undefined||value===''))return null;
    if(typeof value!=='string'||!validUnicode(value)||/[\u0000-\u001f\u007f]/.test(value))fail(label+' inválido.');
    const normalized=value.normalize('NFC').trim().replace(/\s+/g,' ');
    if(!normalized||Array.from(normalized).length>max)fail(label+' deve ter até '+max+' caracteres.');
    return normalized;
  }
  function array(value,label,max) {
    if(!Array.isArray(value)||value.length>max)fail(label+' excede o limite da consulta.','FUEL_DATA_LIMIT');
    for(const key of Reflect.ownKeys(value))if(key!=='length'&&(typeof key!=='string'||! /^(0|[1-9]\d*)$/.test(key)||Number(key)>=value.length))fail(label+' contém campos incompatíveis.');
    for(let i=0;i<value.length;i++)if(!Object.prototype.hasOwnProperty.call(value,i)||!Object.prototype.hasOwnProperty.call(Object.getOwnPropertyDescriptor(value,String(i)),'value'))fail(label+' inválido.');
    return value;
  }
  function uuid(value,label='Identificador') { if(typeof value!=='string'||!UUID.test(value))fail(label+' inválido.'); return value.toLowerCase(); }
  function sourceId(value) { if(typeof value!=='string'||!SOURCE_ID.test(value))fail('Identificador da fonte inválido.');return value; }
  function date(value) {
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'1900-01-01'||value>'2200-01-01'||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)fail('Data efetiva da observação inválida.');
    return value;
  }
  function instant(value,label='Horário') {
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!Number.isFinite(Date.parse(value)))fail(label+' inválido.');
    date(value.slice(0,10));
    return new Date(value).toISOString();
  }
  function freeze(value) { if(value&&typeof value==='object'){for(const item of Object.values(value))freeze(item);Object.freeze(value);}return value; }
  function normalizeCnpj(value) {
    if(value===null||value===undefined||value==='')return null;
    if(typeof value!=='string'||/[^a-zA-Z0-9.\-/\s]/.test(value))fail('CNPJ inválido.');
    const normalized=value.replace(/[.\-/\s]/g,'').toUpperCase();
    // Sintaxe, inclusive CNPJ alfanumérico; não comprova situação fiscal.
    if(!/^[A-Z0-9]{12}\d{2}$/.test(normalized)||/^0+$/.test(normalized))fail('CNPJ deve preservar seus 14 caracteres.');
    return normalized;
  }
  function parsePrice(value) {
    if(typeof value!=='string'||!/^\d{1,4}(?:[.,]\d{1,6})?$/.test(value.trim()))fail('Informe o preço com até seis casas decimais.','INVALID_PRICE');
    const [whole,decimal='']=value.trim().replace(',','.').split('.');
    const micros=Number(whole)*PRICE_SCALE+Number(decimal.padEnd(6,'0'));
    if(!Number.isSafeInteger(micros)||micros<=0||micros>MAX_PRICE_MICROS)fail('Preço fora do limite seguro.','INVALID_PRICE');
    return micros;
  }
  function validPrice(value) { return Number.isSafeInteger(value)&&value>0&&value<=MAX_PRICE_MICROS; }
  function formatPrice(value,unit='L') {
    if(!validPrice(value))fail('Preço inválido.','INVALID_PRICE');
    if(unit&&typeof unit==='object')unit=unit.unit||'L';
    if(!['L','M3'].includes(unit))fail('Unidade de combustível inválida.','INCOMPATIBLE_UNIT');
    let fraction=String(value%PRICE_SCALE).padStart(6,'0');
    while(fraction.length>3&&fraction.endsWith('0'))fraction=fraction.slice(0,-1);
    return 'R$ '+Math.floor(value/PRICE_SCALE)+','+fraction+'/'+(unit==='M3'?'m³':'L');
  }
  function validateSource(input) {
    const value=object(input,'Fonte'); const id=sourceId(value.id);
    const label=text(value.label,'Nome da fonte',120);
    let url;try{url=new URL(text(value.url,'Endereço da fonte',500));}catch{fail('Endereço da fonte inválido.');}
    if(url.protocol!=='https:'||url.username||url.password)fail('Use um endereço HTTPS público para a fonte.');
    if(!['official','community'].includes(value.kind))fail('Tipo de fonte inválido.');
    const freshnessHours=value.freshnessHours===undefined?(value.kind==='community'?24:168):value.freshnessHours;
    if(!Number.isInteger(freshnessHours)||freshnessHours<1||freshnessHours>8760)fail('Critério de atualidade da fonte inválido.');
    if(value.synthetic!==undefined&&typeof value.synthetic!=='boolean'||value.redistributionAllowed!==undefined&&typeof value.redistributionAllowed!=='boolean')fail('Metadados de licença da fonte inválidos.');
    return freeze({id,label,url:url.href,kind:value.kind,freshnessHours,synthetic:value.synthetic===true,
      redistributionAllowed:value.redistributionAllowed===true,licenseStatus:text(value.licenseStatus,'Estado da licença',120,true)});
  }
  function validateObservation(input,options={}) {
    const value=object(input,'Observação');
    const id=uuid(value.id); const stationId=uuid(value.stationId,'Posto da observação');
    if(options.stationId&&stationId!==options.stationId.toLowerCase())fail('A observação não pertence a este posto.','STATION_MISMATCH');
    if(!FUELS.includes(value.fuel))fail('Combustível não reconhecido.','INCOMPATIBLE_FUEL');
    if(value.unit!==UNITS[value.fuel])fail('A unidade não corresponde ao combustível.','INCOMPATIBLE_UNIT');
    if(!validPrice(value.priceMicros))fail('Preço inválido.','INVALID_PRICE');
    const observedOn=date(value.observedOn), importedAt=instant(value.importedAt,'Data de importação');
    if(observedOn>importedAt.slice(0,10))fail('A data efetiva é posterior à importação.');
    const observedAt=value.observedAt===null||value.observedAt===undefined?null:instant(value.observedAt,'Horário da observação');
    if(observedAt&&Date.parse(observedAt)>Date.parse(importedAt))fail('A observação é posterior à importação.');
    // O dia pode vir do calendário local da fonte; até um dia de diferença UTC é válido.
    if(observedAt&&Math.abs(Date.parse(observedAt.slice(0,10))-Date.parse(observedOn))>86400000)fail('Dia e horário da observação são inconsistentes.');
    if(!['validated','pending','flagged'].includes(value.validationStatus))fail('Estado de validação inválido.');
    return freeze({id,stationId,fuel:value.fuel,unit:value.unit,priceMicros:value.priceMicros,observedOn,observedAt,importedAt,
      sourceId:sourceId(value.sourceId),validationStatus:value.validationStatus,conditions:text(value.conditions,'Condições comerciais',240,true)});
  }
  function validateStation(input,options={}) {
    const value=object(input,'Posto'); const id=uuid(value.id);
    const address=object(value.address,'Endereço');
    const state=text(address.state,'UF',2).toUpperCase(); if(!/^[A-Z]{2}$/.test(state))fail('UF inválida.');
    const ibgeCode=address.ibgeCode===null||address.ibgeCode===undefined?null:text(address.ibgeCode,'Código IBGE',7);
    if(ibgeCode!==null&&!/^\d{7}$/.test(ibgeCode))fail('Código IBGE inválido.');
    const metadata=value.coordinateMetadata===undefined||value.coordinateMetadata===null?{}:object(value.coordinateMetadata,'Metadados das coordenadas');
    const sridValue=text(metadata.srid,'Sistema de referência',32,true);
    const srid=['4326','4674'].includes(sridValue)?'EPSG:'+sridValue:sridValue;
    const latitude=value.latitude===undefined?null:value.latitude,longitude=value.longitude===undefined?null:value.longitude;
    if((latitude===null)!==(longitude===null))fail('Informe ambas as coordenadas ou nenhuma delas.');
    if(latitude!==null&&(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180))fail('Coordenadas inválidas.');
    if(latitude!==null&&!['EPSG:4326','EPSG:4674'].includes(srid))fail('Coordenadas sem sistema de referência suportado.');
    const accuracyMeters=metadata.accuracyMeters===undefined?null:metadata.accuracyMeters;
    if(accuracyMeters!==null&&(!Number.isFinite(accuracyMeters)||accuracyMeters<0||accuracyMeters>1000000))fail('Precisão declarada inválida.');
    const coordinateSource=text(value.coordinateSource,'Origem das coordenadas',160,true);
    const coordinateConfidence=value.coordinateConfidence||'unknown';
    if(!['declared','official','unknown'].includes(coordinateConfidence))fail('Confiabilidade das coordenadas inválida.');
    if(latitude===null&&(coordinateSource!==null||coordinateConfidence!=='unknown'||accuracyMeters!==null))fail('Não atribua origem ou precisão a coordenadas ausentes.');
    if(latitude!==null&&coordinateSource===null)fail('Informe a origem das coordenadas.');
    if(coordinateConfidence!=='unknown'&&coordinateSource===null)fail('Informe a origem da coordenada declarada.');
    if(!['active','unknown','inactive'].includes(value.status))fail('Situação cadastral inválida.');
    const observations=array(value.observations===undefined?[]:value.observations,'Observações do posto',options.maxObservationsPerStation||64)
      .map(item=>validateObservation(item,{stationId:id}));
    const seen=new Set();
    for(const item of observations){if(seen.has(item.id))fail('Observação repetida.','DUPLICATE_OBSERVATION');seen.add(item.id);}
    return freeze({id,cnpj:normalizeCnpj(value.cnpj),officialId:text(value.officialId,'Identificador oficial',100,true),name:text(value.name,'Nome do posto',180),legalName:text(value.legalName,'Razão social',180,true),brand:text(value.brand,'Bandeira',100,true),
      address:{street:text(address.street,'Logradouro',180,true),number:text(address.number,'Número',30,true),district:text(address.district,'Bairro',100,true),city:text(address.city,'Município',100),state,ibgeCode},
      latitude,longitude,coordinateSource,coordinateConfidence,coordinateMetadata:{srid,accuracyMeters,validation:text(metadata.validation,'Validação da coordenada',80,true),
        collectedOn:metadata.collectedOn===null||metadata.collectedOn===undefined?null:date(metadata.collectedOn),source:text(metadata.source,'Fonte da coordenada',160,true)},
      status:value.status,sourceId:sourceId(value.sourceId),observations});
  }
  function validateDataset(input,options={}) {
    const value=object(input,'Base pública');
    if(value.version!==1)fail('Versão da base pública incompatível.');
    const maxStations=options.maxStations===undefined?200:options.maxStations,maxObservations=options.maxObservations===undefined?4000:options.maxObservations;
    if(!Number.isSafeInteger(maxStations)||maxStations<1||maxStations>200000||!Number.isSafeInteger(maxObservations)||maxObservations<1||maxObservations>1000000)fail('Limites da base inválidos.');
    const sources=array(value.sources,'Fontes',100).map(validateSource),bySource=new Map();
    for(const source of sources){if(bySource.has(source.id))fail('Fonte repetida.');bySource.set(source.id,source);}
    const stations=array(value.stations,'Postos',maxStations).map(item=>validateStation(item,options));
    const ids=new Set(),cnpjs=new Set(),observationIds=new Set();let count=0;
    for(const station of stations){
      if(ids.has(station.id)||station.cnpj!==null&&cnpjs.has(station.cnpj))fail('Posto ou CNPJ repetido.','DUPLICATE_STATION');
      ids.add(station.id);if(station.cnpj!==null)cnpjs.add(station.cnpj);
      if(!bySource.has(station.sourceId))fail('Fonte do cadastro não encontrada.','UNKNOWN_SOURCE');
      const logical=new Set();
      for(const observation of station.observations){
        if(++count>maxObservations)fail('Observações excedem o limite da consulta.','FUEL_DATA_LIMIT');
        if(observationIds.has(observation.id))fail('Identificador de observação repetido.','DUPLICATE_OBSERVATION');
        observationIds.add(observation.id);
        if(!bySource.has(observation.sourceId))fail('Fonte da observação não encontrada.','UNKNOWN_SOURCE');
        const key=[observation.sourceId,observation.fuel,observation.observedOn,observation.observedAt,observation.priceMicros,observation.conditions].join('\u001f');
        if(logical.has(key))fail('Observação duplicada na base.','DUPLICATE_OBSERVATION');logical.add(key);
      }
    }
    if(value.synthetic!==undefined&&typeof value.synthetic!=='boolean')fail('Identificação da base sintética inválida.');
    return freeze({version:1,generatedAt:instant(value.generatedAt,'Data da base'),synthetic:value.synthetic===true,sources,stations});
  }
  function observationState(observation,source,options={}) {
    const now=options.now===undefined?Date.now():options.now instanceof Date?options.now.getTime():options.now;
    if(!Number.isFinite(now))fail('Horário de consulta inválido.');
    if(!observation||observation.validationStatus!=='validated'||!source)return freeze({state:'unavailable',reason:'unvalidated-or-missing',ageHours:null,ageDays:null,timePrecision:null});
    let start;try{start=Date.parse(date(observation.observedOn));}catch{return freeze({state:'unavailable',reason:'invalid-observation-date',ageHours:null,ageDays:null,timePrecision:null});}
    const instantTime=observation.observedAt?Date.parse(observation.observedAt):null;
    if(instantTime!==null&&!Number.isFinite(instantTime))return freeze({state:'unavailable',reason:'invalid-observation-time',ageHours:null,ageDays:null,timePrecision:null});
    const day=Math.floor(now/86400000)*86400000;
    const ageDays=Math.floor((day-start)/86400000);
    if(ageDays<0||observation.observedAt&&Date.parse(observation.observedAt)>now)return freeze({state:'unavailable',reason:'future-observation',ageHours:null,ageDays,timePrecision:observation.observedAt?'instant':'day'});
    const freshnessHours=source.freshnessHours===undefined?(source.kind==='community'?24:168):source.freshnessHours;
    if(!Number.isInteger(freshnessHours)||freshnessHours<1||freshnessHours>8760)return freeze({state:'unavailable',reason:'invalid-freshness-policy',ageHours:null,ageDays,timePrecision:null});
    if(source.kind==='community'&&!observation.observedAt)return freeze({state:'stale',reason:'unknown-observation-time',ageHours:null,ageDays,timePrecision:'day'});
    const ageHours=observation.observedAt?(now-Date.parse(observation.observedAt))/3600000:ageDays*24;
    return freeze({state:ageHours<=freshnessHours?'recent':'stale',reason:observation.observedAt?'elapsed-time':'calendar-age',ageHours:observation.observedAt?ageHours:null,ageDays,timePrecision:observation.observedAt?'instant':'day'});
  }
  function selectObservation(station,fuel,options={}) {
    if(!FUELS.includes(fuel))fail('Combustível não reconhecido.','INCOMPATIBLE_FUEL');
    const sourceValues=options.sources||[];
    const sources=sourceValues instanceof Map?sourceValues:new Map((Array.isArray(sourceValues)?sourceValues:Object.values(sourceValues)).map(item=>[item.id,item]));
    const candidates=(station?.observations||[]).filter(item=>item.fuel===fuel&&item.validationStatus==='validated'&&sources.has(item.sourceId))
      .map(observation=>({observation,source:sources.get(observation.sourceId),...observationState(observation,sources.get(observation.sourceId),options)}))
      .filter(item=>item.state!=='unavailable'&&(item.source.kind==='official'||options.includeCommunity===true))
      .sort((a,b)=>(a.source.kind==='official'?0:1)-(b.source.kind==='official'?0:1)||b.observation.observedOn.localeCompare(a.observation.observedOn)||
        (b.observation.observedAt||'').localeCompare(a.observation.observedAt||'')||a.source.id.localeCompare(b.source.id)||a.observation.id.localeCompare(b.observation.id));
    if(!candidates.length)return freeze({observation:null,source:null,state:'unavailable',reason:'no-validated-price',alternatives:[]});
    const first=candidates[0];
    const tied=candidates.filter(item=>item.source.kind===first.source.kind&&item.observation.observedOn===first.observation.observedOn&&item.observation.observedAt===first.observation.observedAt);
    if(new Set(tied.map(item=>item.observation.priceMicros)).size>1)return freeze({observation:null,source:first.source,state:'unavailable',reason:'ambiguous-price',alternatives:candidates});
    return freeze({...first,alternatives:candidates.slice(1),reason:first.reason});
  }
  function compatibility(profile) {
    const fuel=profile?.combustivel;
    let fuels=[];
    if(!['bicicleta','bicicleta-eletrica'].includes(profile?.categoria)){
      if(fuel==='Gasolina')fuels=['gasolina-comum','gasolina-aditivada'];
      if(fuel==='Etanol')fuels=['etanol'];
      if(fuel==='Flex / alternado')fuels=['gasolina-comum','gasolina-aditivada','etanol'];
      if(fuel==='Diesel')fuels=['diesel-s10','diesel-s500'];
      if(fuel==='GNV')fuels=['gnv'];
    }
    return freeze({available:fuels.length>0,fuels,unit:fuels.length?UNITS[fuels[0]]:null,
      reason:fuels.length?null:fuel==='Híbrido'||fuel==='Outro'?'specify-compatible-fuel':'no-compatible-combustion-fuel'});
  }
  const api=Object.freeze({PRICE_SCALE,MAX_PRICE_MICROS,FUELS,UNITS,FuelError,normalizeCnpj,parsePrice,formatPrice,validPrice,
    validateSource,validateStation,validateObservation,validateDataset,observationState,selectObservation,compatibility});
  root.RodagemFuelCore=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window==='undefined'?globalThis:window);
