/* Cache público independente: nunca guarda posição pessoal, consulta ou perfil. */
(function(root){
 'use strict';
 const KEY='minha-rodagem-fuel-public-v1',MAX_BYTES=1048576;
 const PRIVACY_KEY='minha-rodagem-fuel-privacy-v1';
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
 function privacy(){
  try{const p=JSON.parse(root.localStorage.getItem(PRIVACY_KEY)||'null');
   if(p===null)return Object.freeze({offlineEnabled:true,strictExpiry:false});
   if(p.version!==1||typeof p.offlineEnabled!=='boolean'||typeof p.strictExpiry!=='boolean')throw Error('invalid');
   return Object.freeze({offlineEnabled:p.offlineEnabled,strictExpiry:p.strictExpiry});
  }catch{return Object.freeze({offlineEnabled:false,strictExpiry:true});}
 }
 function setPrivacy(value){
  if(!value||typeof value.offlineEnabled!=='boolean'||typeof value.strictExpiry!=='boolean')throw failure('INVALID_PRIVACY','Confira as preferências de armazenamento.');
  root.localStorage.setItem(PRIVACY_KEY,JSON.stringify({version:1,offlineEnabled:value.offlineEnabled,strictExpiry:value.strictExpiry}));
  if(!value.offlineEnabled)clear();
  return privacy();
 }
 function read(options={}){
  assertEnabled();
  const policy=privacy();if(!policy.offlineEnabled)return null;
  const now=options.now===undefined?Date.now():options.now;
  if(!Number.isSafeInteger(now)||now<0)throw failure('INVALID_TIME','Horário de consulta inválido.');
  try{
   const raw=root.localStorage.getItem(KEY);if(raw===null||size(raw)>MAX_BYTES)return null;
   const value=JSON.parse(raw);
   if(value?.version!==1||!Number.isSafeInteger(value.storedAt)||value.storedAt<0||value.storedAt>8.64e15)return null;
   const dataset=canonical(value.dataset);
   const ttl=root.RodagemFuelConfig?.cacheTtlMs;
   const ttlMs=Number.isSafeInteger(ttl)&&ttl>=1000&&ttl<=86400000?ttl:21600000;
   const expired=now-value.storedAt>ttlMs||value.storedAt>now+300000;
   if(expired&&policy.strictExpiry){root.localStorage.removeItem(KEY);return null;}
   return Object.freeze({dataset,storedAt:value.storedAt,expired});
  }catch{return null;}
 }
 function write(dataset,options={}){
  assertEnabled();
  if(!privacy().offlineEnabled)return false;
  const safe=canonical(dataset),now=options.now===undefined?Date.now():options.now;
  if(!Number.isSafeInteger(now)||now<0||now>8.64e15)throw failure('INVALID_TIME','Horário de cache inválido.');
  const previous=read({now});
  if(previous&&Date.parse(previous.dataset.generatedAt)>Date.parse(safe.generatedAt))return false;
  const text=JSON.stringify({version:1,storedAt:now,dataset:safe});
  if(size(text)>MAX_BYTES)throw failure('CACHE_LIMIT','A página de preços excede o limite do cache; a cópia anterior foi mantida.');
  try{root.localStorage.setItem(KEY,text);return true;}
  catch{throw failure('CACHE_STORAGE','Não foi possível guardar esta consulta; a cópia anterior foi mantida.');}
 }
 // Cleanup must remain available even while the Radar feature is disabled.
 function clear(){root.localStorage.removeItem(KEY);}
 root.RodagemFuelCache=Object.freeze({key:KEY,maxBytes:MAX_BYTES,read,write,clear,privacy,setPrivacy,validate:canonical});
 function mountPrivacy(){
  const doc=root.document,host=doc?.getElementById?.('ajustes');if(!host||doc.getElementById('radar-privacy'))return;
  const section=doc.createElement('section');section.id='radar-privacy';section.className='card';
  const heading=doc.createElement('h2');heading.textContent='Privacidade do Radar';section.append(heading);
  const notice=doc.createElement('p');notice.textContent='Postos guardados podem indicar uma região de interesse, mesmo sem guardar sua posição. Estas preferências são deste navegador e não apagam finanças, perfis ou empresas.';section.append(notice);
  const state=privacy();
  const field=(id,text,checked)=>{const label=doc.createElement('label'),input=doc.createElement('input');input.type='checkbox';input.id=id;input.checked=checked;label.append(input,doc.createTextNode(' '+text));section.append(label);return input;};
  const offline=field('radar-offline-enabled','Guardar consultas públicas para uso offline',state.offlineEnabled);
  const strict=field('radar-strict-expiry','Remover a cópia vencida na próxima consulta ao cache',state.strictExpiry);
  const save=doc.createElement('button');save.type='button';save.className='button secondary';save.id='radar-privacy-save';save.textContent='Salvar preferências';
  const remove=doc.createElement('button');remove.type='button';remove.className='button secondary';remove.id='radar-cache-clear';remove.textContent='Apagar somente o cache do Radar';
  const status=doc.createElement('p');status.id='radar-privacy-status';status.setAttribute('role','status');
  save.addEventListener('click',()=>{try{setPrivacy({offlineEnabled:offline.checked,strictExpiry:strict.checked});status.textContent='Preferências salvas. A expiração é verificada ao consultar o cache; não há tarefa em segundo plano.';}catch{status.textContent='Não foi possível concluir a alteração ou limpeza. Confira o armazenamento do navegador.';}});
  remove.addEventListener('click',()=>{try{clear();root.RodagemFuelClient?.cancel();status.textContent='Cache público do Radar apagado. Resultados já abertos podem permanecer na memória até fechar a página. Seus demais dados foram preservados.';}catch{status.textContent='Não consegui apagar o cache. Confira o armazenamento do navegador.';}});
  section.append(save,remove,status);host.append(section);
 }
 if(root.document?.readyState==='loading')root.document.addEventListener('DOMContentLoaded',mountPrivacy,{once:true});else mountPrivacy();
 if(typeof module!=='undefined'&&module.exports)module.exports=root.RodagemFuelCache;
})(typeof window==='undefined'?globalThis:window);
