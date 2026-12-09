"""Disposable PostgreSQL catalog diagnosis, not security approval or production access."""
import pathlib,subprocess,uuid,time,json,hashlib,re
from sec01_focal import verify_executor, defaults, closure
ROOT=pathlib.Path(__file__).resolve().parents[2]
NAME='rodagem-sec01-'+uuid.uuid4().hex[:10]
IMAGE=re.search(r"IMAGE='([^']+)'",(ROOT/'qa/v330/fuel-postgres-test.py').read_text()).group(1)
report={'classification':'real-local-PostgreSQL-pre-hardening-diagnostic','productionChanged':False,'securityFindingClosed':False,'image':IMAGE,'observations':{},'executionCompleted':False}
def docker(args,stdin=None,check=True):
    r=subprocess.run(['docker',*args],input=stdin,text=True,capture_output=True,timeout=90)
    if check and r.returncode:raise RuntimeError(r.stderr[-2000:])
    return r
def sql(s):return docker(['exec','-i',NAME,'psql','-XqAt','-v','ON_ERROR_STOP=1','-U','postgres'],s).stdout.strip()
try:
    docker(['run','-d','--rm','--network','none','--log-driver','none','--name',NAME,'--tmpfs','/var/lib/postgresql/data:rw,size=128m','-e','POSTGRES_HOST_AUTH_METHOD=trust',IMAGE])
    for _ in range(60):
        if docker(['exec',NAME,'pg_isready','-h','127.0.0.1','-U','postgres'],check=False).returncode==0:break
        time.sleep(.2)
    else:raise RuntimeError('PostgreSQL setup not ready')
    sql("create schema auth; create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}'::jsonb,email_confirmed_at timestamptz); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$; grant usage on schema auth to anon,authenticated; grant execute on function auth.uid(),auth.jwt() to anon,authenticated;")
    migrations=sorted((ROOT/'supabase/migrations').glob('*.sql'));assert len(migrations)==7
    for p in migrations[:6]:sql(p.read_text())
    inventory=json.loads(sql("select json_agg(json_build_object('signature',p.oid::regprocedure::text,'securityDefiner',p.prosecdef,'owner',r.rolname,'ownerBypassRls',r.rolbypassrls,'searchPath',p.proconfig,'anonExecute',has_function_privilege('anon',p.oid,'execute'),'authenticatedExecute',has_function_privilege('authenticated',p.oid,'execute')) order by p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles r on r.oid=p.proowner where n.nspname='fuel_private'"))
    report['observations']['privateFunctions']=inventory
    report['observations']['authenticatedSchemaUsage']=sql("select has_schema_privilege('authenticated','fuel_private','usage')")=='t'
    report['observations']['privateForcedRls']=json.loads(sql("select json_agg(json_build_object('table',c.relname,'rls',c.relrowsecurity,'forceRls',c.relforcerowsecurity)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='fuel_private' and c.relkind='r'"))
    probe=sql("begin; create function fuel_private.sec01_future_probe() returns integer language sql security invoker set search_path='' as $$ select 1 $$; select has_function_privilege('authenticated','fuel_private.sec01_future_probe()','execute'); rollback;")
    report['observations']['futureFunctionDefaultsAllowAuthenticatedExecute']=probe=='t'
    report['observations']['internalAuthenticatedCallableCount']=sum(f['authenticatedExecute'] for f in inventory)
    report['findings']=['Authenticated schema usage and direct EXECUTE on internal wrappers need hardening against accidental API exposure.','Future-function default privileges must be restricted for the actual migration owner.','PostgREST production schema configuration and moderator/business-role HTTP tests are not verified by this catalog diagnostic.']
    report['sourceSha256']={str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in migrations}
    report['nonSuperExecutor']=verify_executor(sql,migrations[6].read_text())
    sql(migrations[6].read_text());sql(migrations[6].read_text())
    after=json.loads(sql("select json_build_object('schemaUsage',has_schema_privilege('authenticated','fuel_private','usage'),'directExecute',(select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='fuel_private' and has_function_privilege('authenticated',p.oid,'execute')),'rpcCreate',has_schema_privilege('rodagem_fuel_rpc','public','create'),'wrapperCount',(select count(*) from pg_proc p join pg_roles r on r.oid=p.proowner where r.rolname='rodagem_fuel_rpc' and p.prosecdef and p.proconfig @> ARRAY['search_path=\"\"']))"))
    assert after=={'schemaUsage':False,'directExecute':0,'rpcCreate':False,'wrapperCount':3},after
    report['observations']['afterHardening']=after
    probe=sql("begin; create function fuel_private.sec01_future_probe() returns integer language sql security invoker set search_path='' as $$ select 1 $$; select has_function_privilege('authenticated','fuel_private.sec01_future_probe()','execute'); rollback;")
    assert probe=='f';report['observations']['futureFunctionExecuteAfterHardening']=False
    report['findings']=['Private direct privileges removed in isolated candidate; live PostgREST exposure, four company roles, moderation and production ownership still need dedicated verification.']
    report['defaultProbe']=defaults(sql)
    report['closure']=closure(sql)
    report['executionCompleted']=True
    print(json.dumps({'executionCompleted':True,'privateFunctions':len(inventory),'directAuthenticatedFunctions':report['observations']['internalAuthenticatedCallableCount'],'futureFunctionExecute':report['observations']['futureFunctionDefaultsAllowAuthenticatedExecute'],'findingClosed':False}))
except Exception as e:
    report['error']=str(e);raise
finally:
    docker(['rm','-f',NAME],check=False)
    (ROOT/'qa/v331/sec01-preflight-report.json').write_text(json.dumps(report,indent=2)+'\n')
