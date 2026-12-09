"""Catalog and closure checks, called only from the disposable PostgreSQL harness."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DOC = ROOT / 'docs/v3.3.1/sql'
WRAPPERS = ('fuel_submit_report', 'fuel_denounce_observation', 'fuel_moderate_report')


def verify_executor(sql, migration):
    # PostgreSQL 17 itself creates this membership, before any GRANT by the app.
    sql('create role focal_executor nologin createrole')
    edge = json.loads(sql("""
        begin; set local role focal_executor; create role focal_new nologin;
        select json_build_object('admin',admin_option,'inherit',inherit_option,'set',set_option)
        from pg_auth_members where member='focal_executor'::regrole and roleid='focal_new'::regrole;
        rollback;
    """))
    assert edge['admin'] and not edge['inherit'] and not edge['set'], edge
    try:
        sql('set role focal_executor;\n' + migration)
    except RuntimeError as exc:
        if 'Unexpected preexisting RPC role privileges/memberships' not in str(exc):
            raise
    else:
        raise AssertionError('Expected migration to stop at the automatic membership')
    assert sql("select to_regrole('rodagem_fuel_rpc') is null") == 't'
    sql('drop role focal_executor')
    return {'automaticMembership': edge, 'migrationResult': 'blocked-at-membership-guard',
            'transactionRolledBack': True, 'hostedVerified': False}


def defaults(sql):
    result = {}
    for role in ('postgres', 'rodagem_fuel_rpc'):
        # Only this rolled-back transaction makes the alternate owner a creator.
        lines = sql(f"""
          begin; grant create on schema fuel_private,public to {role}; set local role {role};
          create function fuel_private.focal_default() returns int language sql as 'select 1';
          create function public.focal_explicit() returns int language sql as 'select 1';
          revoke all on function public.focal_explicit() from public,anon,authenticated;
          grant execute on function public.focal_explicit() to authenticated;
          select json_build_object('privateAuthExecute',has_function_privilege('authenticated',
            'fuel_private.focal_default()','execute'),'privateServiceExecute',
            has_function_privilege('service_role','fuel_private.focal_default()','execute'),
            'publicAnonExecute',has_function_privilege('anon','public.focal_explicit()','execute'),
            'privateAuthUsage',has_schema_privilege('authenticated','fuel_private','usage')) ;
          reset role; set local role authenticated; select public.focal_explicit(); rollback;
        """).splitlines()
        assert len(lines) == 2 and lines[1] == "1"
        result[role] = dict(json.loads(lines[0]), publicValue=int(lines[1]))
        assert not result[role]['publicAnonExecute']
    assert not result['postgres']['privateAuthExecute']
    assert result['rodagem_fuel_rpc']['privateAuthExecute']
    return result


def closure(sql):
    author, moderator = ('00000000-0000-4000-8000-00000000000' + n for n in ('1','2'))
    station = '10000000-0000-4000-8000-000000000001'
    payload = {'version':1,'settings':None,'records':{'versao':1,'registros':[{
        'id':'hml-day','tipo':'dia','data':'2026-11-26','ganhos':100,'combustivel':20,
        'outros':0,'entregas':1,'horas':100,'km':100}]},'routes':[],
        'gpsPreferences':{'enabled':False,'mode':'eco'},'journey':None}
    sql(f"""insert into auth.users(id) values ('{author}'),('{moderator}');
      insert into public.rodagem_sync(user_id,payload) values ('{author}','{json.dumps(payload)}');
      insert into public.business_companies(name,created_by) values ('Organização sintética','{author}');
      insert into public.business_members(company_id,user_id,role,display_name)
      select id,'{author}','owner','Pessoa sintética' from public.business_companies;
      update public.fuel_data_sources set published=true,redistribution_allowed=true,synthetic=true where id='community';
      insert into public.fuel_stations(id,cnpj,name,city,state,source_id,published)
      values ('{station}','00000000000191','Fixture','CURITIBA','PR','community',true);
      insert into fuel_private.moderators(user_id) values ('{moderator}');
      update fuel_private.settings set community_enabled=true where singleton;""")

    def call(who, expression):
        return json.loads(sql(f"begin;set local role authenticated;set local request.jwt.claim.sub='{who}';"
                              f"select public.{expression};commit;"))
    rid = call(author,f"fuel_submit_report('{author}','{station}','gasolina-comum','L',5799000,now(),true)")['reportId']
    oid = call(moderator,f"fuel_moderate_report('{moderator}','{rid}',1,'approved','Teste sintético')")['observationId']
    call(moderator,f"fuel_denounce_observation('{moderator}','{oid}','Teste sintético')")

    def snapshot():
        tables = sql("""select format('%I.%I',schemaname,tablename) from pg_tables
          where schemaname in ('public','fuel_private') and (schemaname,tablename) <>
          ('fuel_private','settings') order by 1""").splitlines()
        return {name: json.loads(sql(f"""select json_build_object('count',count(*),'sha256',
          encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t))::text,'[]'),'UTF8')),'hex'))
          from {name} t""")) for name in tables}

    catalog_sql = (ROOT/'qa/v331/sec01-catalog.sql').read_text()
    baseline = json.loads(sql(catalog_sql))
    for row in baseline['relations']:
        if row['name'].startswith('fuel_private.') and row['role'] in ('anon','authenticated','rodagem_fuel_rpc'):
            assert not any(row['effective'].values()), row
    history = snapshot()
    gate = sql("select to_jsonb(s)-'community_enabled' from fuel_private.settings s")

    for name in ('rodagem_sync','business_companies','fuel_stations','fuel_price_observations'):
        assert history['public.'+name]['count'] > 0
    for name in ('price_reports','report_events','denunciations'):
        assert history['fuel_private.'+name]['count'] > 0
    sql((DOC/'rollback-sec01.sql').read_text())
    assert sql('select community_enabled from fuel_private.settings where singleton') == 'f'
    assert sql("select to_jsonb(s)-'community_enabled' from fuel_private.settings s") == gate
    assert sql(f"""begin; set local role authenticated; set local request.jwt.claim.sub='{author}';
        select count(*) from public.business_companies;
        select public.rodagem_save_snapshot('{author}',1,payload) is not null
        from public.rodagem_sync where user_id='{author}'; rollback;""").splitlines() == ['1','t']
    closed = json.loads(sql(catalog_sql))
    for key in baseline.keys() - {'functions'}:
        assert closed[key] == baseline[key], key
    for before, after in zip(baseline['functions'],closed['functions'], strict=True):
        if before['signature'].split('(')[0].split('.')[-1] in WRAPPERS:
            assert before['execute']['authenticated'] and not after['execute']['authenticated']
            assert not after['execute']['anon']
            for k in before.keys() - {'execute','acl'}:
                assert before[k] == after[k], k
        else:
            assert before == after
    assert history == snapshot()
    sql((DOC/'reopen-sec01-test.sql').read_text())
    assert sql('select community_enabled from fuel_private.settings where singleton') == 't'
    assert baseline == json.loads(sql(catalog_sql))
    assert history == snapshot()
    call(author,f"fuel_submit_report('{author}','{station}','etanol','L',3500000,now(),true)")
    return {'catalog':baseline,'preservedTables':history,'closedAndReopened':True,
            'explicitPublicWrapperAfterReopening':True}
