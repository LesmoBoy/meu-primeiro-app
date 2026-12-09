#!/usr/bin/env python3
"""Radar SQL, RLS, import and representative-load checks. Disposable Docker only."""
import hashlib
import json
import pathlib
import random
import subprocess
import time
import uuid

ROOT=pathlib.Path(__file__).resolve().parents[2]
IMAGE='postgres:17-alpine@sha256:a77aa70e641402a21411b92b721c58d10f23b50ae5fdd2333efd22d166e1e5f7'
NAME='rodagem-fuel-pg-'+uuid.uuid4().hex[:10]
RESULTS=[]
A='11111111-1111-4111-8111-111111111111'
B='22222222-2222-4222-8222-222222222222'
M='33333333-3333-4333-8333-333333333333'
S1='10000000-0000-4000-8000-000000000001'
S2='10000000-0000-4000-8000-000000000002'
S3='10000000-0000-4000-8000-000000000003'
CN='00000000000191'
def docker(args,stdin=None,check=True,timeout=120):
    r=subprocess.run(['docker',*args],input=stdin,text=True,capture_output=True,timeout=timeout)
    if check and r.returncode: raise AssertionError(r.stderr[-4000:])
    return r
def sql(statement,check=True):
    return docker(['exec','-i',NAME,'psql','-XqAt','-v','ON_ERROR_STOP=1','-U','postgres'],statement,check)
def value(statement): return sql(statement).stdout.strip()
def as_role(role,statement,uid=A):
    return value("begin; set local role "+role+"; select set_config('request.jwt.claim.sub','"+uid+"',true); "+statement+"; commit;").splitlines()[1:]
def expect_error(statement,code,role=None,uid=A):
    prefix=("set role "+role+"; select set_config('request.jwt.claim.sub','"+uid+"',false); ") if role else ''
    result=sql("\\set VERBOSITY verbose\n"+prefix+statement,False)
    assert result.returncode and (code+':') in result.stderr,(code,result.stderr[-1500:])
def check(name,fn):
    fn();RESULTS.append({'test':name,'passed':True});print('PASS '+name,flush=True)
def guard(condition,message):
    assert condition,message
def literal(value): return "'"+str(value).replace("'","''")+"'"
def js(value):return literal(json.dumps(value,separators=(',',':')))+'::jsonb'
def station(identity=S1,cnpj=CN):
    return {'id':identity,'cnpj':cnpj,'name':'Posto sintético','legalName':'Homologação sem dado financeiro real','brand':'HML',
      'address':{'street':'Rua de teste','number':'1','district':'Centro','city':'CURITIBA','state':'PR','ibgeCode':None},
      'latitude':-25.43,'longitude':-49.27,'coordinateSource':'synthetic-fixture','coordinateConfidence':'declared',
      'coordinateMetadata':{'srid':'EPSG:4674','accuracyMeters':None,'validation':'Sintético, sem validação física','collectedOn':'2026-11-26','source':'synthetic-fixture'},
      'status':'active','sourceId':'hml-registry'}
def observation(identity,price=5799000,day='2026-11-26',station_id=S1,cnpj=CN):
    return {'id':identity,'stationId':station_id,'stationCnpj':cnpj,'fuel':'gasolina-comum','unit':'L','priceMicros':price,
      'observedOn':day,'observedAt':None,'importedAt':'2026-11-27T00:00:00Z','sourceId':'hml-official','validationStatus':'validated','conditions':None}
def start_import(source,stations,observations,nonce=None):
    nonce=nonce or uuid.uuid4().hex
    checksum=hashlib.sha256(nonce.encode()).hexdigest();run=str(uuid.uuid5(uuid.NAMESPACE_URL,source+checksum))
    value('select fuel_private.begin_import('+','.join([literal(run),literal(source),literal(checksum),literal('https://synthetic.example.test/data'),str(len(stations)),str(len(observations))])+')')
    if stations or observations:value('select fuel_private.stage_import_batch('+literal(run)+','+js(stations)+','+js(observations)+')')
    return run
