-- Radar de Combustível: isolated data plane. No existing app table/function is changed.
-- All public sources start unpublished and without redistribution authorization.
-- Applying this file to production requires a separate, explicit approval.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

create schema if not exists fuel_private;
revoke all on schema fuel_private from public,anon,authenticated;

create table if not exists public.fuel_data_sources (
 id text primary key check(id ~ '^[a-z][a-z0-9-]{1,49}$'),
 label text not null check(length(label) between 1 and 120),
 url text not null check(length(url)<=500 and url ~ '^https://'),
 kind text not null check(kind in ('official','community')),
 synthetic boolean not null default false,
 freshness_hours integer not null check(freshness_hours between 1 and 8760),
 license_note text not null default '' check(length(license_note)<=1000),
 redistribution_allowed boolean not null default false,
 published boolean not null default false,
 created_at timestamptz not null default now()
);
create table if not exists public.fuel_stations (
 id uuid primary key,
 cnpj text unique check(cnpj is null or cnpj ~ '^[A-Z0-9]{12}[0-9]{2}$'),
 official_id text check(official_id is null or length(official_id) between 1 and 100),
 name text not null check(length(name) between 1 and 180),
 legal_name text not null default '' check(length(legal_name)<=180),
 brand text not null default '' check(length(brand)<=100),
 street text not null default '' check(length(street)<=180),
 street_number text not null default '' check(length(street_number)<=30),
 district text not null default '' check(length(district)<=100),
 city text not null check(length(city) between 1 and 100 and city=upper(city)),
 state text not null check(state ~ '^[A-Z]{2}$'),
 ibge_code text check(ibge_code is null or ibge_code ~ '^[0-9]{7}$'),
 latitude double precision,
 longitude double precision,
 coordinate_source text check(coordinate_source is null or length(coordinate_source)<=160),
 coordinate_confidence text not null default 'unknown' check(coordinate_confidence in ('declared','official','unknown')),
 coordinate_metadata jsonb,
 status text not null default 'unknown' check(status in ('active','inactive','unknown')),
 source_id text not null references public.fuel_data_sources(id),
 published boolean not null default false,
 imported_at timestamptz not null default now(),
 unique(id,cnpj),
 check(cnpj is not null or official_id is not null),
 check((latitude is null)=(longitude is null)),
 check((latitude is null and longitude is null) or
   (latitude between -90 and 90 and longitude between -180 and 180
    and latitude not in ('NaN'::float8,'Infinity'::float8,'-Infinity'::float8)
    and longitude not in ('NaN'::float8,'Infinity'::float8,'-Infinity'::float8)
    and coordinate_metadata is not null and coordinate_metadata ? 'srid'
    and coordinate_metadata->>'srid' in ('EPSG:4326','EPSG:4674')
    and coordinate_source is not null)),
 check(coordinate_metadata is null or jsonb_typeof(coordinate_metadata)='object' and octet_length(coordinate_metadata::text)<=2048)
);
create table if not exists public.fuel_price_observations (
 id uuid primary key,
 station_id uuid not null references public.fuel_stations(id),
 station_cnpj text not null,
 fuel text not null check(fuel in ('gasolina-comum','gasolina-aditivada','etanol','diesel-s10','diesel-s500','gnv')),
 unit text not null check(unit in ('L','M3')),
 price_micros bigint not null check(price_micros between 1 and 1000000000),
 observed_on date not null check(observed_on between date '1900-01-01' and date '2200-01-01'),
 observed_at timestamptz,
 imported_at timestamptz not null,
 source_id text not null references public.fuel_data_sources(id),
 validation_status text not null check(validation_status in ('validated','pending','flagged','rejected')),
 conditions text check(conditions is null or length(conditions)<=240),
 published boolean not null default false,
 foreign key(station_id,station_cnpj) references public.fuel_stations(id,cnpj),
 unique nulls not distinct(source_id,station_id,fuel,observed_on,observed_at,price_micros),
 check((fuel='gnv' and unit='M3') or (fuel<>'gnv' and unit='L')),
 check(observed_at is null or (observed_at at time zone 'America/Sao_Paulo')::date=observed_on)
);

create index if not exists fuel_stations_city_idx on public.fuel_stations(state,city,id) where published;
create index if not exists fuel_stations_geo_idx on public.fuel_stations(latitude,longitude) where published and latitude is not null;
create index if not exists fuel_observations_latest_idx on public.fuel_price_observations(station_id,fuel,source_id,observed_on desc,observed_at desc,imported_at desc) where published and validation_status='validated';

