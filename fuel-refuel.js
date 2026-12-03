/* Handoff em memória. Valores só chegam ao formulário após confirmação; não salva. */
(function(root){
 'use strict';
 let selected=null,serial=0,card,paid,quantity,status,observed;
 const el=id=>root.document.getElementById(id),fail=(code,message)=>Object.assign(new Error(message),{code});
 const enabled=()=>root.RodagemFuelConfig?.enabled===true;
 function check(){if(!enabled())throw fail('FEATURE_DISABLED','O Radar está desativado.');root.RodagemProfiles?.assertCurrent();}
 const node=(tag,text)=>{const n=root.document.createElement(tag);if(text)n.textContent=text;return n;};
 function clear(){serial++;selected=null;if(card){card.hidden=true;paid.value='';quantity.value='';status.textContent='';}}
 function snapshot(form){return [...form.querySelectorAll('input,select')].map(n=>[n.name,n.value]);}
 function mount(){
  if(card)return;
  card=node('section');card.id='radar-abastecimento-contexto';card.className='card';card.hidden=true;
  card.setAttribute('aria-labelledby','radar-abastecimento-titulo');const title=node('h2','Posto escolhido no Radar');title.id='radar-abastecimento-titulo';
  observed=node('p');observed.id='radar-preco-observado';
  card.append(title,observed,node('p','Confira o preço efetivamente pago e a quantidade. Ver um preço não registra gasto; data, hodômetro e tanque continuam sob sua confirmação.'));
  const label=node('label','Preço efetivamente pago por litro (R$)');paid=node('input');paid.id='radar-preco-pago';paid.inputMode='decimal';paid.autocomplete='off';label.append(paid);
  const qlabel=node('label','Quantidade efetivamente abastecida (L)');quantity=node('input');quantity.id='radar-quantidade-paga';quantity.inputMode='decimal';quantity.autocomplete='off';qlabel.append(quantity);
  const apply=node('button','Conferir total e preencher o formulário');apply.type='button';apply.className='button secondary';apply.id='radar-aplicar-abastecimento';
  const dismiss=node('button','Dispensar sugestão');dismiss.type='button';dismiss.className='text-button';dismiss.addEventListener('click',clear);
  status=node('p');status.id='radar-abastecimento-status';status.className='hint';status.setAttribute('role','status');
  card.append(label,qlabel,apply,dismiss,status);el('posto').before(card);
  apply.addEventListener('click',()=>applyToForm().catch(e=>{status.textContent=e.message;}));
 }
 async function prefill(value){
  check();const station=root.RodagemFuelCore.validateStation(value?.station);
  const observation=root.RodagemFuelCore.validateObservation(value?.observation,{stationId:station.id});
  const profile=typeof perfilRodagem==='undefined'?null:perfilRodagem;
  if(observation.unit!=='L'||profile&&!root.RodagemFuelCore.compatibility(profile).fuels.includes(observation.fuel))throw fail('INCOMPATIBLE_UNIT','Este formulário é exclusivo para litros compatíveis com seu veículo. Para GNV, use o gasto no Fechamento.');
  mount();serial++;selected={station,observation,profileId:root.RodagemProfiles?.current().id};
  observed.textContent=station.name+' · '+root.RodagemFuelCore.formatPrice(observation.priceMicros,observation.unit)+' · observado em '+observation.observedOn+'. O preço no caixa pode ser diferente.';
  paid.value='';quantity.value='';status.textContent='Os campos já preenchidos no formulário foram mantidos.';card.hidden=false;
  if(typeof abrir==='function')abrir('consumo');
  return {stationId:station.id,changedFinancialData:false};
 }
 async function applyToForm(){
  check();if(!selected)throw fail('STALE_CONTEXT','Escolha novamente um posto no Radar.');
  const price=root.RodagemFuelCore.parsePrice(paid.value),amount=quantity.value.trim();
  if(!/^\d{1,7}(?:[,.]\d{1,3})?$/.test(amount))throw fail('INVALID_DATA','Informe a quantidade em litros com até três casas decimais.');
  const [whole,fraction='']=amount.replace(',','.').split('.'),milli=Number(whole)*1000+Number(fraction.padEnd(3,'0'));
  if(!Number.isSafeInteger(milli)||milli<1||milli>1e10)throw fail('INVALID_DATA','Quantidade fora do limite seguro.');
  const cents=Number((BigInt(price)*BigInt(milli)+5000000n)/10000000n);
  if(!Number.isSafeInteger(cents)||cents>1e10)throw fail('INVALID_DATA','O total excede o limite do formulário.');
  const form=el('posto'),before=JSON.stringify(snapshot(form)),attempt=serial,actualPrice=paid.value,actualQuantity=quantity.value;
  if(typeof conferirVersao==='function')conferirVersao();
  const total=Math.floor(cents/100)+','+String(cents%100).padStart(2,'0');
  if(typeof confirmar!=='function'||!await confirmar('Conferiu o preço e a quantidade efetivamente pagos? Preencher '+amount+' L e total de R$ '+total+' no formulário? Os campos de quantidade e valor serão substituídos. Nada será salvo até você concluir o abastecimento.'))return null;
  check();if(attempt!==serial||!selected||paid.value!==actualPrice||quantity.value!==actualQuantity||before!==JSON.stringify(snapshot(form)))throw fail('CONFLICT','Os campos mudaram durante a confirmação. Confira novamente antes de preencher.');
  if(typeof conferirVersao==='function')conferirVersao();
  form.elements.litros.value=Math.floor(milli/1000)+','+String(milli%1000).padStart(3,'0');form.elements.valor.value=total;
  for(const field of [form.elements.litros,form.elements.valor])field.dispatchEvent(new Event('input',{bubbles:true}));
  status.textContent='Quantidade e total preenchidos. Confira data, hodômetro e tanque e salve pelo formulário habitual. O preço não foi compartilhado.';
  selected.applied={priceMicros:price,litersMilli:milli,totalCents:cents};
  return {litersMilli:milli,totalCents:cents,saved:false};
 }
 root.RodagemFuelRefuel=Object.freeze({prefill,clear,applyToForm});
 if(enabled()){
  for(const name of ['rodagem:profile-will-change','rodagem:profile-stale','rodagem:device-data-changed'])root.document.addEventListener(name,clear);
  let uid; if(root.RodagemCloud?.configured?.())root.RodagemCloud.onAuth((_event,session)=>{const next=session?.user?.id||null;if(uid!==undefined&&uid!==next)clear();uid=next;});
  root.document.addEventListener('rodagem:changed',()=>{
   if(selected?.applied&&status)status.textContent='Consulte o Histórico para conferir seus lançamentos; conclua o formulário habitual se necessário. O preço não foi compartilhado.';
  });
 }
})(typeof window==='undefined'?globalThis:window);