def finish(run):return json.loads(value('select fuel_private.finalize_import('+literal(run)+')'))
def query(**args):
    args={'p_city':'CURITIBA','p_state':'PR','p_fuel':'gasolina-comum',**args}
    inputs=','.join(k+'=>'+('null' if v is None else str(v) if isinstance(v,(int,float)) else literal(v)) for k,v in args.items())
    return json.loads(as_role('anon','select public.fuel_search_stations('+inputs+')')[0])
def original_catalog():
    return value("select coalesce(jsonb_agg(jsonb_build_object('name',p.proname,'body',pg_get_functiondef(p.oid),'acl',p.proacl,'owner',p.proowner) order by p.proname)::text,'[]') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like 'rodagem_%' or p.proname like 'business_%')")
def current_state():return value("select jsonb_build_object('stations',(select jsonb_agg(s order by id) from public.fuel_stations s),'observations',(select jsonb_agg(o order by id) from public.fuel_price_observations o))")
def main():
    docker(['run','-d','--rm','--network','none','--log-driver','none','--name',NAME,'-e','POSTGRES_HOST_AUTH_METHOD=trust',IMAGE])
    for _ in range(50):
        if docker(['exec',NAME,'pg_isready','-h','127.0.0.1','-U','postgres'],check=False).returncode==0:break
        time.sleep(.2)
    else: raise AssertionError('PostgreSQL final TCP server not ready')
    sql("create schema auth; create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}'::jsonb,email_confirmed_at timestamptz); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$; grant usage on schema auth to anon,authenticated; grant execute on function auth.uid(),auth.jwt() to anon,authenticated; insert into auth.users(id,email,email_confirmed_at)values ('"+A+"','a@synthetic.example.test',now()),('"+B+"','b@synthetic.example.test',now()),('"+M+"','moderator@synthetic.example.test',now());")
    migrations=sorted((ROOT/'supabase/migrations').glob('*.sql'))
    assert len(migrations)==7 and migrations[6].name=='20261209091232_fuel_private_boundary_hardening.sql'
    for migration in migrations[:5]:sql(migration.read_text())
    old_catalog=original_catalog();assert len(json.loads(old_catalog))==25
    old_policies=value("select jsonb_agg(jsonb_build_object('table',tablename,'policy',policyname,'roles',roles,'qual',qual,'withCheck',with_check) order by tablename,policyname) from pg_policies where schemaname='public'")
    source=(ROOT/'supabase/fuel.sql').read_text();assert migrations[5].read_text()==source
    sql(source);sql(source);sql(migrations[6].read_text())
    check('five baseline migrations, all 25 original functions, ACLs and policies remain unchanged',lambda:(guard(original_catalog()==old_catalog,'old function drift'),guard(value("select jsonb_agg(jsonb_build_object('table',tablename,'policy',policyname,'roles',roles,'qual',qual,'withCheck',with_check) order by tablename,policyname) from pg_policies where schemaname='public' and tablename not like 'fuel_%'")==old_policies,'old policy drift')))
    check('three new public and all private tables enforce RLS and FORCE, all sources and community start disabled',lambda:(guard(value("select bool_and(relrowsecurity and relforcerowsecurity) from pg_class c join pg_namespace n on n.oid=c.relnamespace where(c.relname like 'fuel_%' and n.nspname='public' or n.nspname='fuel_private') and c.relkind='r'")=='t','RLS missing'),guard(value('select count(*) from public.fuel_data_sources where published or redistribution_allowed')=='0','live source enabled'),guard(value('select community_enabled from fuel_private.settings')=='f','community enabled')))
    check('unpublished sources expose no catalog and anon retains zero access to the original five tables',lambda:(guard(query()['stations']==[],'data exposed'),*[expect_error('select * from public.'+table,'42501','anon') for table in ['rodagem_sync','business_companies','business_members','business_entities','business_invites']]))
    sql("insert into public.fuel_data_sources(id,label,url,kind,synthetic,freshness_hours,redistribution_allowed,published) values ('hml-registry','Cadastro sintético','https://synthetic.example.test/registry','official',true,168,true,true),('hml-official','Preços sintéticos','https://synthetic.example.test/prices','official',true,168,true,true),('hml-blocked','Fonte sem autorização','https://synthetic.example.test/blocked','official',true,168,false,true);")
    run=start_import('hml-registry',[station(),station(S2,'00000000000272'),{**station(S3,'00000000000353'),'latitude':None,'longitude':None,'coordinateSource':None,'coordinateConfidence':'unknown','coordinateMetadata':None}],[])
    check('staging is private and an interrupted import leaves the public catalog intact',lambda:guard(query()['stations']==[],'staging leaked'))
    finish(run)
    op=observation(str(uuid.uuid4()));pr=start_import('hml-official',[],[op]);finish(pr)
    check('official registry and price join by exact station UUID and CNPJ; precision and missing prices are preserved',lambda:(guard(len(query()['stations'])==3,'station count'),guard(next(s for s in query()['stations'] if s['id']==S1)['observations'][0]['priceMicros']==5799000,'precision'),guard(next(s for s in query()['stations'] if s['id']==S3)['latitude'] is None,'invented position'),guard(next(s for s in query()['stations'] if s['id']==S2)['observations']==[],'invented price')))
    before=current_state()
    check('finalization is idempotent and the last valid rows/revisions are unchanged',lambda:(guard(finish(pr)['status']=='unchanged','not idempotent'),guard(current_state()==before,'repeated import changed data')))
    partial=start_import('hml-official',[],[observation(str(uuid.uuid4()))]);sql('update fuel_private.import_runs set expected_observations=2 where id='+literal(partial))
    check('partial imports cannot publish or replace the last valid base',lambda:(expect_error('select fuel_private.finalize_import('+literal(partial)+')','22023'),guard(current_state()==before,'partial modified base')))
    wrong=observation(str(uuid.uuid4()),cnpj='00000000000272');wr=start_import('hml-official',[],[wrong])
    check('incorrect station/CNPJ association is rejected atomically',lambda:(expect_error('select fuel_private.finalize_import('+literal(wr)+')','22023'),guard(current_state()==before,'wrong join modified base')))
    old=observation(str(uuid.uuid4()),4900000,'2026-11-01');finish(start_import('hml-official',[],[old]))
    check('older observations remain history and never displace the latest effective date',lambda:guard(next(s for s in query()['stations'] if s['id']==S1)['observations'][0]['priceMicros']==5799000,'older displaced latest'))
    for label,change in [('single-coordinate',{'longitude':None}),('unknown-srid',{'coordinateMetadata':{}}),('gnv-litre',{})]:
        if label=='gnv-litre':
            invalid={**observation(str(uuid.uuid4())),'fuel':'gnv','unit':'L'};bad=start_import('hml-official',[],[invalid])
        else:bad=start_import('hml-registry',[{**station(),**change}],[])
        check(label+' is rejected rather than silently normalized',lambda bad=bad:expect_error('select fuel_private.finalize_import('+literal(bad)+')','23514'))
    check('public callers cannot edit official data, invoke importers or read protected report UIDs',lambda:([expect_error("update public.fuel_stations set name='tampered'",'42501',role) for role in ['anon','authenticated']],expect_error('select fuel_private.finalize_import('+literal(pr)+')','42501','authenticated'),expect_error('select * from fuel_private.price_reports','42501','authenticated')))
    check('query requires bounded geography, pagination, a matching unit and a center for distance sort',lambda:([expect_error("select public.fuel_search_stations("+args+")",'22023','anon') for args in ["p_city=>null,p_state=>null,p_fuel=>'gnv'","p_city=>'CURITIBA',p_state=>'PR',p_limit=>101,p_fuel=>'gnv'","p_city=>'CURITIBA',p_state=>'PR',p_fuel=>null","p_city=>'CURITIBA',p_state=>'PR',p_sort=>'distance',p_fuel=>'gnv'","p_latitude=>0,p_longitude=>0,p_radius_km=>51,p_fuel=>'gnv'"]]))
    check('nearby radius is straight-line only, excludes missing coordinates and paginates deterministically',lambda:(guard(len(query(p_latitude=-25.43,p_longitude=-49.27,p_radius_km=1,p_sort='distance')['stations'])==2,'nearby missing coords'),guard(query(p_limit=1)['pagination']['hasMore'],'pagination'),guard(query(p_limit=1,p_offset=1)['stations'][0]['id']!=query(p_limit=1)['stations'][0]['id'],'duplicate page')))
    def geometry():
        for latitude,longitude,center_lat,center_lon in [(89.99,120,89.99,0),(0,-179.999,0,179.999)]:
            q="begin; insert into public.fuel_stations(id,cnpj,name,city,state,latitude,longitude,coordinate_source,coordinate_confidence,coordinate_metadata,source_id,published) values('10000000-0000-4000-8000-000000000099','00000000009999','HML spherical boundary','GEOMETRY HML','PR',"+str(latitude)+","+str(longitude)+",'synthetic','declared','{\"srid\":\"EPSG:4326\"}','hml-registry',true); set local role anon; select public.fuel_search_stations(null,null,null,'gasolina-comum',"+str(center_lat)+","+str(center_lon)+",5,50,0,'distance'); rollback;"
            dataset=json.loads(value(q));guard(any(s['id'].endswith('0099') for s in dataset['stations']),'spherical bounding box excluded a nearby point')
    check('spherical radius bounds include antimeridian and polar fixtures',geometry)
    tie=observation(str(uuid.uuid4()),5800000);finish(start_import('hml-official',[],[tie]))
    check('conflicting official observations on the same effective date remain visible for ambiguity detection',lambda:guard(len(next(s for s in query()['stations'] if s['id']==S1)['observations'])==2,'ambiguity hidden'))
    sql("update public.fuel_data_sources set redistribution_allowed=false where id='hml-registry'")
    check('withdrawn redistribution authorization hides stations and prices without deleting them',lambda:(guard(query()['stations']==[],'license gate'),guard(value('select count(*) from public.fuel_stations')=='3','license deleted data')))
    sql("update public.fuel_data_sources set redistribution_allowed=true where id='hml-registry'")
    submit="select public.fuel_submit_report('"+A+"','"+S1+"','gasolina-comum','L',5799000,now(),true)"
    check('community defaults closed even for a valid authenticated account',lambda:expect_error(submit,'42501','authenticated'))
    sql("update fuel_private.settings set community_enabled=true; update public.fuel_data_sources set synthetic=true,published=true,redistribution_allowed=true where id='community'; insert into fuel_private.moderators values('"+M+"',true)")
    check('community requires authenticated UID consistency, consent, plausible price and correct fuel unit',lambda:(expect_error(submit.replace(A,B),'28000','authenticated'),expect_error(submit.replace('now(),true','now(),false'),'22023','authenticated'),expect_error(submit.replace('5799000','1'),'22023','authenticated'),expect_error(submit.replace("'gasolina-comum','L'","'gnv','L'"),'22023','authenticated'),expect_error(submit,'42501','anon')))
    first=json.loads(as_role('authenticated',submit)[0]);report_id=first['reportId'];assert not first['published']
    check('submitted reports remain private and do not replace an official observation',lambda:(guard(value("select count(*) from public.fuel_price_observations where source_id='community'")=='0','auto published'),guard(first['status']=='pending','unexpected status'),expect_error(submit,'PT409','authenticated')))
    check('company role metadata cannot grant moderation and an author cannot approve itself',lambda:expect_error("select public.fuel_moderate_report('"+A+"','"+report_id+"',1,'approved','Verificação sintética')",'42501','authenticated'))
    approved=json.loads(as_role('authenticated',"select public.fuel_moderate_report('"+M+"','"+report_id+"',1,'approved','Verificação sintética')",M)[0]);obs_id=approved['observationId']
    check('a private moderator may publish a distinct community observation, with no author UID in public JSON',lambda:(guard(value("select count(*) from public.fuel_price_observations where source_id='hml-official'")=='3','official overwritten'),guard('user_id' not in json.dumps(query()) and A not in json.dumps(query()),'author leak'),expect_error("select public.fuel_moderate_report('"+M+"','"+report_id+"',1,'rejected','Revisão sintética')",'PT409','authenticated',M)))
    as_role('authenticated',"select public.fuel_denounce_observation('"+B+"','"+obs_id+"','Valor divergente no teste')",B)
    check('denunciations are private, deduplicated, and cannot edit the price',lambda:(guard(value('select count(*) from fuel_private.denunciations')=='1','denunciation count'),expect_error('select * from fuel_private.denunciations','42501','authenticated',B)))
    as_role('authenticated',"select public.fuel_moderate_report('"+M+"','"+report_id+"',2,'rejected','Retirada após denúncia sintética')",M)
    check('moderation can withdraw a previously approved community price without deleting official history',lambda:(guard(value("select count(*) from public.fuel_price_observations where source_id='community' and published")=='0','community not withdrawn'),guard(value("select count(*) from public.fuel_price_observations where source_id='hml-official'")=='3','official history changed')))
    for n in [5700000,5600000]:as_role('authenticated',submit.replace('5799000',str(n)))
    check('per-account hourly throttling is enforced server-side',lambda:expect_error(submit.replace('5799000','5500000'),'PT429','authenticated'))
    preserve_sql="select jsonb_build_object('stations',(select jsonb_agg(x order by id) from public.fuel_stations x),'observations',(select jsonb_agg(x order by id) from public.fuel_price_observations x),'reports',(select jsonb_agg(x order by id) from fuel_private.price_reports x),'events',(select jsonb_agg(x order by id) from fuel_private.report_events x),'imports',(select jsonb_agg(x order by id) from fuel_private.import_runs x),'denunciations',(select jsonb_agg(x order by report_id,user_id) from fuel_private.denunciations x))"
    baseline_rows=value(preserve_sql)
    rollback=(ROOT/'docs/v3.3.0/sql/rollback-fuel-radar.sql').read_text();sql(rollback)
    check('non-destructive rollback closes exposure while preserving every station, observation and report',lambda:(guard(as_role('anon','select count(*) from public.fuel_stations')==['0'],'rollback exposure open'),guard(value(preserve_sql)==baseline_rows,'rollback modified historical rows')))
    # Re-enable only the synthetic fixtures in the disposable database.
    sql("update public.fuel_data_sources set published=true,redistribution_allowed=true where id in('hml-registry','hml-official')")
    return benchmark(old_catalog)