create table if not exists fuel_private.settings (
 singleton boolean primary key default true check(singleton),
 community_enabled boolean not null default false,
 reports_per_hour integer not null default 3 check(reports_per_hour between 1 and 10),
 min_price_micros bigint not null default 500000 check(min_price_micros>0),
 max_price_micros bigint not null default 50000000 check(max_price_micros>min_price_micros),
 retention_days integer not null default 90 check(retention_days between 7 and 365)
);
insert into fuel_private.settings(singleton) values(true) on conflict do nothing;
create table if not exists fuel_private.import_runs (
 id uuid primary key,
 source_id text not null references public.fuel_data_sources(id),
 checksum text not null check(checksum ~ '^[0-9a-f]{64}$'),
 origin_url text not null check(length(origin_url)<=1000 and origin_url ~ '^https://'),
 expected_stations integer not null check(expected_stations between 0 and 250000),
 expected_observations integer not null check(expected_observations between 0 and 3000000),
 status text not null default 'staging' check(status in ('staging','published','failed')),
 started_at timestamptz not null default now(),
 completed_at timestamptz,
 error_code text check(error_code is null or error_code ~ '^[A-Z0-9_]{1,40}$'),
 unique(source_id,checksum)
);
create table if not exists fuel_private.station_stage (
 run_id uuid not null references fuel_private.import_runs(id),
 id uuid not null,
 data jsonb not null check(jsonb_typeof(data)='object' and octet_length(data::text)<=8192),
 primary key(run_id,id)
);
create table if not exists fuel_private.observation_stage (
 run_id uuid not null references fuel_private.import_runs(id),
 id uuid not null,
 data jsonb not null check(jsonb_typeof(data)='object' and octet_length(data::text)<=4096),
 primary key(run_id,id)
);
create table if not exists fuel_private.moderators (
 user_id uuid primary key references auth.users(id) on delete cascade,
 active boolean not null default true
);
create table if not exists fuel_private.price_reports (
 id uuid primary key default gen_random_uuid(),
 user_id uuid references auth.users(id) on delete set null,
 station_id uuid not null references public.fuel_stations(id),
 fuel text not null check(fuel in ('gasolina-comum','gasolina-aditivada','etanol','diesel-s10','diesel-s500','gnv')),
 unit text not null check((fuel='gnv' and unit='M3') or(fuel<>'gnv' and unit='L')),
 price_micros bigint not null check(price_micros between 1 and 1000000000),
 observed_at timestamptz not null,
 created_at timestamptz not null default now(),
 status text not null default 'pending' check(status in ('pending','flagged','approved','rejected')),
 observation_id uuid references public.fuel_price_observations(id),
 revision bigint not null default 1 check(revision>0),
 check(observed_at between timestamptz '2000-01-01' and timestamptz '2200-01-01')
);
create index if not exists fuel_reports_rate_idx on fuel_private.price_reports(user_id,created_at desc);
create table if not exists fuel_private.report_events (
 id bigint generated always as identity primary key,
 report_id uuid not null references fuel_private.price_reports(id),
 actor_id uuid references auth.users(id) on delete set null,
 action text not null check(action in ('submitted','flagged','approved','rejected','denounced')),
 reason text check(reason is null or length(reason)<=240),
 created_at timestamptz not null default now()
);
create table if not exists fuel_private.denunciations (
 id uuid primary key default gen_random_uuid(),
 report_id uuid not null references fuel_private.price_reports(id),
 user_id uuid references auth.users(id) on delete set null,
 reason text check(reason is null or length(reason) between 5 and 240),
 created_at timestamptz not null default now(),
 unique(report_id,user_id)
);

alter table public.fuel_data_sources enable row level security;
alter table public.fuel_data_sources force row level security;
alter table public.fuel_stations enable row level security;
alter table public.fuel_stations force row level security;
alter table public.fuel_price_observations enable row level security;
alter table public.fuel_price_observations force row level security;
drop policy if exists fuel_sources_public_read on public.fuel_data_sources;
create policy fuel_sources_public_read on public.fuel_data_sources for select to anon,authenticated using(published and redistribution_allowed);
drop policy if exists fuel_stations_public_read on public.fuel_stations;
create policy fuel_stations_public_read on public.fuel_stations for select to anon,authenticated using(published and status<>'inactive' and exists(select 1 from public.fuel_data_sources s where s.id=source_id));
drop policy if exists fuel_observations_public_read on public.fuel_price_observations;
create policy fuel_observations_public_read on public.fuel_price_observations for select to anon,authenticated using(published and validation_status='validated' and exists(select 1 from public.fuel_data_sources s where s.id=source_id) and exists(select 1 from public.fuel_stations s where s.id=station_id));
revoke all on public.fuel_data_sources,public.fuel_stations,public.fuel_price_observations from public,anon,authenticated;
grant select on public.fuel_data_sources,public.fuel_stations,public.fuel_price_observations to anon,authenticated;
do $fuel_private_rls$
declare item record;
begin
 for item in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='fuel_private' and c.relkind='r' loop
  execute format('alter table fuel_private.%I enable row level security',item.relname);
  execute format('alter table fuel_private.%I force row level security',item.relname);
  execute format('revoke all on fuel_private.%I from public,anon,authenticated',item.relname);
 end loop;
end; $fuel_private_rls$;
revoke all on all sequences in schema fuel_private from public,anon,authenticated;

insert into public.fuel_data_sources(id,label,url,kind,freshness_hours,license_note) values
 ('anp-registry','Cadastro de revendedores ANP','https://revendedoresapi.anp.gov.br/swagger/index.html','official',336,'Uso comercial e redistribuição exigem esclarecimento e autorização; exposição inicialmente desativada.'),
 ('anp-lpc','Pesquisa de preços ANP','https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis','official',168,'Pesquisa amostral; não é tempo real. Licença para redistribuição comercial pendente.'),
 ('community','Relatos da comunidade','https://lesmoboy.github.io/meu-primeiro-app/privacidade.html','community',24,'Contribuição e publicação desativadas até homologação de autenticação, moderação, abuso e privacidade.')
