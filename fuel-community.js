/* Contribuição voluntária mínima. Nunca extrai ou envia dados financeiros. */
(function(root){
 'use strict';
 const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 const error=(code,message)=>Object.assign(new Error(message),{code});
 let busy=false;
 function enabled(){if(root.RodagemFuelConfig?.enabled!==true||root.RodagemFuelConfig.communityEnabled!==true)throw error('FEATURE_DISABLED','O compartilhamento comunitário permanece desativado até a homologação.');}
 function input(value,allowed){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!allowed.includes(k)))throw error('INVALID_DATA','Envie somente os dados do preço e seu consentimento.');
 }
 async function run(name,params){
  enabled();if(busy)throw error('BUSY','Aguarde o envio anterior.');
  if(!root.RodagemCloud?.verifySession||!root.RodagemCloud?.call)throw error('AUTH_REQUIRED','Entre com uma conta verificada antes de contribuir.');
  busy=true;
  try{root.RodagemProfiles?.assertCurrent();const session=await root.RodagemCloud.verifySession();root.RodagemProfiles?.assertCurrent();
   if(!UUID.test(session?.user?.id||''))throw error('AUTH_REQUIRED','Entre com uma conta verificada antes de contribuir.');
   const response=await root.RodagemCloud.call(name,params,session.user.id);root.RodagemProfiles?.assertCurrent();
   // Somente recibo confirmado: descarta identidade e campos externos extras.
   if(name==='fuel_denounce_observation'){
    if(response?.received!==true)throw error('INVALID_RESPONSE','O servidor não confirmou a denúncia. Confira antes de tentar novamente.');
    return Object.freeze({received:true});
   }
   const id=response?.id||response?.reportId;
   if(!UUID.test(id||'')||!['pending','flagged'].includes(response?.status))throw error('INVALID_RESPONSE','O servidor não confirmou a contribuição. Confira antes de tentar novamente.');
   return Object.freeze({id,status:response.status,revision:Number.isSafeInteger(response.revision)&&response.revision>=1?response.revision:null});
  }finally{busy=false;}
 }
 async function submit(value){
  enabled();input(value,['stationId','fuel','unit','priceMicros','observedAt','consent']);
  if(value.consent!==true||!UUID.test(value.stationId||''))throw error('INVALID_DATA','Confirme o compartilhamento e o estabelecimento.');
  const now=new Date().toISOString();
  const observation=root.RodagemFuelCore.validateObservation({id:'11111111-1111-4111-8111-111111111111',stationId:value.stationId,
   fuel:value.fuel,unit:value.unit,priceMicros:value.priceMicros,observedOn:String(value.observedAt||'').slice(0,10),observedAt:value.observedAt,
   importedAt:now,sourceId:'community',validationStatus:'pending',conditions:null});
  if(!observation.observedAt)throw error('INVALID_DATA','Informe a data e o horário em que o preço foi observado.');
  return run('fuel_submit_report',{p_station_id:observation.stationId,p_fuel:observation.fuel,p_unit:observation.unit,
   p_price_micros:observation.priceMicros,p_observed_at:observation.observedAt,p_consent:true});
 }
 async function denounce(value){
  enabled();input(value,['observationId','reason','consent']);
  if(value.consent!==true||!UUID.test(value.observationId||'')||typeof value.reason!=='string'||value.reason.trim().length<5||value.reason.length>300||/[\u0000-\u001f]/.test(value.reason))throw error('INVALID_DATA','Confirme a denúncia e informe um motivo breve, sem dados pessoais.');
  return run('fuel_denounce_observation',{p_observation_id:value.observationId,p_reason:value.reason.trim()});
 }
 root.RodagemFuelCommunity=Object.freeze({submit,denounce});
 if(typeof module!=='undefined'&&module.exports)module.exports=root.RodagemFuelCommunity;
})(typeof window==='undefined'?globalThis:window);
