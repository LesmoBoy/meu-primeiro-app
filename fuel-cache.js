/* Cache público independente: nunca guarda posição pessoal, consulta ou perfil. */
(function(root){
 'use strict';
 const KEY='minha-rodagem-fuel-public-v1',MAX_BYTES=1048576;
 const enabled=()=>root.RodagemFuelConfig?.enabled===true;
 const failure=(code,message)=>Object.assign(new Error(message),{code});
 const core=()=>root.RodagemFuelCore;
 function assertEnabled(){if(!enabled())throw failure('FEATURE_DISABLED','O Radar está desativado nesta instalação.');}
 function licensed(dataset){
  const used=new Set();
  for(const station of dataset.stations){used.add(station.sourceId);for(const o of station.observations)used.add(o.sourceId);}
  if(dataset.sources.some(s=>used.has(s.id)&&!s.redistributionAllowed&&!s.synthetic))throw failure('SOURCE_DISABLED','A utilização desta fonte ainda depende de autorização.');
  return dataset;
 }
 function canonical(dataset){if(!core())throw failure('UNAVAILABLE','O módulo de preços não foi carregado.');return licensed(core().validateDataset(dataset));}
 const size=text=>new Blob([text]).size;
 function read(options={}){
  assertEnabled();
  const now=options.now===undefined?Date.now():options.now;
  if(!Number.isSafeInteger(now)||now<0)throw failure('INVALID_TIME','Horário de consulta inválido.');
  try{
   const raw=root.localStorage.getItem(KEY);if(raw===null||size(raw)>MAX_BYTES)return null;
   const value=JSON.parse(raw);
   if(value?.version!==1||!Number.isSafeInteger(value.storedAt)||value.storedAt<0||value.storedAt>8.64e15)return null;
   const dataset=canonical(value.dataset);
   const ttl=root.RodagemFuelConfig?.cacheTtlMs;
   const ttlMs=Number.isSafeInteger(ttl)&&ttl>=1000&&ttl<=86400000?ttl:21600000;
   return Object.freeze({dataset,storedAt:value.storedAt,expired:now-value.storedAt>ttlMs||value.storedAt>now+300000});
  }catch{return null;}
 }
 function write(dataset,options={}){
  assertEnabled();
  const safe=canonical(dataset),now=options.now===undefined?Date.now():options.now;
  if(!Number.isSafeInteger(now)||now<0||now>8.64e15)throw failure('INVALID_TIME','Horário de cache inválido.');
  const previous=read({now});
  if(previous&&Date.parse(previous.dataset.generatedAt)>Date.parse(safe.generatedAt))return false;
  const text=JSON.stringify({version:1,storedAt:now,dataset:safe});
  if(size(text)>MAX_BYTES)throw failure('CACHE_LIMIT','A página de preços excede o limite do cache; a cópia anterior foi mantida.');
  try{root.localStorage.setItem(KEY,text);return true;}
  catch{throw failure('CACHE_STORAGE','Não foi possível guardar esta consulta; a cópia anterior foi mantida.');}
 }
 function clear(){assertEnabled();root.localStorage.removeItem(KEY);}
 root.RodagemFuelCache=Object.freeze({key:KEY,maxBytes:MAX_BYTES,read,write,clear,validate:canonical});
 if(typeof module!=='undefined'&&module.exports)module.exports=root.RodagemFuelCache;
})(typeof window==='undefined'?globalThis:window);