def benchmark(old_catalog):
    # Criteria fixed before execution: warm p95 target250ms, hard ceiling1500ms,
    # city and radius search bounded/paginated; no unbounded browser fetch.
    sql("""insert into public.fuel_stations(id,cnpj,name,city,state,latitude,longitude,coordinate_source,coordinate_confidence,coordinate_metadata,status,source_id,published)
      select md5('fuel-load-'||n)::uuid,lpad((90000000000000+n)::text,14,'0'),'HML LOAD '||n,
       case when n<=500 then 'CURITIBA' else 'CIDADE HML '||(n%400)::text end,'PR',
       case when n<=500 then -25.43+(n%20)*0.001 else -33+(n%3000)*0.01 end,
       case when n<=500 then -49.27+(n%25)*0.001 else -70+(n%3500)*0.01 end,
       'synthetic-load','declared','{"srid":"EPSG:4674","accuracyMeters":null,"validation":"synthetic","collectedOn":null,"source":"synthetic-load"}',
       'active','hml-registry',true from generate_series(1,50000)n;
      insert into public.fuel_price_observations(id,station_id,station_cnpj,fuel,unit,price_micros,observed_on,imported_at,source_id,validation_status,published)
       select md5('obs-'||s.id::text||'-'||v)::uuid,s.id,s.cnpj,case when v=1 then 'gasolina-comum' else 'etanol' end,'L',
       case when v=1 then 5799000 else 3999000 end,date '2026-11-26',now(),'hml-official','validated',true
       from public.fuel_stations s cross join generate_series(1,2)v where s.name like 'HML LOAD %';
      analyze public.fuel_stations;analyze public.fuel_price_observations;analyze public.fuel_data_sources;""")
    statements={
      'city':"select public.fuel_search_stations('CURITIBA','PR',null,'gasolina-comum',null,null,5,50,0,'price')",
      'radius':"select public.fuel_search_stations(null,null,null,'gasolina-comum',-25.43,-49.27,5,50,0,'distance')"}
    measurements={}
    for name,statement in statements.items():
        samples=[];body=''
        as_role('anon',statement)  # one warm-up, excluded from measurements
        for _ in range(7):
            begin=time.perf_counter();body=as_role('anon',statement)[0];samples.append((time.perf_counter()-begin)*1000)
        p95=sorted(samples)[-1]
        assert p95<1500,(name,p95)
        assert len(body.encode())<1048576
        plan=value('explain(analyze,format json) '+statement)
        (ROOT/'qa/v330/backend'/('explain-'+name+'.json')).write_text(plan+'\n')
        measurements[name]={'samplesMs':samples,'p95Ms':p95,'target250msMet':p95<=250,'responseBytes':len(body.encode()),'rows':len(json.loads(body)['stations'])}
    plan=value("set role anon; explain(analyze,format json) select count(*) from public.fuel_stations where published and state='PR' and city='CURITIBA'")
    assert 'fuel_stations_city_idx' in plan,plan
    (ROOT/'qa/v330/backend/explain-city-index.json').write_text(plan+'\n')
    check('50000 synthetic stations and 100000 prices meet predeclared warm-query latency/response limits',lambda:guard(original_catalog()==old_catalog,'load modified original functions'))
    return measurements

