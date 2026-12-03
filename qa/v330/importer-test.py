#!/usr/bin/env python3
"""Synthetic fixtures only. No network or database connection."""
import copy
import csv
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import tempfile
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('radar_fuel_import', ROOT / 'tools/fuel_import.py')
fuel = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fuel)
STAMP = '2026-11-27T12:00:00.000Z'
CNPJ = 'ABCD1234000190'
OTHER_CNPJ = 'EFGH1234000190'
passed = []


def registry(rows=None, **envelope):
    if rows is None:
        rows = [dict(codigoSIMP='SINTETICO-1', cnpj=CNPJ, razaoSocial="Posto Sintético D'Água", uf='PR', municipio='CURITIBA',
                     endereco='Rua de Homologação', bairro='Centro', distribuidora='Sem bandeira sintética', latitude='-25.43',
                     longitude='-49.27', srid='4674', validacao='Posição Geográfica não validada',
                     origemInformacao='Preposto da empresa', estimativaAcuracia='', dataObtencao='20/11/2026')]
    return fuel.canonical_bytes(dict(succeeded=True, data=rows,
                                     searchPageFilter={'totalPagina': 1, 'totalRegistro': len(rows)}, **envelope))


def price_row(**changes):
    row = dict(zip(fuel.PRICE_HEADERS, ['PR', 'CURITIBA', 'Revenda sintética', CNPJ, 'Rua sintética', '1',
                                      'Centro', 'GASOLINA', '26/11/2026', '5,799', 'R$ / litro', 'Sintética']))
    row.update(changes)
    return row


def prices(rows=None, encoding='utf-8-sig'):
    stream = io.StringIO(newline='')
    writer = csv.DictWriter(stream, fieldnames=fuel.PRICE_HEADERS, delimiter=';', lineterminator='\r\n')
    writer.writeheader()
    writer.writerows(rows if rows is not None else [price_row()])
    return stream.getvalue().encode(encoding)


def build(reg=None, price_files=None, **options):
    return fuel.build_dataset(reg or registry(), price_files if price_files is not None else [prices()], imported_at=STAMP, **options)


def check(name, fn):
    fn()
    passed.append(name)
    print('PASS', name)


def rejected(code, fn):
    try:
        fn()
    except fuel.FuelImportError as error:
        assert error.code == code, (error.code, code)
    else:
        raise AssertionError('Expected safe rejection: ' + code)


def files(directory, rows=None):
    directory = Path(directory)
    reg, csv_path, out = directory / 'registry.json', directory / 'prices.csv', directory / 'catalog.json'
    reg.write_bytes(registry())
    csv_path.write_bytes(prices(rows))
    return reg, csv_path, out


def run_files(args, **kw):
    reg, csv_path, out = args
    return fuel.import_files(reg, [csv_path], out, imported_at=STAMP, **kw)


def exact():
    dataset, stats = build()
    item = dataset['stations'][0]
    assert item['cnpj'] == CNPJ and item['officialId'] == 'SINTETICO-1'
    assert item['observations'][0]['priceMicros'] == 5_799_000
    assert item['observations'][0]['observedOn'] == '2026-11-26'
    assert item['observations'][0]['importedAt'] == STAMP
    assert stats['stationsWithPrices'] == stats['stationsWithCoordinates'] == 1
    assert all(s['redistributionAllowed'] is False and s['synthetic'] is False for s in dataset['sources'])
    assert dataset['synthetic'] is False
check('valid registry and CSV preserve CNPJ, official ID, exact decimal price and effective date', exact)


def decimals():
    for value, expected in [('5,799', 5799000), ('5.799001', 5799001), ('5.799000000000', 5799000), ('0,000001', 1)]:
        assert fuel.price_micros(value) == expected
    for bad in ['5,7990001', '0', '-1', 'NaN', '1e1', '1.000,99', '1000.000001']:
        rejected('INVALID_PRICE', lambda bad=bad: fuel.price_micros(bad))
    assert fuel.cnpj(' 00.123.456/0001-90 ') == '00123456000190'
check('six effective decimal places are exact and nonrepresentable values fail without rounding', decimals)


def csv_format():
    row = price_row(**{'Revenda': 'Posto; "Com Aspas"\r\nHomologação'})
    parsed = list(fuel.csv_rows(prices([row]), fuel.PRICE_HEADERS))
    assert parsed[0]['Revenda'] == row['Revenda']
    reg_row = dict(zip(fuel.REGISTRY_HEADERS, ['1', 'Posto\nSintético', CNPJ, 'Rua; sintética', 'Centro', 'PR', 'CURITIBA', 'Sintética']))
    stream = io.StringIO(newline=''); writer = csv.DictWriter(stream, fieldnames=fuel.REGISTRY_HEADERS, delimiter=';')
    writer.writeheader(); writer.writerow(reg_row)
    dataset, _ = build(stream.getvalue().encode('utf-8-sig'))
    assert dataset['stations'][0]['name'] == 'Posto Sintético'