on conflict(id) do nothing;

-- Import functions are invoker-only and not executable by application roles.
create or replace function fuel_private.begin_import(p_run_id uuid,p_source_id text,p_checksum text,p_origin_url text,p_expected_stations integer,p_expected_observations integer)
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
declare existing fuel_private.import_runs%rowtype;
begin
 if p_run_id is null or not exists(select 1 from public.fuel_data_sources where id=p_source_id and kind='official') then raise exception using errcode='22023',message='Fonte oficial ou importação inválida.'; end if;
 perform pg_advisory_xact_lock(hashtextextended('fuel-import-start:'||p_source_id||':'||coalesce(p_checksum,''),0));
 select * into existing from fuel_private.import_runs where source_id=p_source_id and checksum=p_checksum for update;
 if found then
  if existing.id<>p_run_id then raise exception using errcode='22023',message='Use o identificador determinístico da importação já conhecida.'; end if;
  if existing.expected_stations<>p_expected_stations or existing.expected_observations<>p_expected_observations then raise exception using errcode='22023',message='A contagem esperada da importação mudou.'; end if;
  return jsonb_build_object('runId',existing.id,'status',case when existing.status='published' then 'unchanged' else existing.status end);
 end if;
 insert into fuel_private.import_runs(id,source_id,checksum,origin_url,expected_stations,expected_observations)
 values(p_run_id,p_source_id,p_checksum,p_origin_url,p_expected_stations,p_expected_observations);
 return jsonb_build_object('runId',p_run_id,'status','staging');
end; $$;

create or replace function fuel_private.stage_import_batch(p_run_id uuid,p_stations jsonb,p_observations jsonb)
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
declare run fuel_private.import_runs%rowtype; item jsonb; entity_id uuid; previous jsonb;
begin
 select * into run from fuel_private.import_runs where id=p_run_id for update;
 if not found then raise exception using errcode='22023',message='Importação desconhecida.'; end if;
 if run.status='published' then return jsonb_build_object('status','unchanged'); end if;
 if run.status<>'staging' or jsonb_typeof(p_stations) is distinct from 'array' or jsonb_typeof(p_observations) is distinct from 'array' or jsonb_array_length(p_stations)>500 or jsonb_array_length(p_observations)>500 or octet_length(p_stations::text)+octet_length(p_observations::text)>2097152 then raise exception using errcode='22023',message='Lote de importação inválido ou excessivo.'; end if;
 for item in select value from jsonb_array_elements(p_stations) loop
  entity_id:=(item->>'id')::uuid;
  select data into previous from fuel_private.station_stage where run_id=p_run_id and id=entity_id;
  if found and previous<>item then raise exception using errcode='22023',message='Cadastro duplicado com conteúdo divergente.'; end if;
  insert into fuel_private.station_stage(run_id,id,data) values(p_run_id,entity_id,item) on conflict do nothing;
 end loop;
 for item in select value from jsonb_array_elements(p_observations) loop
  entity_id:=(item->>'id')::uuid;
  select data into previous from fuel_private.observation_stage where run_id=p_run_id and id=entity_id;
  if found and previous<>item then raise exception using errcode='22023',message='Observação duplicada com conteúdo divergente.'; end if;
  insert into fuel_private.observation_stage(run_id,id,data) values(p_run_id,entity_id,item) on conflict do nothing;
 end loop;
 if (select count(*) from fuel_private.station_stage where run_id=p_run_id)>run.expected_stations or (select count(*) from fuel_private.observation_stage where run_id=p_run_id)>run.expected_observations then raise exception using errcode='22023',message='Lotes excedem a contagem validada.'; end if;
 return jsonb_build_object('status','staging','stations',(select count(*) from fuel_private.station_stage where run_id=p_run_id),'observations',(select count(*) from fuel_private.observation_stage where run_id=p_run_id));
end; $$;