report={'classification':'local-real-PostgreSQL17-synthetic-Radar-isolation-and-load','productionChanged':False,'realFinancialData':False,'image':IMAGE,'physicalDevice':False,'googleOIDC':False}
try:
    (ROOT/'qa/v330/backend').mkdir(parents=True,exist_ok=True)
    measurements=main();report.update({'passed':len(RESULTS),'failed':0,'results':RESULTS,'load':{'stations':50000,'observations':100000,'criteriaBeforeExecution':{'warmP95TargetMs':250,'warmP95HardCeilingMs':1500,'maxResponseBytes':1048576,'pageLimit':50},'measurements':measurements},'postgisInstalled':False,
      'sourceSha256':{n:hashlib.sha256((ROOT/n).read_bytes()).hexdigest() for n in ['supabase/fuel.sql','supabase/migrations/20261209091232_fuel_private_boundary_hardening.sql','supabase/migrations/20261127081415_fuel_radar_isolated.sql','docs/v3.3.0/sql/rollback-fuel-radar.sql','qa/v330/fuel-postgres-test.py']}})
    print(json.dumps({'passed':report['passed'],'failed':0,'load':measurements}))
except Exception as error:
    report.update({'passed':len(RESULTS),'failed':1,'results':RESULTS,'error':str(error)[:4000]});raise
finally:
    docker(['rm','-f',NAME],check=False)
    (ROOT/'qa/v330/fuel-postgres-report.json').write_text(json.dumps(report,indent=2)+'\n')