check('semicolon, BOM, accents, quoted separators and multiline fields are interpreted safely', csv_format)


def encoding():
    legacy = prices([price_row(**{'Revenda': 'Posto São Sintético'})], 'cp1252')
    rejected('ENCODING', lambda: build(price_files=[legacy]))
    assert build(price_files=[legacy], encoding='cp1252')[1]['matchedPriceRows'] == 1
check('encoding must be explicit and malformed UTF-8 is never silently replaced', encoding)


def duplicate():
    dataset, stats = build(price_files=[prices(), prices()])
    assert len(dataset['stations'][0]['observations']) == 1 and stats['duplicatePriceRows'] == 1
    row = json.loads(registry())['data'][0]
    dataset, stats = build(registry([row, copy.deepcopy(row)]))
    assert stats['duplicateRegistryRows'] == 1 and len(dataset['stations']) == 1
    other = {**row, 'razaoSocial': 'Outro nome sintético'}
    rejected('DUPLICATE_REGISTRY', lambda: build(registry([row, other])))
check('identical rows deduplicate while divergent registry entries fail closed', duplicate)


def association():
    rejected('NO_MATCHED_OBSERVATIONS', lambda: build(price_files=[prices([price_row(**{'CNPJ da Revenda': OTHER_CNPJ})])]))
    rejected('NO_MATCHED_OBSERVATIONS', lambda: fuel.build_dataset(registry(), [prices([price_row(**{'Municipio': 'PINHAIS'})])],
                                                                imported_at=STAMP, cities=('CURITIBA', 'PINHAIS')))
    dataset, stats = build(price_files=[prices([price_row(**{'Estado - Sigla': 'SC'})])])
    assert not dataset['stations'][0]['observations'] and stats['selectedPriceRows'] == 0
check('price association requires exact CNPJ and matching municipality/UF', association)


def units():
    for product, unit in [('GNV', 'R$ / litro'), ('GASOLINA', 'R$ / m3'), ('GLP', 'R$ / litro')]:
        rejected('INCOMPATIBLE_UNIT', lambda product=product, unit=unit: build(price_files=[prices([price_row(**{'Produto': product, 'Unidade de Medida': unit})])]))
    dataset, _ = build(price_files=[prices([price_row(**{'Produto': 'GNV', 'Unidade de Medida': 'R$ / m³'})])])
    assert dataset['stations'][0]['observations'][0]['unit'] == 'M3'
check('liquids and GNV retain independent compatible units', units)


def coordinates():
    row = json.loads(registry())['data'][0]
    blank = {**row, 'latitude': '', 'longitude': ''}
    dataset, _ = build(registry([blank])); station = dataset['stations'][0]
    assert station['latitude'] is None and station['coordinateConfidence'] == 'unknown' and station['coordinateSource'] is None
    unsupported = {**row, 'srid': '3857'}
    dataset, stats = build(registry([unsupported])); assert dataset['stations'][0]['latitude'] is None and stats['warnings']['unsupportedSrid'] == 1
    for changes in [dict(latitude='91'), dict(longitude=''), dict(latitude='NaN'), dict(latitude='45'), dict(estimativaAcuracia='-1')]:
        rejected('INVALID_COORDINATES', lambda changes=changes: build(registry([{**row, **changes}])))
    dataset, _ = build()
    assert dataset['stations'][0]['coordinateConfidence'] == 'declared'
    assert dataset['stations'][0]['coordinateMetadata']['srid'] == 'EPSG:4674'
    dataset, _ = build(registry([{**row, 'validacao': 'Posicao Geografica nao validada', 'origemInformacao': 'Agente de fiscalização da ANP'}]))
    assert dataset['stations'][0]['coordinateConfidence'] == 'declared'
check('missing coordinates stay null, unsupported SRID is explicit and invalid geometry is rejected', coordinates)


def partial():
    rejected('PARTIAL_REGISTRY', lambda: build(fuel.canonical_bytes({'succeeded': True, 'data': json.loads(registry())['data'], 'searchPageFilter': {'totalPagina': 2, 'totalRegistro': 2}})))
    rejected('PARTIAL_CSV', lambda: build(price_files=[prices().rstrip()[:-15] + b';extra;extra']))
    rejected('PARTIAL_CSV', lambda: build(price_files=[prices() + b'"unterminated']))
    rejected('CSV_HEADER', lambda: build(price_files=[b'other,header\n1,2\n']))
check('partial API pages, truncated CSV, unmatched quotes and wrong delimiters cannot publish', partial)