create or replace function fuel_private.finalize_import(p_run_id uuid)
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
declare run fuel_private.import_runs%rowtype; row record; v jsonb; known public.fuel_stations%rowtype; station_id uuid; source_id text;
begin
 select * into run from fuel_private.import_runs where id=p_run_id for update;
 if not found then raise exception using errcode='22023',message='Importação desconhecida.'; end if;
 if run.status='published' then return jsonb_build_object('runId',run.id,'status','unchanged'); end if;
 perform pg_advisory_xact_lock(hashtextextended('fuel-import:'||run.source_id,0));
 if run.status<>'staging' or (select count(*) from fuel_private.station_stage where run_id=p_run_id)<>run.expected_stations or (select count(*) from fuel_private.observation_stage where run_id=p_run_id)<>run.expected_observations then raise exception using errcode='22023',message='Importação parcial não pode substituir a base válida.'; end if;
 for row in select data from fuel_private.station_stage where run_id=p_run_id order by id loop
  v:=row.data; station_id:=(v->>'id')::uuid; source_id:=coalesce(v->>'sourceId',run.source_id);
  if jsonb_typeof(v->'address') is distinct from 'object' or source_id<>run.source_id or v->>'cnpj' is not null and v->>'cnpj' !~ '^[A-Z0-9]{12}[0-9]{2}$' then raise exception using errcode='22023',message='Cadastro ou origem da estação inválidos.'; end if;
  select * into known from public.fuel_stations where id=station_id or cnpj=v->>'cnpj' for update;
  if found and (known.id<>station_id or known.cnpj is distinct from (v->>'cnpj')) then raise exception using errcode='22023',message='O cadastro não corresponde ao identificador oficial.'; end if;
  insert into public.fuel_stations(id,cnpj,official_id,name,legal_name,brand,street,street_number,district,city,state,ibge_code,latitude,longitude,coordinate_source,coordinate_confidence,coordinate_metadata,status,source_id,published,imported_at)
  values(station_id,v->>'cnpj',v->>'officialId',v->>'name',coalesce(v->>'legalName',''),coalesce(v->>'brand',''),coalesce(v#>>'{address,street}',''),coalesce(v#>>'{address,number}',''),coalesce(v#>>'{address,district}',''),upper(v#>>'{address,city}'),v#>>'{address,state}',v#>>'{address,ibgeCode}',(v->>'latitude')::float8,(v->>'longitude')::float8,v->>'coordinateSource',coalesce(v->>'coordinateConfidence','unknown'),nullif(v->'coordinateMetadata','null'::jsonb),coalesce(v->>'status','unknown'),source_id,true,run.started_at)
  on conflict(id) do update set name=excluded.name,legal_name=excluded.legal_name,brand=excluded.brand,street=excluded.street,street_number=excluded.street_number,district=excluded.district,city=excluded.city,state=excluded.state,ibge_code=coalesce(excluded.ibge_code,public.fuel_stations.ibge_code),latitude=coalesce(excluded.latitude,public.fuel_stations.latitude),longitude=coalesce(excluded.longitude,public.fuel_stations.longitude),coordinate_source=coalesce(excluded.coordinate_source,public.fuel_stations.coordinate_source),coordinate_confidence=case when excluded.latitude is not null then excluded.coordinate_confidence else public.fuel_stations.coordinate_confidence end,coordinate_metadata=coalesce(excluded.coordinate_metadata,public.fuel_stations.coordinate_metadata),status=case when excluded.status='unknown' then public.fuel_stations.status else excluded.status end,imported_at=excluded.imported_at
  where public.fuel_stations.source_id=excluded.source_id and public.fuel_stations.imported_at<=excluded.imported_at;
 end loop;
 for row in select data from fuel_private.observation_stage where run_id=p_run_id order by id loop
  v:=row.data;
  if coalesce(v->>'sourceId',run.source_id)<>run.source_id or v->>'validationStatus' is distinct from 'validated' or jsonb_typeof(v->'priceMicros') is distinct from 'number' or (v->>'priceMicros') !~ '^[0-9]+$' or v->>'stationCnpj' is null then raise exception using errcode='22023',message='Observação oficial ou associação inválida.'; end if;
  -- Check the association before ON CONFLICT can classify an identical-price
  -- row as a duplicate; FK checks alone may be skipped on a conflicting insert.
  if not exists(select 1 from public.fuel_stations s where s.id=(v->>'stationId')::uuid and s.cnpj=v->>'stationCnpj') then
   raise exception using errcode='22023',message='O CNPJ da observação não corresponde ao posto.'; end if;
  if exists(select 1 from public.fuel_price_observations o where o.id=(v->>'id')::uuid and
    (o.station_id<>(v->>'stationId')::uuid or o.station_cnpj<>v->>'stationCnpj' or o.fuel<>v->>'fuel'
     or o.unit is distinct from (v->>'unit') or o.price_micros<>(v->>'priceMicros')::bigint
     or o.observed_on<>(v->>'observedOn')::date or o.observed_at is distinct from ((v->>'observedAt')::timestamptz)
     or o.conditions is distinct from (v->>'conditions') or o.source_id<>run.source_id)) then
    raise exception using errcode='22023',message='Identificador de observação divergente.'; end if;
  insert into public.fuel_price_observations(id,station_id,station_cnpj,fuel,unit,price_micros,observed_on,observed_at,imported_at,source_id,validation_status,conditions,published)
  values((v->>'id')::uuid,(v->>'stationId')::uuid,v->>'stationCnpj',v->>'fuel',v->>'unit',(v->>'priceMicros')::bigint,(v->>'observedOn')::date,(v->>'observedAt')::timestamptz,coalesce((v->>'importedAt')::timestamptz,run.started_at),run.source_id,'validated',v->>'conditions',true)
  on conflict do nothing;
 end loop;
 update fuel_private.import_runs set status='published',completed_at=clock_timestamp() where id=p_run_id;
 return jsonb_build_object('runId',p_run_id,'status','published','stations',run.expected_stations,'observations',run.expected_observations);
end; $$;

-- Explicitly invoked by an authorized database operator; no remote schedule is
-- installed. Preserve public observations and private history, redact expired
-- identity links and free-text reasons that could contain personal data.
create or replace function fuel_private.redact_expired_identities()
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
declare days integer; cutoff timestamptz; reports integer; events integer; denunciations integer;
begin
 select retention_days into days from fuel_private.settings where singleton for share;
 if days is null or days not between 7 and 365 then raise exception using errcode='55000',message='Revise a política de retenção antes de anonimizar vínculos.'; end if;
 cutoff:=clock_timestamp()-make_interval(days=>days);
 update fuel_private.price_reports set user_id=null where created_at<cutoff and user_id is not null;
 get diagnostics reports=row_count;
 update fuel_private.report_events set actor_id=null,reason=null where created_at<cutoff and(actor_id is not null or reason is not null);
 get diagnostics events=row_count;
 update fuel_private.denunciations set user_id=null,reason=null where created_at<cutoff and(user_id is not null or reason is not null);
 get diagnostics denunciations=row_count;
 return jsonb_build_object('reportsRedacted',reports,'eventsRedacted',events,'denunciationsRedacted',denunciations,'cutoff',cutoff);
end; $$;

-- The query remains INVOKER: RLS decides which licensed/published rows exist.
-- Straight-line distances are query results only, not travel/detour distances.
create or replace function public.fuel_search_stations(p_city text default null,p_state text default null,p_term text default null,p_fuel text default null,p_latitude double precision default null,p_longitude double precision default null,p_radius_km double precision default 5,p_limit integer default 50,p_offset integer default 0,p_sort text default 'price')
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare use_center boolean; angular float8; lat_delta float8; lon_delta float8; output jsonb;
begin
 p_city:=translate(upper(trim(p_city)),'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','AAAAAEEEEIIIIOOOOOUUUUC');
 use_center:=p_latitude is not null or p_longitude is not null;
 if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset not between 0 and 5000
  or p_sort is null or p_sort not in ('price','distance','updated','name')
  or coalesce(length(p_term),0)>120 or coalesce(length(p_city),0)>100
  or (p_state is not null and p_state !~ '^[A-Z]{2}$')
  or coalesce(p_term,'') ~ '[[:cntrl:]]' or coalesce(p_city,'') ~ '[[:cntrl:]]' then
   raise exception using errcode='22023',message='Consulta fora dos limites permitidos.'; end if;
 if p_fuel is not null and p_fuel not in ('gasolina-comum','gasolina-aditivada','etanol','diesel-s10','diesel-s500','gnv') then
   raise exception using errcode='22023',message='Combustível incompatível.'; end if;
 if p_sort='price' and p_fuel is null then
   raise exception using errcode='22023',message='Escolha um combustível para comparar preços na mesma unidade.'; end if;
 if p_sort='distance' and not use_center then
   raise exception using errcode='22023',message='A distância em linha reta exige uma localização pontual.'; end if;
 if use_center then
  if p_latitude is null or p_longitude is null or p_latitude not between -90 and 90 or p_longitude not between -180 and 180
    or p_latitude='NaN'::float8 or p_longitude='NaN'::float8 or p_radius_km is null or p_radius_km not between 0.1 and 50 or p_radius_km='NaN'::float8 then
   raise exception using errcode='22023',message='Localização ou raio inválidos.'; end if;
  angular:=p_radius_km*1000.0/6371008.8;
  lat_delta:=degrees(angular)+0.00000001;
  if p_latitude-lat_delta<=-90 or p_latitude+lat_delta>=90 then lon_delta:=180;
  else lon_delta:=degrees(asin(least(1.0,sin(angular)/cos(radians(p_latitude)))))+0.00000001; end if;
 elsif nullif(trim(p_city),'') is null or p_state is null then
  raise exception using errcode='22023',message='Informe município e UF ou use uma localização pontual.';
 end if;
 with bounded as materialized (
  select s.*,case when use_center and s.latitude is not null then 6371008.8*2*asin(sqrt(least(1.0,greatest(0.0,
   power(sin(radians(s.latitude-p_latitude)/2),2)+cos(radians(p_latitude))*cos(radians(s.latitude))*power(sin(radians(s.longitude-p_longitude)/2),2))))) else null end as distance_meters
  from public.fuel_stations s
  where (nullif(trim(p_city),'') is null or s.city=upper(trim(p_city))) and (p_state is null or s.state=p_state)
  and (nullif(trim(p_term),'') is null or position(translate(lower(trim(p_term)),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc') in translate(lower(s.name||' '||s.street||' '||s.district||' '||coalesce(s.cnpj,'')),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'))>0)
  and (not use_center or s.latitude between greatest(-90.0,p_latitude-lat_delta) and least(90.0,p_latitude+lat_delta)
   and (lon_delta>=180 or (p_longitude-lon_delta>=-180 and p_longitude+lon_delta<=180 and s.longitude between p_longitude-lon_delta and p_longitude+lon_delta)
    or (p_longitude-lon_delta< -180 and (s.longitude>=p_longitude-lon_delta+360 or s.longitude<=p_longitude+lon_delta))
    or (p_longitude+lon_delta>180 and(s.longitude>=p_longitude-lon_delta or s.longitude<=p_longitude+lon_delta-360))))
 ), ranked as materialized (
  select s.*,o.price,o.observed_on from bounded s
  left join lateral (
   with latest_day as (
    select x.*,d.kind,dense_rank() over(partition by x.source_id,x.fuel order by x.observed_on desc,x.observed_at desc nulls last) as effective_rank
    from public.fuel_price_observations x join public.fuel_data_sources d on d.id=x.source_id
    where x.station_id=s.id and (p_fuel is null or x.fuel=p_fuel)
   ), candidates as (
    select x.*,dense_rank() over(order by case when kind='official' then 0 else 1 end,observed_on desc,observed_at desc nulls last) as selection_rank
    from latest_day x where effective_rank=1
   )
   select case when count(distinct c.price_micros)=1 then min(c.price_micros) else null end as price,max(c.observed_on) as observed_on
   from candidates c where selection_rank=1
  )o on true
  where not use_center or s.distance_meters<=p_radius_km*1000+0.000001
  order by case when p_sort='price' then o.price end asc nulls last,
   case when p_sort='distance' then s.distance_meters end asc nulls last,
   case when p_sort='updated' then o.observed_on end desc nulls last,
   case when p_sort='name' then s.name end,s.id limit p_limit+1 offset p_offset
 ), chosen as (select * from ranked limit p_limit)
 select jsonb_build_object('version',1,'generatedAt',to_char(current_timestamp at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
 'sources',coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label,'url',url,'kind',kind,'freshnessHours',freshness_hours,
   'synthetic',synthetic,'redistributionAllowed',redistribution_allowed) order by id) from public.fuel_data_sources),'[]'::jsonb),
 'stations',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'cnpj',s.cnpj,'name',s.name,'legalName',s.legal_name,'brand',s.brand,
   'address',jsonb_build_object('street',s.street,'number',s.street_number,'district',s.district,'city',s.city,'state',s.state,'ibgeCode',s.ibge_code),
   'latitude',s.latitude,'longitude',s.longitude,'coordinateSource',s.coordinate_source,'coordinateConfidence',s.coordinate_confidence,
   'coordinateMetadata',s.coordinate_metadata,'status',s.status,'sourceId',s.source_id,'distanceMeters',s.distance_meters,'distanceKind','straight-line',
   'observations',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'stationId',x.station_id,'fuel',x.fuel,'unit',x.unit,
    'priceMicros',x.price_micros,'observedOn',to_char(x.observed_on,'YYYY-MM-DD'),'observedAt',case when x.observed_at is null then null else
    to_char(x.observed_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') end,
    'importedAt',to_char(x.imported_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'sourceId',x.source_id,
    'validationStatus',x.validation_status,'conditions',x.conditions) order by x.fuel,x.source_id,x.price_micros)
    from (
     select t.* from (
      select o.*,dense_rank() over(partition by o.source_id,o.fuel order by o.observed_on desc,o.observed_at desc nulls last) as effective_rank,
       row_number() over(partition by o.source_id,o.fuel,o.observed_on,o.observed_at order by o.observed_at desc nulls last,o.price_micros,o.id) as tie_position
      from public.fuel_price_observations o where o.station_id=s.id and(p_fuel is null or o.fuel=p_fuel)
     )t where t.effective_rank=1 and t.tie_position<=2 order by t.fuel,t.source_id,t.tie_position limit 48
    )x),'[]'::jsonb))) from chosen s),'[]'::jsonb),
 'pagination',jsonb_build_object('limit',p_limit,'offset',p_offset,'hasMore',(select count(*)>p_limit from ranked))) into output;
 return output;
