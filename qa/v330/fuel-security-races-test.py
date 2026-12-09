#!/usr/bin/env python3
"""Authorization, shared-observation races and retention; disposable PostgreSQL only."""
import ast
import hashlib
import json
import os
import pathlib
import select
import subprocess
import time

ROOT=pathlib.Path(__file__).resolve().parents[2]
HARNESS=ROOT/'qa/v330/fuel-postgres-test.py'
tree=ast.parse(HARNESS.read_text())
prefix=[]
for item in tree.body:
    if isinstance(item,ast.Assign) and any(isinstance(x,ast.Name) and x.id=='report' for x in item.targets): break
    prefix.append(item)
env={'__file__':str(HARNESS)}
exec(compile(ast.Module(body=prefix,type_ignores=[]),str(HARNESS),'exec'),env)
docker,sql,value,as_role,expect_error=[env[name] for name in ['docker','sql','value','as_role','expect_error']]
A,B,M,S1,CN,NAME=[env[name] for name in ['A','B','M','S1','CN','NAME']]
processes=[]
results=[]
def check(name,action):
    action();results.append({'test':name,'passed':True});print('PASS '+name,flush=True)
def state():
    return value("select jsonb_build_object('stations',(select jsonb_agg(x order by id) from public.fuel_stations x),'prices',(select jsonb_agg(x order by id) from public.fuel_price_observations x),'reports',(select jsonb_agg(x order by id) from fuel_private.price_reports x),'events',(select jsonb_agg(x order by id) from fuel_private.report_events x),'denunciations',(select jsonb_agg(x order by report_id,user_id) from fuel_private.denunciations x))")
def process(statement=None):
    args=['docker','exec','-i',NAME,'psql','-XqAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-U','postgres']
    if statement is not None:args+=['-c',statement]
    p=subprocess.Popen(args,stdin=subprocess.PIPE if statement is None else subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,bufsize=1)
    processes.append(p);return p
def lock(statement):
    p=process();p.stdin.write("begin; "+statement+"; select 'fuel-lock-ready';\n");p.stdin.flush()
    deadline=time.monotonic()+10;output=''
    while time.monotonic()<deadline:
        if p.poll() is not None:raise AssertionError('Locker exited before acquiring the fixture lock')
        if select.select([p.stdout],[],[],.2)[0]:
            output+=os.read(p.stdout.fileno(),4096).decode()
            if 'fuel-lock-ready' in output:return p
    raise AssertionError('Fixture lock was not acquired')
def release(p):
    p.stdin.write('commit;\n\\q\n');p.stdin.flush();p.stdin.close()
    p.wait(timeout=10);assert p.returncode==0
def race(name,lock_sql,statement,uid,revoke):
    before=state();holder=lock(lock_sql)
    caller=process("set application_name='"+name+"';begin;set local role authenticated;select set_config('request.jwt.claim.sub','"+uid+"',true);"+statement+";commit;")
    deadline=time.monotonic()+10
    while time.monotonic()<deadline:
        if caller.poll() is not None:raise AssertionError('Caller did not wait for the intended fixture lock')
        waiting=value("select coalesce(bool_or(wait_event_type='Lock'),false) from pg_stat_activity where application_name='"+name+"'")
        if waiting=='t':break
        time.sleep(.05)
    else:raise AssertionError('Server did not observe the intended authorization race')
    sql('set statement_timeout=2000;'+revoke)
    release(holder)
    _stdout,stderr=caller.communicate(timeout=10)
    assert caller.returncode!=0 and '42501:' in stderr,'Revoked authorization must deny the queued operation'
    assert state()==before,'Denied operation changed stored prices, reports or audit history'
    sql('update fuel_private.settings set community_enabled=true;update fuel_private.moderators set active=true')

