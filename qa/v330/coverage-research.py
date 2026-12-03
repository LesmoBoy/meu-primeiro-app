#!/usr/bin/env python3
"""Aggregate non-commercial research of already captured public files; no downloads.

Does not emit station identities, individual prices, coordinates or a serving base.
"""
import argparse
import collections
import datetime as dt
import hashlib
import importlib.util
import json
from pathlib import Path
import resource
import time

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('coverage_fuel_import', ROOT / 'tools/fuel_import.py')
fuel = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fuel)
RMC_SOURCE = 'https://www.amep.pr.gov.br/Pagina/Sobre-RM-de-Curitiba'
RMC = ('Curitiba', 'Adrianópolis', 'Agudos do Sul', 'Almirante Tamandaré', 'Araucária', 'Balsa Nova',
       'Bocaiúva do Sul', 'Campina Grande do Sul', 'Campo do Tenente', 'Campo Largo', 'Campo Magro', 'Cerro Azul',
       'Colombo', 'Contenda', 'Doutor Ulysses', 'Fazenda Rio Grande', 'Itaperuçu', 'Lapa', 'Mandirituba', 'Piên',
       'Pinhais', 'Piraquara', 'Quatro Barras', 'Rio Branco do Sul', 'Rio Negro', 'São José dos Pinhais',
       'Quitandinha', 'Tijucas do Sul', 'Tunas do Paraná')
MAX_SECONDS = 10
MAX_RSS_MIB = 128