def history():
    previous, _ = build(price_files=[prices([price_row(**{'Data da Coleta': '26/11/2026', 'Valor de Venda': '6,001'})])])
    newer, _ = build(price_files=[prices([price_row(**{'Data da Coleta': '20/11/2026', 'Valor de Venda': '5,700'})])], existing=previous)
    obs = newer['stations'][0]['observations']; assert len(obs) == 2
    assert obs[0]['observedOn'] == '2026-11-26' and obs[0]['priceMicros'] == 6001000
    assert obs[0] == previous['stations'][0]['observations'][0]
    rejected('CONFLICTING_OBSERVATIONS', lambda: build(price_files=[prices(), prices([price_row(**{'Valor de Venda': '6,001'})])]))
    rejected('CONFLICTING_OBSERVATIONS', lambda: build(existing=previous))
check('older observations append without replacing newer history and same-day price conflicts stop', history)


def prior_geometry():
    previous, _ = build(); row = json.loads(registry())['data'][0]
    next_data, stats = build(registry([{**row, 'latitude': '', 'longitude': ''}]), existing=previous)
    assert next_data['stations'][0]['latitude'] == previous['stations'][0]['latitude']
    assert stats['warnings']['previousCoordinatesPreserved'] == 1
    next_data, stats = build(registry([{**row, 'cnpj': OTHER_CNPJ, 'codigoSIMP': 'SINTETICO-2'}]), existing=previous)
    assert len(next_data['stations']) == 2 and stats['warnings']['previousStationsPreserved'] == 1
    corrupt = copy.deepcopy(previous);corrupt['stations'][0]['observations'][0]['stationId'] = fuel.station_id(OTHER_CNPJ)
    rejected('EXISTING_INVALID', lambda: build(existing=corrupt))
check('missing new registry entries/coordinates do not erase prior valid history or provenance', prior_geometry)


def time_validation():
    for day in ['31/11/2026', '28/11/2026']:
        expected = 'INVALID_DATE' if day.startswith('31') else 'FUTURE_OBSERVATION'
        rejected(expected, lambda day=day: build(price_files=[prices([price_row(**{'Data da Coleta': day})])]))
    rejected('INVALID_DATE', lambda: fuel.imported_instant('2026-11-27T12:00:00'))
check('invalid/future effective dates and timezone-free import times are refused', time_validation)


def atomic_idempotence():
    with tempfile.TemporaryDirectory() as directory:
        args = files(directory); first = run_files(args); out = args[-1]; before = out.read_bytes(); before_mtime = out.stat().st_mtime_ns
        second = run_files(args)
        assert second['status'] == 'unchanged' and out.read_bytes() == before and out.stat().st_mtime_ns == before_mtime
        args[1].write_bytes(prices([price_row(**{'Valor de Venda': '0'})]))
        rejected('INVALID_PRICE', lambda: run_files(args)); assert out.read_bytes() == before
        args[1].write_bytes(prices() + b'"incomplete')
        rejected('PARTIAL_CSV', lambda: run_files(args)); assert out.read_bytes() == before
        assert first['redistributionAllowed'] is False and first['databaseChanged'] is False
check('unchanged inputs skip work and malformed updates preserve the last valid JSON byte-for-byte', atomic_idempotence)


def interrupted_prepare():
    with tempfile.TemporaryDirectory() as directory:
        args = files(directory);run_files(args);out = args[-1];before = out.read_bytes()
        args[1].write_bytes(prices([price_row(**{'Data da Coleta': '25/11/2026'})]))
        original = fuel.atomic_write
        def fail_output(path, content):
            if Path(path) == out:raise OSError('synthetic interruption')
            return original(path, content)
        with patch.object(fuel, 'atomic_write', fail_output):
            try:run_files(args)
            except OSError:pass
            else:raise AssertionError('Expected interrupted preparation')
        assert out.read_bytes() == before
        assert run_files(args)['status'] == 'prepared'
check('interruption before the JSON commit marker retains the valid base and recovers on retry', interrupted_prepare)


def protected_paths():
    with tempfile.TemporaryDirectory() as directory:
        args = files(directory);before = args[1].read_bytes()
        rejected('OUTPUT_PATH', lambda: run_files(args, sql_output=args[1])); assert args[1].read_bytes() == before
        rejected('OUTPUT_PATH', lambda: fuel.import_files(args[0], [args[1]], args[0], imported_at=STAMP))
check('output and SQL artifacts cannot overwrite an input or one another', protected_paths)