end; $$;

-- Only these private writers need privilege escalation. The UID comes from
-- auth.uid(), never a client parameter; moderation membership is private.
create or replace function fuel_private.submit_report(p_station_id uuid,p_fuel text,p_unit text,p_price_micros bigint,p_observed_at timestamptz,p_consent boolean)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare who uuid:=auth.uid(); settings fuel_private.settings%rowtype; previous_price bigint; report_id uuid; report_status text:='pending';
begin
 if who is null then raise exception using errcode='42501',message='Entre na conta para contribuir.'; end if;
 select * into settings from fuel_private.settings where singleton;
 if settings.community_enabled is distinct from true then raise exception using errcode='42501',message='Contribuições ainda não estão homologadas.'; end if;
 if p_consent is distinct from true or p_station_id is null or p_fuel is null or p_fuel not in('gasolina-comum','gasolina-aditivada','etanol','diesel-s10','diesel-s500','gnv') or p_unit is null or not((p_fuel='gnv' and p_unit='M3')or(p_fuel<>'gnv' and p_unit='L')) or p_price_micros is null or p_price_micros not between settings.min_price_micros and settings.max_price_micros or p_observed_at is null or p_observed_at<clock_timestamp()-interval '7 days' or p_observed_at>clock_timestamp() then raise exception using errcode='22023',message='Confira combustível, unidade, preço, horário e consentimento.'; end if;
 if not exists(select 1 from public.fuel_stations s join public.fuel_data_sources d on d.id=s.source_id where s.id=p_station_id and s.cnpj is not null and s.published and s.status<>'inactive' and d.published and d.redistribution_allowed) then raise exception using errcode='22023',message='Posto indisponível para contribuição.'; end if;
 perform pg_advisory_xact_lock(hashtextextended('fuel-report:'||who::text,0));
 -- Recheck after waiting for the per-account lock, then hold configuration
 -- and publication rows until commit. A missing configuration fails closed.
 select * into settings from fuel_private.settings where singleton for share;
 if settings.community_enabled is distinct from true then raise exception using errcode='42501',message='Contribuições ainda não estão homologadas.'; end if;
 if p_price_micros not between settings.min_price_micros and settings.max_price_micros then raise exception using errcode='22023',message='O limite de preço mudou antes do envio.'; end if;
 perform s.id from public.fuel_stations s join public.fuel_data_sources d on d.id=s.source_id
  where s.id=p_station_id and s.cnpj is not null and s.published and s.status<>'inactive' and d.published and d.redistribution_allowed for share of s,d;
 if not found then raise exception using errcode='22023',message='Posto indisponível para contribuição.'; end if;
 if (select count(*) from fuel_private.price_reports where user_id=who and created_at>clock_timestamp()-interval '1 hour')>=settings.reports_per_hour then raise exception using errcode='PT429',message='Limite de contribuições atingido. Tente mais tarde.'; end if;
 if exists(select 1 from fuel_private.price_reports where user_id=who and station_id=p_station_id and fuel=p_fuel and price_micros=p_price_micros and created_at>clock_timestamp()-interval '24 hours') then raise exception using errcode='PT409',message='Este preço já foi informado recentemente.'; end if;
 select price_micros into previous_price from public.fuel_price_observations where station_id=p_station_id and fuel=p_fuel and validation_status='validated' and published order by observed_on desc,observed_at desc nulls last limit 1;
 if previous_price is not null and (p_price_micros*100<previous_price*70 or p_price_micros*100>previous_price*130) then report_status:='flagged'; end if;
 insert into fuel_private.price_reports(user_id,station_id,fuel,unit,price_micros,observed_at,status) values(who,p_station_id,p_fuel,p_unit,p_price_micros,p_observed_at,report_status) returning id into report_id;
 insert into fuel_private.report_events(report_id,actor_id,action) values(report_id,who,case when report_status='flagged' then 'flagged' else 'submitted' end);
 return jsonb_build_object('reportId',report_id,'status',report_status,'published',false);