report={'classification':'local-real-PostgreSQL-coordinated-authorization-races-synthetic-only','productionChanged':False,'physicalDevice':False,'externalGoogleOIDC':False}
try:
    # Reuse the baseline test's exact Docker/auth bootstrap, not its test body.
    main=next(x for x in tree.body if isinstance(x,ast.FunctionDef) and x.name=='main')
    exec(compile(ast.Module(body=main.body[:3],type_ignores=[]),str(HARNESS),'exec'),env)
    for migration in sorted((ROOT/'supabase/migrations').glob('*.sql')):sql(migration.read_text())
    sql("insert into public.fuel_data_sources(id,label,url,kind,freshness_hours,published,redistribution_allowed,synthetic)values('hml-registry','Fixture synthetic','https://example.test/registry','official',168,true,true,true);update public.fuel_data_sources set published=true,redistribution_allowed=true,synthetic=true where id='community';update fuel_private.settings set community_enabled=true;insert into fuel_private.moderators(user_id)values('"+M+"');insert into public.fuel_stations(id,cnpj,name,city,state,source_id,published)values('"+S1+"','"+CN+"','Synthetic station','CURITIBA','PR','hml-registry',true)")
    submit="select public.fuel_submit_report('"+A+"','"+S1+"','gasolina-comum','L',5799000,now(),true)"
    pending=json.loads(as_role('authenticated',submit,A)[0])['reportId']
    second=json.loads(as_role('authenticated',submit.replace(A,B).replace('5799000','6199000'),B)[0])['reportId']
    approved=json.loads(as_role('authenticated',"select public.fuel_moderate_report('"+M+"','"+second+"',1,'approved','Synthetic approval')",M)[0])['observationId']
    moderation="select public.fuel_moderate_report('"+M+"','"+pending+"',1,'approved','Synthetic moderation')"
    denunciation="select public.fuel_denounce_observation('"+A+"','"+approved+"','Synthetic report reason')"
    def missing_settings():
        before=state();sql('delete from fuel_private.settings')
        for statement,uid in [(submit.replace('5799000','5999000'),A),(moderation,M),(denunciation,A)]:expect_error(statement,'42501','authenticated',uid)
        assert state()==before
        sql('insert into fuel_private.settings(singleton,community_enabled)values(true,true)')
    check('missing configuration denies submit, denunciation and moderation without mutating history',missing_settings)
    check('disabling community during the submit advisory wait denies the queued report',lambda:race('fuel-race-submit',"select pg_advisory_xact_lock(hashtextextended('fuel-report:"+A+"',0))",submit.replace('5799000','5999000'),A,'update fuel_private.settings set community_enabled=false'))
    row_lock="select id from fuel_private.price_reports where id='"+pending+"' for update"
    check('disabling community while moderation waits denies publication and preserves revision',lambda:race('fuel-race-moderate-flag',row_lock,moderation,M,'update fuel_private.settings set community_enabled=false'))
    check('revoking a moderator while its report lock waits denies publication',lambda:race('fuel-race-moderate-role',row_lock,moderation,M,"update fuel_private.moderators set active=false where user_id='"+M+"'"))
    station_lock="select pg_advisory_xact_lock(hashtextextended('fuel-moderate-station:"+S1+"',0))"
    check('revoking a moderator during the shared-station advisory wait denies publication',lambda:race('fuel-race-moderate-station-role',station_lock,moderation,M,"update fuel_private.moderators set active=false where user_id='"+M+"'"))
    check('disabling community during the denunciation advisory wait preserves the audit trail',lambda:race('fuel-race-denounce',"select pg_advisory_xact_lock(hashtextextended('fuel-denounce:"+A+"',0))",denunciation,A,'update fuel_private.settings set community_enabled=false'))
    check('a future community observation is rejected before it can produce an unreadable public page',lambda:expect_error(submit.replace('5799000','6099000').replace('now()','clock_timestamp()+interval \'1 second\''),'22023','authenticated',A))
    def source_tie():
        result=json.loads(value("begin;insert into public.fuel_data_sources(id,label,url,kind,freshness_hours,published,redistribution_allowed,synthetic)values('hml-price-a','Synthetic source A','https://example.test/a','official',168,true,true,true),('hml-price-b','Synthetic source B','https://example.test/b','official',168,true,true,true);insert into public.fuel_stations(id,cnpj,name,city,state,source_id,published)values('10000000-0000-4000-8000-000000000002','00000000000272','Known synthetic price','CURITIBA','PR','hml-registry',true);insert into public.fuel_price_observations(id,station_id,station_cnpj,fuel,unit,price_micros,observed_on,imported_at,source_id,validation_status,published)values('20000000-0000-4000-8000-000000000001','"+S1+"','"+CN+"','gasolina-comum','L',4000000,current_date,now(),'hml-price-a','validated',true),('20000000-0000-4000-8000-000000000002','"+S1+"','"+CN+"','gasolina-comum','L',6000000,current_date,now(),'hml-price-b','validated',true),('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000002','00000000000272','gasolina-comum','L',5000000,current_date,now(),'hml-price-a','validated',true);set local role anon;select public.fuel_search_stations('CURITIBA','PR',null,'gasolina-comum');rollback;"))
        assert result['stations'][0]['id'].endswith('0002'),'Ambiguous cross-source price must not sort as the cheapest known value'
        original=next(x for x in result['stations'] if x['id']==S1)
        assert len([x for x in original['observations'] if x['sourceId'].startswith('hml-price-')])==2
    check('equal-date conflicting official sources retain alternatives and sort after known prices',source_tie)
    def accented_search():
        result=json.loads(value("begin;insert into public.fuel_stations(id,cnpj,name,street,city,state,source_id,published)values('10000000-0000-4000-8000-000000000003','00000000000353','Posto São Pedro','Rua Açucena','SAO JOSE DOS PINHAIS','PR','hml-registry',true);set local role anon;select public.fuel_search_stations('São José dos Pinhais','PR','acucena','gasolina-comum');rollback;"))
        assert len(result['stations'])==1 and result['stations'][0]['name']=='Posto São Pedro'
    check('manual municipality and address search accepts Portuguese diacritics without geocoding',accented_search)
    check('application roles cannot invoke the identity-redaction operation',lambda:[expect_error('select fuel_private.redact_expired_identities()','42501',role) for role in ['anon','authenticated']])
    def retention():
        old='30000000-0000-4000-8000-000000000001'
        result=json.loads(value("begin;insert into fuel_private.price_reports(id,user_id,station_id,fuel,unit,price_micros,observed_at,created_at)values('"+old+"','"+A+"','"+S1+"','gasolina-comum','L',5799000,now()-interval '91 days',now()-interval '91 days');insert into fuel_private.report_events(report_id,actor_id,action,reason,created_at)values('"+old+"','"+M+"','submitted','Expired synthetic reason',now()-interval '91 days');insert into fuel_private.denunciations(report_id,user_id,reason,created_at)values('"+second+"','"+A+"','Expired synthetic reason',now()-interval '91 days');create temporary table private_before as select jsonb_build_object('reports',(select jsonb_agg(to_jsonb(x)-'user_id' order by id) from fuel_private.price_reports x),'events',(select jsonb_agg(to_jsonb(x)-array['actor_id','reason'] order by id) from fuel_private.report_events x),'denunciations',(select jsonb_agg(to_jsonb(x)-array['user_id','reason'] order by id) from fuel_private.denunciations x),'prices',(select jsonb_agg(x order by id) from public.fuel_price_observations x)) as data;select fuel_private.redact_expired_identities() as first_result into temporary table first_redaction;select jsonb_build_object('first',(select first_result from first_redaction),'second',fuel_private.redact_expired_identities(),'oldReportNull',(select user_id is null from fuel_private.price_reports where id='"+old+"'),'oldEventsNull',(select bool_and(actor_id is null and reason is null) from fuel_private.report_events where report_id='"+old+"'),'oldDenunciationNull',(select user_id is null and reason is null from fuel_private.denunciations where report_id='"+second+"' and created_at<now()-interval '90 days'),'activeUidKept',(select user_id='"+A+"' from fuel_private.price_reports where id='"+pending+"'),'historyUnchanged',(select data from private_before)=jsonb_build_object('reports',(select jsonb_agg(to_jsonb(x)-'user_id' order by id) from fuel_private.price_reports x),'events',(select jsonb_agg(to_jsonb(x)-array['actor_id','reason'] order by id) from fuel_private.report_events x),'denunciations',(select jsonb_agg(to_jsonb(x)-array['user_id','reason'] order by id) from fuel_private.denunciations x),'prices',(select jsonb_agg(x order by id) from public.fuel_price_observations x)));select set_config('request.jwt.claim.sub','"+M+"',true) into temporary table retention_uid;set local role authenticated;do $$begin begin perform public.fuel_moderate_report('"+M+"','"+old+"',1,'approved','Synthetic archived approval');raise exception 'Anonymized report unexpectedly approved';exception when insufficient_privilege then null;end;end$$;rollback;").splitlines()[0])
        assert all(result[k] for k in ['oldReportNull','oldEventsNull','oldDenunciationNull','activeUidKept','historyUnchanged'])
        assert result['first']['reportsRedacted']==1 and result['first']['eventsRedacted']==1 and result['first']['denunciationsRedacted']==1
        assert all(result['second'][k]==0 for k in ['reportsRedacted','eventsRedacted','denunciationsRedacted'])
    check('manual retention redacts only expired identities/reasons, preserves public history and is idempotent',retention)
    def account_deletion():
        user='44444444-4444-4444-8444-444444444444';rid='30000000-0000-4000-8000-000000000002'
        result=json.loads(value("begin;insert into auth.users(id,email)values('"+user+"','deleted@synthetic.example.test');insert into fuel_private.moderators(user_id)values('"+user+"');insert into fuel_private.price_reports(id,user_id,station_id,fuel,unit,price_micros,observed_at)values('"+rid+"','"+user+"','"+S1+"','gasolina-comum','L',5999000,now());insert into fuel_private.report_events(report_id,actor_id,action)values('"+rid+"','"+user+"','submitted');insert into fuel_private.denunciations(report_id,user_id,reason)values('"+second+"','"+user+"','Synthetic deletion reason');delete from auth.users where id='"+user+"';select jsonb_build_object('reportKept',(select count(*)=1 and bool_and(user_id is null) from fuel_private.price_reports where id='"+rid+"'),'eventKept',(select count(*)=1 and bool_and(actor_id is null) from fuel_private.report_events where report_id='"+rid+"'),'denunciationKept',(select count(*)=1 and bool_and(user_id is null) from fuel_private.denunciations where user_id is null),'moderatorRemoved',not exists(select 1 from fuel_private.moderators where user_id='"+user+"'));rollback;"))
        assert all(result.values()),result
    check('deleting a synthetic non-owner account unlinks identity without deleting reports or public observations',account_deletion)
    def submit_same(uid,price,stamp):
        statement="select public.fuel_submit_report('"+uid+"','"+S1+"','gasolina-comum','L',"+str(price)+",'"+stamp+"'::timestamptz,true)"
        return json.loads(as_role('authenticated',statement,uid)[0])['reportId']
    def moderate_shared(rid,revision,decision):
        return "select public.fuel_moderate_report('"+M+"','"+rid+"',"+str(revision)+",'"+decision+"','Synthetic shared observation review')"
    def shared_lifecycle():
        third='55555555-5555-4555-8555-555555555555'
        sql("insert into auth.users(id,email)values('"+third+"','shared@synthetic.example.test')")
        official=value("select coalesce(jsonb_agg(o order by id),'[]'::jsonb) from public.fuel_price_observations o where source_id<>'community'")
        stamp=value("select clock_timestamp()-interval '5 minutes'")
        left=submit_same(A,5879123,stamp);right=submit_same(B,5879123,stamp)
        first=json.loads(as_role('authenticated',moderate_shared(left,1,'approved'),M)[0])
        second_shared=json.loads(as_role('authenticated',moderate_shared(right,1,'approved'),M)[0])
        identity=first['observationId'];assert second_shared['observationId']==identity
        as_role('authenticated',moderate_shared(left,2,'rejected'),M)
        assert value("select published and validation_status='validated' from public.fuel_price_observations where id='"+identity+"'")=='t'
        assert value("select status from fuel_private.price_reports where id='"+right+"'")=='approved'
        as_role('authenticated',moderate_shared(right,2,'rejected'),M)
        assert value("select not published and validation_status='rejected' from public.fuel_price_observations where id='"+identity+"'")=='t'
        replacement=submit_same(third,5879123,stamp)
        reapproved=json.loads(as_role('authenticated',moderate_shared(replacement,1,'approved'),M)[0])
        assert reapproved['observationId']==identity,'Reapproval must preserve the unique historical observation identity'
        assert value("select published and validation_status='validated' from public.fuel_price_observations where id='"+identity+"'")=='t'
        assert value("select count(*) from public.fuel_price_observations where station_id='"+S1+"' and fuel='gasolina-comum' and price_micros=5879123 and observed_at='"+stamp+"'::timestamptz")=='1'
        assert value("select count(*) from fuel_private.report_events where report_id in('"+left+"','"+right+"','"+replacement+"') and action in('approved','rejected')")=='5'
        assert value("select coalesce(jsonb_agg(o order by id),'[]'::jsonb) from public.fuel_price_observations o where source_id<>'community'")==official
    check('shared approvals survive one withdrawal, the last withdrawal closes publication, and later approval reuses history',shared_lifecycle)
    def concurrent_shared_withdrawal():
        stamp=value("select clock_timestamp()-interval '4 minutes'")
        left=submit_same(A,5989123,stamp);right=submit_same(B,5989123,stamp)
        identity=json.loads(as_role('authenticated',moderate_shared(left,1,'approved'),M)[0])['observationId']
        assert json.loads(as_role('authenticated',moderate_shared(right,1,'approved'),M)[0])['observationId']==identity
        holder=lock(station_lock);callers=[]
        for suffix,rid in [('left',left),('right',right)]:
            callers.append(process("set application_name='fuel-shared-withdraw-"+suffix+"';begin;set local role authenticated;select set_config('request.jwt.claim.sub','"+M+"',true);"+moderate_shared(rid,2,'rejected')+";commit;"))
        deadline=time.monotonic()+10
        while time.monotonic()<deadline:
            assert all(p.poll() is None for p in callers),'Both withdrawals must wait on the intended station lock'
            if value("select count(*) from pg_stat_activity where application_name like 'fuel-shared-withdraw-%' and wait_event_type='Lock'")=='2':break
            time.sleep(.05)
        else:raise AssertionError('Both withdrawals did not reach the coordinated lock')
        release(holder)
        for caller in callers:
            _stdout,stderr=caller.communicate(timeout=10)
            assert caller.returncode==0,stderr[-500:]
        assert value("select count(*) from fuel_private.price_reports where id in('"+left+"','"+right+"') and status='rejected' and revision=3")=='2'
        assert value("select not published and validation_status='rejected' from public.fuel_price_observations where id='"+identity+"'")=='t'
        assert value("select count(*) from fuel_private.report_events where report_id in('"+left+"','"+right+"') and action='rejected'")=='2'
    check('two coordinated withdrawals of shared approved reports leave no published orphan observation',concurrent_shared_withdrawal)
    report.update({'passed':len(results),'failed':0,'results':results,'image':env['IMAGE'],'locksObservedBeforeRevocation':True,
      'sourceSha256':{name:hashlib.sha256((ROOT/name).read_bytes()).hexdigest() for name in ['supabase/fuel.sql','supabase/migrations/20261209091232_fuel_private_boundary_hardening.sql','supabase/migrations/20261127081415_fuel_radar_isolated.sql','qa/v330/fuel-security-races-test.py']}})
except Exception as failure:
    report.update({'passed':len(results),'failed':1,'results':results,'error':str(failure)[:800]});raise
finally:
    for child in processes:
        if child.poll() is None:child.terminate()
    docker(['rm','-f',NAME],check=False)
    for child in processes:
        try:child.wait(timeout=3)
        except subprocess.TimeoutExpired:child.kill()
    (ROOT/'qa/v330/fuel-security-races-report.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({'passed':len(results),'failed':0,'productionChanged':False}))
