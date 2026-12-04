/* Consulta pública limitada. Não usa a sessão, os backups ou o GPS de jornada. */
(function(root){
 'use strict';
 let active=null,epoch=0,listening=false,sdk=null,sdkIdentity='';
 const err=(code,message,extra={})=>Object.assign(new Error(message),{code,...extra});
 const cfg=()=>root.RodagemFuelConfig||{};
 const folded=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLocaleUpperCase('pt-BR');
 function cancel(){epoch++;active?.abort();active=null;}
 function context(){
  const profiles=root.RodagemProfiles,id=profiles?.current().id;
  return()=>{profiles?.assertCurrent();if(profiles&&profiles.current().id!==id)throw err('STALE_CONTEXT','O perfil mudou. Abra novamente o Radar.');};
 }
 function listen(){if(listening)return;listening=true;
  for(const name of ['rodagem:profile-will-change','rodagem:profile-stale','rodagem:device-data-changed','rodagem:fuel-context-change'])root.document?.addEventListener(name,cancel);
 }
 function queryParams(input={}){
  const city=String(input.city||'').normalize('NFC').trim(),state=String(input.state||'PR').toUpperCase().trim(),term=String(input.term||'').normalize('NFC').trim();
  if(city.length>100||term.length>120||/[\u0000-\u001f\u007f]/.test(city+term)||!/^[A-Z]{2}$/.test(state))throw err('INVALID_QUERY','Confira município, UF e endereço.');
  const fuel=input.fuel||'gasolina-comum';if(!root.RodagemFuelCore.FUELS.includes(fuel))throw err('INVALID_QUERY','Escolha um combustível reconhecido.');
  const center=input.center===null||input.center===undefined?null:{latitude:input.center.latitude,longitude:input.center.longitude};
  if(center&&(!Number.isFinite(center.latitude)||Math.abs(center.latitude)>90||!Number.isFinite(center.longitude)||Math.abs(center.longitude)>180))throw err('INVALID_QUERY','A posição informada é inválida.');
  const radiusKm=input.radiusKm===undefined?5:Number(input.radiusKm);
  if(!Number.isFinite(radiusKm)||radiusKm<=0||radiusKm>50)throw err('INVALID_QUERY','Escolha um raio entre zero e 50 km.');
  if(!city&&!center)throw err('INVALID_QUERY','Informe um município ou escolha sua localização.');
  const limit=input.limit===undefined?50:Number(input.limit),offset=input.offset===undefined?0:Number(input.offset),sort=input.sort||'price';
  if(!Number.isSafeInteger(limit)||limit<1||limit>100||!Number.isSafeInteger(offset)||offset<0||offset>5000||!['price','distance','updated','name'].includes(sort))throw err('INVALID_QUERY','Consulta fora dos limites de paginação.');
  if(sort==='distance'&&!center)throw err('LOCATION_REQUIRED','Use a localização para ordenar por distância em linha reta.');
  return{city,state,term,fuel,center,radiusKm,limit,offset,sort};
 }
 function pagination(value,q){
  if(!value||typeof value!=='object'||Array.isArray(value)||value.offset!==q.offset||value.limit!==q.limit||typeof value.hasMore!=='boolean'||
   value.total!==undefined&&value.total!==null&&(!Number.isSafeInteger(value.total)||value.total<0))throw err('INVALID_RESPONSE','A fonte retornou paginação inválida. A última consulta válida foi mantida.');
  return {offset:q.offset,limit:q.limit,hasMore:value.hasMore,total:value.total??null};
 }
 function select(dataset,q,paginate){
  const core=root.RodagemFuelCore,geo=root.RodagemFuelGeo,selection=station=>core.selectObservation(station,q.fuel,{sources:dataset.sources,includeCommunity:cfg().communityEnabled===true});
  let rows=dataset.stations.filter(s=>s.status!=='inactive'&&(!q.city||folded(s.address.city)===folded(q.city))&&s.address.state===q.state&&
    (!q.term||folded([s.name,s.legalName,s.brand,s.cnpj,...Object.values(s.address)].join(' ')).includes(folded(q.term))))
   .map(station=>({station,distance:q.center?geo.distanceMeters(q.center,station):null,selected:selection(station)}));
  if(q.center)rows=rows.filter(row=>row.distance!==null&&row.distance<=q.radiusKm*1000);
  const textCompare=(a,b)=>a.station.name.localeCompare(b.station.name,'pt-BR')||a.station.id.localeCompare(b.station.id);
  rows.sort((a,b)=>{
   if(q.sort==='distance')return a.distance-b.distance||textCompare(a,b);
   if(q.sort==='price')return (a.selected.observation?.priceMicros??Infinity)-(b.selected.observation?.priceMicros??Infinity)||textCompare(a,b);
   if(q.sort==='updated')return (b.selected.observation?.observedOn||'').localeCompare(a.selected.observation?.observedOn||'')||textCompare(a,b);
   return textCompare(a,b);
  });
  const total=rows.length,stations=(paginate?rows.slice(q.offset,q.offset+q.limit):rows).map(row=>row.station);
  return{dataset:core.validateDataset({...dataset,stations}),pagination:{offset:q.offset,limit:q.limit,total,hasMore:paginate&&q.offset+q.limit<total}};
 }
 async function limitedJSON(response,signal){
  const requested=cfg().maxResponseBytes,max=Number.isSafeInteger(requested)&&requested>0&&requested<=1048576?requested:1048576;
  if(Number(response.headers?.get?.('content-length'))>max){
   try{await response.body?.cancel();}catch{}
   throw err('RESPONSE_LIMIT','A consulta excedeu o limite seguro; refine a busca.');
  }
  let text='';
  if(response.body?.getReader){
   const reader=response.body.getReader(),decoder=new TextDecoder();let bytes=0;
   try{while(true){if(signal.aborted)throw err('ABORTED','Consulta cancelada.');const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>max)throw err('RESPONSE_LIMIT','A consulta excedeu o limite seguro; refine a busca.');text+=decoder.decode(part.value,{stream:true});}text+=decoder.decode();}
   catch(error){await reader.cancel().catch(()=>{});throw error;}
  }else{text=await response.text();if(new Blob([text]).size>max)throw err('RESPONSE_LIMIT','A consulta excedeu o limite seguro; refine a busca.');}
  try{return JSON.parse(text);}catch{throw err('INVALID_RESPONSE','A fonte retornou dados ilegíveis. A última consulta válida foi preservada.');}
 }
 async function staticData(signal){
  const url=new URL(cfg().staticURL||'',root.location.href),scope=new URL('./',root.location.href);
  if(!cfg().staticURL||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname)||url.username||url.password||url.hash||url.search)throw err('SOURCE_DISABLED','A fonte de homologação não foi configurada para este endereço.');
  const response=await root.fetch(url.href,{signal,cache:'no-store',credentials:'omit',referrerPolicy:'strict-origin-when-cross-origin'});
  if(response.status===429){const retry=Number(response.headers.get('retry-after'));throw err('RATE_LIMITED','A fonte pediu uma pausa. Aguarde antes de consultar novamente.',{retryAfterSeconds:Number.isFinite(retry)?Math.min(3600,Math.max(1,retry)):60});}
  if(!response.ok)throw err(response.status===403?'SOURCE_DISABLED':'CONNECTION','Não consegui consultar a fonte de preços.');
  return limitedJSON(response,signal);
 }
 async function remoteData(q,signal){
  const cloud=root.RodagemCloudConfig;
  if(!cloud?.url||!cloud?.publishableKey||typeof root.supabase?.createClient!=='function')throw err('SOURCE_DISABLED','A consulta de postos ainda não foi configurada.');
  const url=new URL(cloud.url);
  if(url.protocol!=='https:'||!/^[-a-z0-9]+\.supabase\.co$/.test(url.hostname)||url.pathname!=='/'||url.search||url.hash||url.username||url.password||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(cloud.publishableKey))throw err('SOURCE_DISABLED','A configuração pública dos postos é inválida.');
  const identity=url.href+'|'+cloud.publishableKey;
  if(!sdk||sdkIdentity!==identity){sdk=root.supabase.createClient(url.href,cloud.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},db:{retry:false},global:{fetch:async(input,options={})=>{
   const response=await root.fetch(input,options);
   if(response.status===204)return response;
   const value=await limitedJSON(response,options.signal||new AbortController().signal);
   return new Response(JSON.stringify(value),{status:response.status,statusText:response.statusText,headers:response.headers});
  }}});sdkIdentity=identity;}
  const rounded=q.center?{latitude:Math.round(q.center.latitude*1000)/1000,longitude:Math.round(q.center.longitude*1000)/1000}:null;
  const result=await sdk.rpc('fuel_search_stations',{p_city:q.city||null,p_state:q.state,p_term:q.term||null,p_fuel:q.fuel,
   p_latitude:rounded?.latitude??null,p_longitude:rounded?.longitude??null,p_radius_km:q.radiusKm,p_limit:q.limit,p_offset:q.offset,p_sort:q.sort}).abortSignal(signal);
  if(result.error)throw err(result.status===429?'RATE_LIMITED':result.status===403?'SOURCE_DISABLED':'CONNECTION',result.status===429?'A fonte pediu uma pausa. Aguarde para consultar.':'A consulta de postos não está disponível agora.');
  if(new Blob([JSON.stringify(result.data)]).size>1048576)throw err('RESPONSE_LIMIT','A consulta excedeu o limite seguro.');
  return result.data;
 }
 async function query(input={}){
  if(cfg().enabled!==true)throw err('FEATURE_DISABLED','O Radar está desativado nesta instalação.');
  if(!root.RodagemFuelCore||!root.RodagemFuelGeo||!root.RodagemFuelCache)throw err('UNAVAILABLE','O Radar não foi carregado completamente. Reabra o app.');
  const q=queryParams(input),guard=context();guard();listen();cancel();
  const current=epoch,controller=new AbortController();active=controller;let expired=false;
  const abort=()=>controller.abort();input.signal?.addEventListener('abort',abort,{once:true});if(input.signal?.aborted)abort();
  const timeout=Number.isSafeInteger(cfg().timeoutMs)&&cfg().timeoutMs>=100&&cfg().timeoutMs<=30000?cfg().timeoutMs:10000;
  const timer=setTimeout(()=>{expired=true;controller.abort();},timeout);
  const check=()=>{guard();if(current!==epoch||input.signal?.aborted)throw err('ABORTED','Consulta cancelada.');};
  try{
   if(controller.signal.aborted)throw err('ABORTED','Consulta cancelada.');
   if(root.navigator?.onLine===false)throw err('CONNECTION','Sem internet para atualizar os preços.');
   let value;
   if(cfg().provider==='static')value=await staticData(controller.signal);
   else if(cfg().provider==='supabase')value=await remoteData(q,controller.signal);
   else throw err('SOURCE_DISABLED','A fonte oficial está desativada até a autorização de uso e a homologação.');
   check();if(expired)throw err('TIMEOUT','A consulta demorou para responder.');
   const dataset=root.RodagemFuelCache.validate(value),selected=select(dataset,q,cfg().provider==='static');
   const page=cfg().provider==='supabase'?pagination(value.pagination,q):selected.pagination;
   let cacheNotice=null,cacheStoredAt=null;
   try{const storedAt=Date.now();if(root.RodagemFuelCache.write(dataset,{now:storedAt}))cacheStoredAt=storedAt;else cacheNotice=root.RodagemFuelCache.privacy?.().offlineEnabled===false?'CACHE_DISABLED':'CACHE_NEWER';}
   catch(error){cacheNotice=error.code||'CACHE_STORAGE';}
   check();
   return{...selected,pagination:page,
    offline:false,fromCache:false,stale:false,cacheStoredAt,cacheNotice};
  }catch(error){
   check();
   if(input.signal?.aborted||controller.signal.aborted&&!expired||['ABORTED','STALE_CONTEXT','SOURCE_DISABLED'].includes(error.code))throw err(error.code==='SOURCE_DISABLED'?'SOURCE_DISABLED':'ABORTED',error.code==='SOURCE_DISABLED'?error.message:'Consulta cancelada.');
   const cached=root.RodagemFuelCache.read();
   if(cached){const subset=cfg().provider==='supabase',selected=select(cached.dataset,subset?{...q,offset:0}:q,true);
    if(subset)selected.pagination={...selected.pagination,hasMore:false,cacheOnly:true};
    return{...selected,offline:root.navigator?.onLine===false,fromCache:true,stale:true,cachedSubset:subset,cacheStoredAt:cached.storedAt,cacheExpired:cached.expired,errorCode:expired?'TIMEOUT':error.code||'CONNECTION'};}
   throw error.code?error:err(expired?'TIMEOUT':'CONNECTION',expired?'A consulta demorou para responder.':'Não consegui atualizar os preços. Você pode continuar usando os recursos financeiros.');
  }finally{clearTimeout(timer);input.signal?.removeEventListener('abort',abort);if(active===controller)active=null;}
 }
 root.RodagemFuelClient=Object.freeze({query,cancel});
 if(typeof module!=='undefined'&&module.exports)module.exports=root.RodagemFuelClient;
})(typeof window==='undefined'?globalThis:window);