end; $$;
create or replace function public.fuel_submit_report(expected_user_id uuid,p_station_id uuid,p_fuel text,p_unit text,p_price_micros bigint,p_observed_at timestamptz,p_consent boolean)
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
begin
 if auth.uid() is null then raise exception using errcode='42501',message='Entre na conta para contribuir.'; end if;
 if expected_user_id is null or expected_user_id is distinct from auth.uid() then raise exception using errcode='28000',message='A conta mudou durante a contribuição.'; end if;
 return fuel_private.submit_report(p_station_id,p_fuel,p_unit,p_price_micros,p_observed_at,p_consent);
end; $$;

create or replace function fuel_private.denounce_report(p_observation_id uuid,p_reason text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare who uuid:=auth.uid(); target uuid;
begin
 if who is null or (select community_enabled from fuel_private.settings where singleton) is distinct from true then raise exception using errcode='42501',message='Denúncias indisponíveis.'; end if;
 if p_reason is null or length(trim(p_reason)) not between 5 and 240 or p_reason ~ '[[:cntrl:]]' then raise exception using errcode='22023',message='Descreva o motivo sem dados pessoais.'; end if;
 select id into target from fuel_private.price_reports where observation_id=p_observation_id and status='approved';
 if target is null then raise exception using errcode='22023',message='Observação comunitária indisponível.'; end if;
 perform pg_advisory_xact_lock(hashtextextended('fuel-denounce:'||who::text,0));
 perform 1 from fuel_private.price_reports where id=target and observation_id=p_observation_id and status='approved' for share;
 if not found then raise exception using errcode='22023',message='Observação comunitária indisponível.'; end if;
 perform 1 from fuel_private.settings where singleton and community_enabled for share;
 if not found then raise exception using errcode='42501',message='Denúncias indisponíveis.'; end if;
 if (select count(*) from fuel_private.denunciations where user_id=who and created_at>now()-interval '1 hour')>=5 then raise exception using errcode='PT429',message='Limite de denúncias atingido.'; end if;
 insert into fuel_private.denunciations(report_id,user_id,reason) values(target,who,trim(p_reason)) on conflict do nothing;
 if found then insert into fuel_private.report_events(report_id,actor_id,action,reason) values(target,who,'denounced',trim(p_reason)); end if;
 return jsonb_build_object('received',true);
end; $$;
create or replace function public.fuel_denounce_observation(expected_user_id uuid,p_observation_id uuid,p_reason text)
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
begin
 if auth.uid() is null then raise exception using errcode='42501',message='Entre na conta para denunciar.'; end if;
 if expected_user_id is null or expected_user_id is distinct from auth.uid() then raise exception using errcode='28000',message='A conta mudou durante a denúncia.'; end if;
 return fuel_private.denounce_report(p_observation_id,p_reason);
end; $$;

create or replace function fuel_private.moderate_report(p_report_id uuid,p_expected_revision bigint,p_decision text,p_reason text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
<<moderation_context>>
declare who uuid:=auth.uid(); report fuel_private.price_reports%rowtype; observation_id uuid; station_cnpj text;
begin
 if who is null or not exists(select 1 from fuel_private.moderators where user_id=who and active) or (select community_enabled from fuel_private.settings where singleton) is distinct from true then raise exception using errcode='42501',message='Moderação não autorizada.'; end if;
 if p_decision is null or p_decision not in('approved','rejected') or p_reason is null or length(trim(p_reason)) not between 5 and 240 or p_reason ~ '[[:cntrl:]]' then raise exception using errcode='22023',message='Decisão ou justificativa inválida.'; end if;
 select * into report from fuel_private.price_reports where id=p_report_id for update;
 if not found then raise exception using errcode='22023',message='Relato indisponível.'; end if;
 -- Distinct reports may support the same unique public observation. Serialize
 -- their approvals/withdrawals before rechecking authority or counting support.
 -- Otherwise two concurrent withdrawals could each observe the other approval.
 perform pg_advisory_xact_lock(hashtextextended('fuel-moderate-station:'||report.station_id::text,0));
 -- Role/feature revocations committed while waiting for this report are
 -- authoritative. Shared row locks serialize later revocation with commit.
 perform 1 from fuel_private.settings where singleton and community_enabled for share;
 if not found then raise exception using errcode='42501',message='Moderação não autorizada.'; end if;
 perform 1 from fuel_private.moderators where user_id=who and active for share;
 if not found then raise exception using errcode='42501',message='Moderação não autorizada.'; end if;
 if p_expected_revision is null or p_expected_revision<>report.revision then raise exception using errcode='PT409',message='O relato mudou antes da moderação.'; end if;
 if report.user_id=who then raise exception using errcode='42501',message='O autor não pode moderar o próprio relato.'; end if;
 if p_decision='approved' and report.user_id is null then raise exception using errcode='42501',message='Relatos anonimizados não podem receber nova aprovação.'; end if;
 if report.status not in('pending','flagged') and not(report.status='approved' and p_decision='rejected') then raise exception using errcode='PT409',message='O relato já foi moderado.'; end if;
 if p_decision='approved' then
  perform 1 from public.fuel_data_sources where id='community' and published and redistribution_allowed for share;
  if not found then raise exception using errcode='42501',message='Publicação comunitária não autorizada.'; end if;
  select s.cnpj into station_cnpj from public.fuel_stations s join public.fuel_data_sources d on d.id=s.source_id
   where s.id=report.station_id and s.published and s.status<>'inactive' and d.published and d.redistribution_allowed for share of s,d;
  if station_cnpj is null then raise exception using errcode='22023',message='Identificação do posto indisponível.'; end if;
  select o.id into observation_id from public.fuel_price_observations o where o.source_id='community' and o.station_id=report.station_id
   and o.fuel=report.fuel and o.observed_on=(report.observed_at at time zone 'America/Sao_Paulo')::date
   and o.observed_at=report.observed_at and o.price_micros=report.price_micros for update;
  if observation_id is null then
  observation_id:=gen_random_uuid();
  insert into public.fuel_price_observations(id,station_id,station_cnpj,fuel,unit,price_micros,observed_on,observed_at,imported_at,source_id,validation_status,published)
  values(observation_id,report.station_id,station_cnpj,report.fuel,report.unit,report.price_micros,(report.observed_at at time zone 'America/Sao_Paulo')::date,report.observed_at,clock_timestamp(),'community','validated',true);
  else
   -- A new independently moderated report may support a previously withdrawn
   -- observation. Reuse its identity/history rather than violating uniqueness.
   update public.fuel_price_observations set published=true,validation_status='validated'
    where id=moderation_context.observation_id and source_id='community';
  end if;
 elsif report.status='approved' then
  update public.fuel_price_observations set published=false,validation_status='rejected'
   where id=report.observation_id and source_id='community'
    and not exists(select 1 from fuel_private.price_reports other
     where other.observation_id=report.observation_id and other.id<>report.id and other.status='approved');
  observation_id:=report.observation_id;
 end if;
 update fuel_private.price_reports set status=p_decision,revision=revision+1,observation_id=moderation_context.observation_id where id=p_report_id;
 insert into fuel_private.report_events(report_id,actor_id,action,reason) values(p_report_id,who,p_decision,trim(p_reason));
 return jsonb_build_object('reportId',p_report_id,'status',p_decision,'revision',report.revision+1,'observationId',observation_id);
end; $$;
create or replace function public.fuel_moderate_report(expected_user_id uuid,p_report_id uuid,p_expected_revision bigint,p_decision text,p_reason text)
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
begin
 if auth.uid() is null then raise exception using errcode='42501',message='Entre na conta para moderar.'; end if;
 if expected_user_id is null or expected_user_id is distinct from auth.uid() then raise exception using errcode='28000',message='A conta mudou durante a moderação.'; end if;
 return fuel_private.moderate_report(p_report_id,p_expected_revision,p_decision,p_reason);
end; $$;

-- Explicit ACLs override PostgreSQL/Supabase defaults. No author UID is in any
-- public table, view or JSON response. Company membership grants no moderator role.
revoke all on all functions in schema fuel_private from public,anon,authenticated;
grant usage on schema fuel_private to authenticated;
grant execute on function fuel_private.submit_report(uuid,text,text,bigint,timestamptz,boolean),fuel_private.denounce_report(uuid,text),fuel_private.moderate_report(uuid,bigint,text,text) to authenticated;
revoke all on function public.fuel_search_stations(text,text,text,text,double precision,double precision,double precision,integer,integer,text) from public,anon,authenticated;
grant execute on function public.fuel_search_stations(text,text,text,text,double precision,double precision,double precision,integer,integer,text) to anon,authenticated;
revoke all on function public.fuel_submit_report(uuid,uuid,text,text,bigint,timestamptz,boolean),public.fuel_denounce_observation(uuid,uuid,text),public.fuel_moderate_report(uuid,uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function public.fuel_submit_report(uuid,uuid,text,text,bigint,timestamptz,boolean),public.fuel_denounce_observation(uuid,uuid,text),public.fuel_moderate_report(uuid,uuid,bigint,text,text) to authenticated;
commit;