def sql_adapter():
    with tempfile.TemporaryDirectory() as directory:
        args = files(directory); sql_path = Path(directory) / 'prepared.sql'
        first = run_files(args, sql_output=sql_path);sql = sql_path.read_text();before = args[-1].read_bytes()
        assert sql.count('select fuel_private.begin_import(') == sql.count('select fuel_private.finalize_import(') == 2
        assert sql.startswith('-- ARTEFATO LOCAL') and sql.rstrip().endswith('commit;')
        assert "D''Água" in sql and 'stationCnpj' in sql and 'redistribution_allowed=true' not in sql
        assert 'create ' not in sql.lower() and 'grant ' not in sql.lower() and 'alter ' not in sql.lower()
        assert first['sqlOutputSha256'] == hashlib.sha256(sql.encode()).hexdigest()
        second = run_files(args, sql_output=sql_path);assert second['status'] == 'unchanged' and sql_path.read_text() == sql and args[-1].read_bytes() == before
        sql_path.unlink();assert run_files(args, sql_output=sql_path)['status'] == 'unchanged';assert sql_path.read_text() == sql
check('admin-only SQL preparation uses two deterministic runs, escaped literals and idempotent batches without activation', sql_adapter)


def sql_batches():
    template = json.loads(registry())['data'][0]
    registries = [{**template, 'cnpj': 'ABCD' + str(i).zfill(8) + '90', 'codigoSIMP': 'SINTETICO-' + str(i)} for i in range(501)]
    price_rows = [price_row(**{'CNPJ da Revenda': row['cnpj']}) for row in registries]
    dataset, _ = build(registry(registries), [prices(price_rows)])
    sql = fuel.render_sql(dataset, 'a' * 64)
    assert sql.count('select fuel_private.stage_import_batch(') == 4
    assert sql.count('select fuel_private.finalize_import(') == 2
check('more than five hundred records are staged as bounded registry and price batches', sql_batches)


def no_private_fields():
    previous, _ = build()
    previous['stations'][0]['driverEmail'] = 'private-synthetic@example.test'
    dataset, _ = build(existing=previous)
    assert 'driverEmail' not in fuel.canonical_bytes(dataset).decode()
    previous['stations'][0]['observations'][0]['userId'] = 'synthetic-private-uid'
    rejected('EXISTING_INVALID', lambda: build(existing=previous))
    rejected('INVALID_TEXT', lambda: fuel.text('Posto\ud800', 'Nome'))
check('historical artifacts cannot forward arbitrary identity fields or invalid Unicode into public data', no_private_fields)


def locking():
    import fcntl
    with tempfile.TemporaryDirectory() as directory:
        args = files(directory);run_files(args);before = args[-1].read_bytes()
        with args[-1].with_name(args[-1].name + '.lock').open('a+b') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            rejected('IMPORT_BUSY', lambda: run_files(args))
        assert args[-1].read_bytes() == before
check('concurrent import attempts cannot interleave the output commit', locking)


def bounded_inputs():
    with tempfile.TemporaryDirectory() as directory:
        args = files(directory)
        run_files(args)
        before = args[-1].read_bytes()
        with patch.object(fuel, 'MAX_INPUT_FILES', 2):
            rejected('INPUT_LIMIT', lambda: fuel.import_files(args[0], [args[1], args[1]], args[2], imported_at=STAMP))
        with patch.object(fuel, 'MAX_TOTAL_INPUT_BYTES', args[0].stat().st_size + args[1].stat().st_size - 1):
            rejected('INPUT_LIMIT', lambda: run_files(args))
        assert args[-1].read_bytes() == before
check('file-count and total-byte limits reject excessive input sets while preserving the last valid output', bounded_inputs)


def canonical_core():
    dataset, _ = build()
    run = subprocess.run(['node', '-e', "const c=require('./fuel-core.js');let s='';process.stdin.on('data',x=>s+=x);process.stdin.on('end',()=>{let d=c.validateDataset(JSON.parse(s));console.log(JSON.stringify({stations:d.stations.length,price:d.stations[0].observations[0].priceMicros,officialId:d.stations[0].officialId,licensed:d.sources[0].redistributionAllowed}));});"],
                         input=json.dumps(dataset),text=True,capture_output=True,cwd=ROOT,timeout=15)
    assert run.returncode == 0, run.stderr
    result=json.loads(run.stdout);assert result == {'stations': 1, 'price': 5799000, 'officialId': 'SINTETICO-1', 'licensed': False}
check('the real JavaScript core accepts the import artifact without losing price precision or provenance', canonical_core)

report={'classification':'automated-local-offline-importer-with-synthetic-fixtures','passed':passed,'failures':[],
        'networkRequests':0,'databaseConnections':0,'productionMutation':False,'realFinancialData':False,
        'sqlArtifactExecutedByThisSuite':False,'sourcesSha256':{'tools/fuel_import.py':hashlib.sha256((ROOT/'tools/fuel_import.py').read_bytes()).hexdigest(),
                                                           'qa/v330/importer-test.py':hashlib.sha256(Path(__file__).read_bytes()).hexdigest()}}
(ROOT/'qa/v330/importer-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'passed':len(passed),'failed':0,'networkRequests':0}))