def digest(data):
    return hashlib.sha256(data).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache-dir', type=Path, default=Path('/workspace/radar-public-research'))
    parser.add_argument('--output', type=Path, default=ROOT / 'qa/v330/coverage-curitiba.json')
    args = parser.parse_args()
    started = time.perf_counter()
    names = ['anp-registry-pr.json', 'anp-lpc-gasolina-etanol.csv', 'anp-lpc-diesel-gnv.csv']
    data, provenance = [], []
    for name in names:
        raw = (args.cache_dir / name).read_bytes()
        meta = json.loads((args.cache_dir / (name + '.meta.json')).read_text())
        assert digest(raw) == meta['sha256'] and len(raw) == meta['bytes'] and meta['status'] == 200
        data.append(raw)
        provenance.append({key: meta[key] for key in ['sourceUrl', 'capturedAt', 'status', 'bytes', 'sha256']})
    stamp = max(item['capturedAt'] for item in provenance)
    as_of = fuel.imported_instant(stamp)
    dataset, stats = fuel.build_dataset(data[0], data[1:], cities=RMC, imported_at=as_of)
    raw_registry = json.loads(data[0])
    assert raw_registry['succeeded'] is True and raw_registry['searchPageFilter']['totalPagina'] == 1

    def summarize(stations):
        observations = [item for station in stations for item in station['observations']]
        priced = [station for station in stations if station['observations']]
        by_fuel = {}
        for kind in sorted(set(item['fuel'] for item in observations)):
            selected = [item for item in observations if item['fuel'] == kind]
            by_fuel[kind] = {'observations': len(selected), 'stations': len({item['stationId'] for item in selected}),
                             'unit': 'M3' if kind == 'gnv' else 'L',
                             'firstObservedOn': min(item['observedOn'] for item in selected),
                             'lastObservedOn': max(item['observedOn'] for item in selected)}
        freshness_cutoff = dt.date.fromisoformat(as_of[:10]) - dt.timedelta(days=7)
        recent = [item for item in observations if item['observedOn'] >= freshness_cutoff.isoformat()]
        with_coordinates = [station for station in stations if station['latitude'] is not None]
        return {'stations': len(stations), 'stationsWithCoordinates': len(with_coordinates),
                'stationsWithoutCoordinates': len(stations) - len(with_coordinates),
                'stationsWithPriceObservations': len(priced), 'stationsWithoutPriceObservations': len(stations) - len(priced),
                'pricedStationsWithCoordinates': sum(station['latitude'] is not None for station in priced),
                'priceCoveragePercent': round(len(priced) * 100 / len(stations), 2) if stations else None,
                'observations': len(observations), 'byFuel': by_fuel,
                'firstObservedOn': min((item['observedOn'] for item in observations), default=None),
                'lastObservedOn': max((item['observedOn'] for item in observations), default=None),
                'observationsWithinSevenCalendarDaysOfCapture': len(recent),
                'coordinateConfidenceCounts': dict(collections.Counter(s['coordinateConfidence'] for s in stations)),
                'coordinateValidationLabels': dict(collections.Counter(s['coordinateMetadata']['validation'] or 'not supplied' for s in stations)),
                'coordinateSrids': dict(collections.Counter(s['coordinateMetadata']['srid'] or 'not supplied' for s in stations))}

    cities = {fuel.city_key(city): city for city in RMC}
    per_city = []
    for key, label in cities.items():
        selected = [station for station in dataset['stations'] if fuel.city_key(station['address']['city']) == key]
        per_city.append({'municipality': label, **summarize(selected)})
    elapsed = time.perf_counter() - started
    rss_mib = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024  # Linux KiB.
    curitiba = next(item for item in per_city if item['municipality'] == 'Curitiba')
    report = {'classification': 'real-public-source-offline-aggregate-noncommercial-research',
              'analyzedAtUTC': dt.datetime.now(dt.timezone.utc).isoformat(), 'sourceSnapshotAsOfUTC': as_of,
              'networkRequestsDuringAnalysis': 0, 'productionConnections': 0, 'personalFinancialRecordsUsed': False,
              'redistributionAllowed': False, 'commercialLicenseStatus': 'pending-dataset-specific-confirmation',
              'rawDataBundledInCandidate': False, 'registryPRRows': len(raw_registry['data']),
              'inputPriceRows': stats['priceRows'], 'selectedRMCPriceRows': stats['selectedPriceRows'],
              'matchedRMCPriceRows': stats['matchedPriceRows'], 'unmatchedRMCPriceRows': stats['unmatchedPriceRows'],
              'duplicatePriceRows': stats['duplicatePriceRows'], 'curitiba': curitiba,
              'rmc': {'municipalityCount': len(RMC), 'definitionSource': RMC_SOURCE, **summarize(dataset['stations'])},
              'byMunicipality': per_city, 'inputs': provenance,
              'localPerformance': {'criteriaDefinedBeforeExecution': True, 'maxSeconds': MAX_SECONDS, 'maxPeakRssMiB': MAX_RSS_MIB,
                                   'elapsedSeconds': round(elapsed, 3), 'peakRssMiB': round(rss_mib, 2),
                                   'passed': elapsed <= MAX_SECONDS and rss_mib <= MAX_RSS_MIB,
                                   'scope': 'PR registry and two captured four-week CSV files, RMC subset only; not a production SLA'},
              'sourceCodeSha256': {'tools/fuel_import.py': digest((ROOT / 'tools/fuel_import.py').read_bytes()),
                                   'qa/v330/coverage-research.py': digest(Path(__file__).read_bytes())},
              'limits': ['Coverage is a snapshot of the captured registry and survey, not all real establishments or current pump prices.',
                         'Official and source-provided coordinates remain unvalidated and are not surveyed by this project.',
                         'EPSG:4674 coordinates are not asserted to be an exact EPSG:4326 transformation.',
                         'Unmatched CNPJ rows are counted, never joined by name/address or converted into a municipal average.',
                         'Corporate registry status codes are not translated without a verified official code dictionary.',
                         'No serving catalog with individual records is emitted or bundled by this script.']}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'curitibaStations': curitiba['stations'], 'curitibaPriced': curitiba['stationsWithPriceObservations'],
                      'rmcStations': report['rmc']['stations'], 'rmcPriced': report['rmc']['stationsWithPriceObservations'],
                      'matchedRMC': stats['matchedPriceRows'], 'unmatchedRMC': stats['unmatchedPriceRows'],
                      'performance': report['localPerformance']}, ensure_ascii=False))


if __name__ == '__main__':
    main()
