#!/usr/bin/env python3
"""Execute the offline importer's generated SQL in a disposable local DB only."""
import csv
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import uuid

ROOT = Path(__file__).resolve().parents[2]
IMAGE = 'postgres:17-alpine@sha256:a77aa70e641402a21411b92b721c58d10f23b50ae5fdd2333efd22d166e1e5f7'
NAME = 'rodagem-fuel-import-' + uuid.uuid4().hex[:10]
spec = importlib.util.spec_from_file_location('fuel_import_sql_test', ROOT / 'tools/fuel_import.py')
fuel = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fuel)
passed = []


def docker(args, content=None, check=True):
    result = subprocess.run(['docker', *args], input=content, text=True, capture_output=True, timeout=120)
    if check and result.returncode:
        raise AssertionError('Local disposable Docker/SQL command failed: ' + result.stderr[-3000:])
    return result


def sql(statement, check=True):
    return docker(['exec', '-i', NAME, 'psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres'], statement, check)


def state():
    return sql("select jsonb_build_object('stations',(select jsonb_agg(s order by id) from public.fuel_stations s),"
               "'prices',(select jsonb_agg(o order by id) from public.fuel_price_observations o),"
               "'runs',(select jsonb_agg(r order by id) from fuel_private.import_runs r));").stdout.strip()


try:
    docker(['run', '-d', '--rm', '--network', 'none', '--log-driver', 'none', '--name', NAME,
            '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', IMAGE])
    for _ in range(100):
        if docker(['exec', NAME, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'], check=False).returncode == 0:
            break
        time.sleep(.1)
    else:
        raise AssertionError('Final TCP PostgreSQL server not ready')
    sql("create schema auth; create role anon nologin; create role authenticated nologin; "
        "create role service_role nologin bypassrls; "
        "create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}'::jsonb,email_confirmed_at timestamptz); "
        "create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; "
        "create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$; "
        "grant usage on schema auth to anon,authenticated; grant execute on function auth.uid(),auth.jwt() to anon,authenticated;")
    migrations = sorted((ROOT / 'supabase/migrations').glob('*.sql'))
    assert len(migrations) == 7 and migrations[6].name == '20261209091232_fuel_private_boundary_hardening.sql'
    for migration in migrations:
        sql(migration.read_text())
    with tempfile.TemporaryDirectory(prefix='rodagem-import-cli-') as directory:
        temp = Path(directory)
        registry = temp / 'registry.json'
        prices = temp / 'prices.csv'
        output = temp / 'catalog.json'
        artifact = temp / 'catalog.sql'
        registry.write_text(json.dumps({'succeeded': True, 'data': [{
            'codigoSIMP': 'HML-ONLY', 'cnpj': 'ABCD1234000190', 'razaoSocial': "Posto Sintético D'Água",
            'uf': 'PR', 'municipio': 'CURITIBA', 'endereco': 'Rua sintética', 'bairro': 'Centro',
            'distribuidora': 'Homologação', 'latitude': None, 'longitude': None}],
            'searchPageFilter': {'totalPagina': 1, 'totalRegistro': 1}}, ensure_ascii=False))
        stream = io.StringIO(newline='')
        writer = csv.DictWriter(stream, fieldnames=fuel.PRICE_HEADERS, delimiter=';', lineterminator='\r\n')
        writer.writeheader()
        writer.writerow(dict(zip(fuel.PRICE_HEADERS, ['PR', 'CURITIBA', "Posto Sintético D'Água", 'ABCD1234000190',
            'Rua sintética', '1', 'Centro', 'GASOLINA', '26/11/2026', '5,799123', 'R$ / litro', 'Homologação'])))
        prices.write_bytes(stream.getvalue().encode('utf-8-sig'))
        command = [sys.executable, 'tools/fuel_import.py', 'import', '--registry', str(registry), '--prices', str(prices),
                   '--city', 'CURITIBA', '--state', 'PR', '--imported-at', '2026-11-27T12:00:00Z',
                   '--output', str(output), '--sql-output', str(artifact)]
        run = subprocess.run(command, cwd=ROOT, text=True, capture_output=True, timeout=30)
        assert run.returncode == 0, run.stderr
        sql(artifact.read_text())
        row = json.loads(sql("select jsonb_build_object('name',s.name,'cnpj',s.cnpj,'priceMicros',o.price_micros,"
            "'observedOn',o.observed_on,'unit',o.unit) from public.fuel_stations s join public.fuel_price_observations o on o.station_id=s.id;").stdout)
        assert row == {'name': "Posto Sintético D'Água", 'cnpj': 'ABCD1234000190', 'priceMicros': 5799123,
                       'observedOn': '2026-11-26', 'unit': 'L'}
        passed.append('real CLI-generated SQL executes with exact CNPJ, escaped text, six decimal places and effective date')
        before = state()
        sql(artifact.read_text())
        assert state() == before
        passed.append('replaying the generated two-run SQL artifact preserves all imported rows, timestamps and runs')
        assert sql('select count(*) from public.fuel_data_sources where published or redistribution_allowed;').stdout.strip() == '0'
        anonymous = sql("begin; set local role anon; select public.fuel_search_stations(p_city=>'CURITIBA',p_state=>'PR',p_fuel=>'gasolina-comum'); commit;")
        assert json.loads(anonymous.stdout)['stations'] == []
        passed.append('prepared import never activates licensing, public source exposure or community')
        dataset = json.loads(output.read_text())
        partial = fuel.render_sql(dataset, 'b' * 64)
        lines = partial.splitlines()
        # Remove only the observation staging batch while leaving the expected
        # count and finalization intact: publication must reject the whole TX.
        partial = '\n'.join(line for line in lines if not (line.startswith('select fuel_private.stage_import_batch(') and ",'[]'::jsonb," in line))
        failed = sql('\\set VERBOSITY verbose\n' + partial, check=False)
        assert failed.returncode != 0 and '22023:' in failed.stderr
        assert state() == before
        passed.append('an interrupted generated observation batch rolls back both runs and preserves the last valid catalog')
    report = {'classification': 'local-real-PostgreSQL-generated-offline-import-SQL-with-synthetic-fixtures',
        'passed': passed, 'failed': 0, 'network': 'none', 'productionMutation': False,
        'realFinancialData': False, 'realANPDataRedistributed': False, 'remoteSchedulesEnabled': False,
        'image': IMAGE, 'sourceSha256': {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in
            ['tools/fuel_import.py','supabase/migrations/20261209091232_fuel_private_boundary_hardening.sql', 'supabase/fuel.sql', str(Path(__file__).relative_to(ROOT))]}}
    (ROOT / 'qa/v330/import-sql-report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'passed': len(passed), 'failed': 0, 'productionMutation': False}))
finally:
    docker(['rm', '-f', NAME], check=False)
