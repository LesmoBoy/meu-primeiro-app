#!/usr/bin/env python3
"""Offline ANP import artifacts. No database connection, credentials or scheduler.

Real public files may be inspected for non-commercial research. Source licensing
must be cleared separately before any redistribution or commercial activation.
"""
from __future__ import annotations

import argparse
import copy
import csv
import datetime as dt
import hashlib
import io
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import unicodedata
import uuid
from decimal import Decimal, InvalidOperation

PRICE_SCALE = 1_000_000
MAX_PRICE_MICROS = 1_000_000_000
MAX_INPUT_BYTES = 64 * 1024 * 1024
MAX_TOTAL_INPUT_BYTES = 64 * 1024 * 1024
MAX_INPUT_FILES = 16
MAX_ROWS = 250_000
FORMAT_VERSION = 1
REGISTRY_URL = 'https://revendedoresapi.anp.gov.br/swagger/index.html'
PRICE_URL = 'https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis'
PRICE_HEADERS = ('Estado - Sigla', 'Municipio', 'Revenda', 'CNPJ da Revenda', 'Nome da Rua', 'Numero Rua',
                 'Bairro', 'Produto', 'Data da Coleta', 'Valor de Venda', 'Unidade de Medida', 'Bandeira')
REGISTRY_HEADERS = ('CODIGOISIMP', 'RAZAOSOCIAL', 'CNPJ', 'ENDERECO', 'BAIRRO', 'UF', 'MUNICIPIO', 'BANDEIRA')
FUELS = {'GASOLINA': 'gasolina-comum', 'GASOLINA ADITIVADA': 'gasolina-aditivada', 'ETANOL': 'etanol',
         'DIESEL': 'diesel-s500', 'DIESEL S500': 'diesel-s500', 'DIESEL S-500': 'diesel-s500',
         'DIESEL S10': 'diesel-s10', 'DIESEL S-10': 'diesel-s10', 'GNV': 'gnv'}
SOURCES = [{'id': 'anp-registry', 'label': 'ANP — cadastro de revendedores', 'url': REGISTRY_URL,
            'kind': 'official', 'freshnessHours': 336, 'synthetic': False,
            'redistributionAllowed': False, 'licenseStatus': 'commercial-review-pending'},
           {'id': 'anp-lpc', 'label': 'ANP — pesquisa semanal de preços', 'url': PRICE_URL,
            'kind': 'official', 'freshnessHours': 168, 'synthetic': False,
            'redistributionAllowed': False, 'licenseStatus': 'commercial-review-pending'}]
SQL_BATCH_ROWS = 500
SQL_BATCH_BYTES = 1024 * 1024
STATES = set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split())


class FuelImportError(ValueError):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def fail(code, message):
    raise FuelImportError(code, message)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def text(value, label, maximum=200, optional=False):
    if optional and (value is None or value == ''):
        return None
    if not isinstance(value, str) or re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]', value) or \
            any(0xD800 <= ord(character) <= 0xDFFF for character in value):
        fail('INVALID_TEXT', f'{label}: texto inválido.')
    value = ' '.join(unicodedata.normalize('NFC', value).strip().split())
    if not value or len(value) > maximum:
        fail('INVALID_TEXT', f'{label}: tamanho incompatível.')
    return value


def city_key(value):
    value = text(value, 'Município', 100)
    return ''.join(c for c in unicodedata.normalize('NFKD', value) if not unicodedata.combining(c)).upper()


def cnpj(value):
    if not isinstance(value, str) or re.search(r'[^A-Za-z0-9.\-/\s]', value):
        fail('INVALID_CNPJ', 'CNPJ incompatível; preserve seus caracteres e zeros iniciais.')
    normalized = re.sub(r'[.\-/\s]', '', value).upper()
    if not re.fullmatch(r'[A-Z0-9]{12}[0-9]{2}', normalized) or normalized == '0' * 14:
        fail('INVALID_CNPJ', 'CNPJ deve conter 14 caracteres estruturais.')
    return normalized


def price_micros(value):
    if not isinstance(value, str) or not re.fullmatch(r'\d{1,4}(?:[.,]\d{1,18})?', value.strip()):
        fail('INVALID_PRICE', 'Preço decimal incompatível.')
    try:
        scaled = Decimal(value.strip().replace(',', '.')) * PRICE_SCALE
    except InvalidOperation:
        fail('INVALID_PRICE', 'Preço decimal incompatível.')
    if scaled != scaled.to_integral_value() or not 0 < scaled <= MAX_PRICE_MICROS:
        fail('INVALID_PRICE', 'Preço exige arredondamento ou excede os limites seguros.')
    return int(scaled)


def observed_day(value):
    if not isinstance(value, str):
        fail('INVALID_DATE', 'Data efetiva inválida.')
    value = value.strip()
    try:
        parsed = None
        if re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
            parsed = dt.date.fromisoformat(value)
        if re.fullmatch(r'\d{1,2}/\d{1,2}/\d{4}', value):
            parsed = dt.datetime.strptime(value, '%d/%m/%Y').date()
        if parsed and dt.date(1900, 1, 1) <= parsed <= dt.date(2200, 1, 1):
            return parsed.isoformat()
    except ValueError:
        pass
    fail('INVALID_DATE', 'Data efetiva inválida.')


def imported_instant(value):
    try:
        parsed = dt.datetime.fromisoformat(value.replace('Z', '+00:00'))
        if parsed.tzinfo is None:
            raise ValueError()
        return parsed.astimezone(dt.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
    except (AttributeError, ValueError):
        fail('INVALID_DATE', 'Data de importação deve conter fuso horário.')


def station_id(value):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, 'https://anp.gov.br/revendedores/cnpj/' + cnpj(value)))


def observation_id(station, fuel, day, price, source='anp-lpc', conditions=None):
    key = json.dumps([source, station, fuel, day, price, conditions], ensure_ascii=False, separators=(',', ':'))
    return str(uuid.uuid5(uuid.NAMESPACE_URL, 'https://anp.gov.br/precos/' + key))


def read_bytes(path):
    path = Path(path)
    if not path.is_file() or path.stat().st_size > MAX_INPUT_BYTES:
        fail('INPUT_LIMIT', 'Arquivo ausente ou maior que o limite local de 64 MiB.')
    with path.open('rb') as stream:
        raw = stream.read(MAX_INPUT_BYTES + 1)
    if len(raw) > MAX_INPUT_BYTES:
        fail('INPUT_LIMIT', 'O arquivo cresceu além do limite local de 64 MiB.')
    return raw


def csv_rows(raw, headers, encoding='utf-8-sig'):
    if encoding not in ('utf-8-sig', 'utf-8', 'iso-8859-1', 'cp1252'):
        fail('ENCODING', 'Codificação não suportada explicitamente.')
    try:
        decoded = raw.decode(encoding, errors='strict')
    except UnicodeDecodeError:
        fail('ENCODING', 'O arquivo não corresponde à codificação declarada; nenhum dado foi convertido silenciosamente.')
    reader = csv.DictReader(io.StringIO(decoded, newline=''), delimiter=';', strict=True)
    if reader.fieldnames is None or len(reader.fieldnames) != len(set(reader.fieldnames)) or not set(headers).issubset(reader.fieldnames):
        fail('CSV_HEADER', 'Cabeçalho ANP incompatível; mantenha delimitador ponto e vírgula e campos oficiais.')
    count = 0
    try:
        for row in reader:
            count += 1
            if count > MAX_ROWS:
                fail('INPUT_LIMIT', 'O arquivo excede o limite seguro de linhas.')
            if None in row or any(value is None for value in row.values()):
                fail('PARTIAL_CSV', 'Linha CSV incompleta ou com quantidade incompatível de colunas.')
            yield row
    except csv.Error:
        fail('PARTIAL_CSV', 'CSV malformado ou interrompido.')


def coordinates(row, warnings):
    metadata = {'srid': None, 'accuracyMeters': None, 'validation': None, 'collectedOn': None, 'source': None}
    latitude, longitude = row.get('latitude'), row.get('longitude')
    if latitude in (None, '') and longitude in (None, ''):
        return None, None, None, 'unknown', metadata
    if latitude in (None, '') or longitude in (None, ''):
        fail('INVALID_COORDINATES', 'Par de coordenadas incompleto.')
    try:
        lat, lon = float(Decimal(str(latitude))), float(Decimal(str(longitude)))
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError()
    except (InvalidOperation, ValueError, OverflowError):
        fail('INVALID_COORDINATES', 'Coordenadas não são números geográficos válidos.')
    srid = str(row.get('srid') or '').replace('EPSG:', '')
    if srid not in ('4326', '4674'):
        warnings['unsupportedSrid'] += 1
        return None, None, None, 'unknown', metadata
    if not (-35.5 <= lat <= 6.5 and -74 <= lon <= -32):
        fail('INVALID_COORDINATES', 'Coordenadas fora da área de cadastro brasileiro; revise a origem.')
    origin = text(row.get('origemInformacao'), 'Origem', 160, True)
    validation = text(row.get('validacao'), 'Validação', 80, True)
    accuracy = row.get('estimativaAcuracia')
    if accuracy not in (None, ''):
        try:
            accuracy = float(Decimal(str(accuracy).replace(',', '.')))
            if not 0 <= accuracy <= 1_000_000:
                raise ValueError()
        except (InvalidOperation, ValueError, OverflowError):
            fail('INVALID_COORDINATES', 'Precisão declarada inválida.')
    else:
        accuracy = None
    collected = row.get('dataObtencao')
    # The ANP remains the source even when the position itself is unvalidated.
    coordinate_source = origin or 'ANP — origem da coordenada não detalhada'
    confidence = 'declared'
    if validation and city_key(validation) in ('VALIDADA', 'POSICAO GEOGRAFICA VALIDADA'):
        confidence = 'official' if origin and 'FISCALIZA' in city_key(origin) else 'declared'
    metadata = {'srid': 'EPSG:' + srid, 'accuracyMeters': accuracy, 'validation': validation,
                'collectedOn': observed_day(collected) if collected else None, 'source': 'anp-registry'}
    return lat, lon, coordinate_source, confidence, metadata


def load_registry(raw, state, cities, stats, encoding='utf-8-sig'):
    try:
        if raw.lstrip().startswith((b'{', b'[')):
            value = json.loads(raw)
            if isinstance(value, dict):
                if value.get('succeeded') is not True or not isinstance(value.get('data'), list):
                    fail('REGISTRY_FORMAT', 'Envelope da API de revendedores não confirmou dados.')
                page = value.get('searchPageFilter') or {}
                if page.get('totalPagina', 1) != 1 or page.get('totalRegistro', len(value['data'])) != len(value['data']):
                    fail('PARTIAL_REGISTRY', 'A resposta da API está paginada ou incompleta; reúna todas as páginas antes de importar.')
                rows = value['data']
            elif isinstance(value, list):
                rows = value
            else:
                fail('REGISTRY_FORMAT', 'Formato de cadastro incompatível.')
            if len(rows) > MAX_ROWS:
                fail('INPUT_LIMIT', 'Cadastro excede o limite local.')
        else:
            rows = ({'codigoSIMP': r['CODIGOISIMP'], 'razaoSocial': r['RAZAOSOCIAL'], 'cnpj': r['CNPJ'],
                     'endereco': r['ENDERECO'], 'bairro': r['BAIRRO'], 'uf': r['UF'], 'municipio': r['MUNICIPIO'],
                     'distribuidora': r['BANDEIRA']} for r in csv_rows(raw, REGISTRY_HEADERS, encoding))
        stations = {}
        for row in rows:
            stats['registryRows'] += 1
            if not isinstance(row, dict):
                fail('REGISTRY_FORMAT', 'Registro de cadastro incompatível.')
            row_state = text(row.get('uf'), 'UF', 2).upper()
            row_city = text(row.get('municipio'), 'Município', 100)
            if row_state != state or cities and city_key(row_city) not in cities:
                continue
            official_cnpj = cnpj(row.get('cnpj'))
            legal_name = text(row.get('razaoSocial'), 'Razão social', 180)
            lat, lon, origin, confidence, metadata = coordinates(row, stats['warnings'])
            station = {'id': station_id(official_cnpj), 'cnpj': official_cnpj,
                       'officialId': text(str(row['codigoSIMP']), 'Identificador oficial', 100) if row.get('codigoSIMP') is not None else None,
                       'name': legal_name, 'legalName': legal_name,
                       'brand': text(row.get('distribuidora'), 'Bandeira', 100, True),
                       'address': {'street': text(row.get('endereco'), 'Endereço', 180, True), 'number': None,
                                   'district': text(row.get('bairro'), 'Bairro', 100, True), 'city': row_city,
                                   'state': row_state, 'ibgeCode': None},
                       'latitude': lat, 'longitude': lon, 'coordinateSource': origin, 'coordinateConfidence': confidence,
                       'coordinateMetadata': metadata, 'status': 'unknown', 'sourceId': 'anp-registry', 'observations': []}
            if official_cnpj in stations and stations[official_cnpj] != station:
                fail('DUPLICATE_REGISTRY', 'Mesmo CNPJ possui cadastros divergentes; revise antes de publicar.')
            if official_cnpj in stations:
                stats['duplicateRegistryRows'] += 1
            stations[official_cnpj] = station
        if not stations:
            fail('EMPTY_REGISTRY', 'Nenhum posto corresponde ao escopo solicitado.')
        return stations
    except (json.JSONDecodeError, UnicodeDecodeError):
        fail('REGISTRY_FORMAT', 'Cadastro JSON inválido ou interrompido.')


def fuel_and_unit(product, unit):
    fuel = FUELS.get(city_key(product))
    normalized = ' '.join(unicodedata.normalize('NFKC', unit).lower().split())
    allowed = {'r$ / litro': 'L', 'r$/litro': 'L', 'r$ / l': 'L', 'r$/l': 'L',
               'r$ / m3': 'M3', 'r$/m3': 'M3'}
    result = allowed.get(normalized)
    if not fuel or not result or (fuel == 'gnv') != (result == 'M3'):
        fail('INCOMPATIBLE_UNIT', 'Combustível e unidade não são compatíveis para comparação.')
    return fuel, result


def previous_observation(item, station):
    if not isinstance(item, dict):
        fail('EXISTING_INVALID', 'O histórico anterior contém observação incompatível.')
    expected = {'id', 'stationId', 'fuel', 'unit', 'priceMicros', 'observedOn', 'observedAt',
                'importedAt', 'sourceId', 'validationStatus', 'conditions'}
    if set(item) != expected or item['sourceId'] != 'anp-lpc' or item['validationStatus'] != 'validated':
        fail('EXISTING_INVALID', 'O histórico anterior não é um artefato oficial deste importador.')
    fuel, unit = item['fuel'], item['unit']
    value = item['priceMicros']
    if fuel not in FUELS.values() or unit != ('M3' if fuel == 'gnv' else 'L') or \
            not isinstance(value, int) or isinstance(value, bool) or not 0 < value <= MAX_PRICE_MICROS:
        fail('EXISTING_INVALID', 'Preço ou unidade anterior inválidos.')
    day = observed_day(item['observedOn'])
    stamp = imported_instant(item['importedAt'])
    if day > stamp[:10] or item['observedAt'] is not None:
        fail('EXISTING_INVALID', 'A precisão temporal anterior é incompatível com a pesquisa diária ANP.')
    conditions = text(item['conditions'], 'Condições comerciais', 240, True)
    if item['stationId'] != station['id'] or item['id'] != observation_id(station['id'], fuel, day, value, conditions=conditions):
        fail('EXISTING_INVALID', 'Observação anterior não corresponde ao posto e conteúdo identificados.')
    return {'id': item['id'], 'stationId': station['id'], 'fuel': fuel, 'unit': unit,
            'priceMicros': value, 'observedOn': day, 'observedAt': None, 'importedAt': stamp,
            'sourceId': 'anp-lpc', 'validationStatus': 'validated', 'conditions': conditions}


def previous_station(item):
    if not isinstance(item, dict) or item.get('sourceId') != 'anp-registry':
        fail('EXISTING_INVALID', 'Cadastro anterior não corresponde à origem esperada.')
    official_cnpj = cnpj(item.get('cnpj'))
    if item.get('id') != station_id(official_cnpj) or not isinstance(item.get('address'), dict):
        fail('EXISTING_INVALID', 'Identificador anterior não corresponde ao CNPJ.')
    address = item['address']
    state = text(address.get('state'), 'UF', 2).upper()
    if state not in STATES or item.get('status') not in ('active', 'inactive', 'unknown'):
        fail('EXISTING_INVALID', 'Situação cadastral anterior incompatível.')
    lat, lon = item.get('latitude'), item.get('longitude')
    metadata = item.get('coordinateMetadata') or {}
    if not isinstance(metadata, dict) or (lat is None) != (lon is None):
        fail('EXISTING_INVALID', 'Metadados geográficos anteriores inválidos.')
    if lat is not None:
        if isinstance(lat, bool) or isinstance(lon, bool) or not isinstance(lat, (int, float)) or \
                not isinstance(lon, (int, float)) or not (-35.5 <= lat <= 6.5 and -74 <= lon <= -32) or \
                metadata.get('srid') not in ('EPSG:4326', 'EPSG:4674'):
            fail('EXISTING_INVALID', 'Coordenadas anteriores inválidas.')
    accuracy = metadata.get('accuracyMeters')
    if accuracy is not None and (isinstance(accuracy, bool) or not isinstance(accuracy, (int, float)) or not 0 <= accuracy <= 1_000_000):
        fail('EXISTING_INVALID', 'Precisão anterior inválida.')
    origin = text(item.get('coordinateSource'), 'Origem das coordenadas', 160, True)
    confidence = item.get('coordinateConfidence', 'unknown')
    if confidence not in ('unknown', 'declared', 'official') or lat is None and \
            (origin is not None or confidence != 'unknown' or accuracy is not None) or \
            lat is not None and origin is None:
        fail('EXISTING_INVALID', 'Proveniência geográfica anterior incompatível.')
    ibge = address.get('ibgeCode')
    if ibge is not None and (not isinstance(ibge, str) or not re.fullmatch(r'\d{7}', ibge)):
        fail('EXISTING_INVALID', 'Código IBGE anterior inválido.')
    station = {'id': item['id'], 'cnpj': official_cnpj,
               'officialId': text(item.get('officialId'), 'Identificador oficial', 100, True),
               'name': text(item.get('name'), 'Nome do posto', 180),
               'legalName': text(item.get('legalName'), 'Razão social', 180, True),
               'brand': text(item.get('brand'), 'Bandeira', 100, True),
               'address': {'street': text(address.get('street'), 'Endereço', 180, True),
                           'number': text(address.get('number'), 'Número', 30, True),
                           'district': text(address.get('district'), 'Bairro', 100, True),
                           'city': text(address.get('city'), 'Município', 100), 'state': state, 'ibgeCode': ibge},
               'latitude': lat, 'longitude': lon, 'coordinateSource': origin, 'coordinateConfidence': confidence,
               'coordinateMetadata': {'srid': metadata.get('srid'), 'accuracyMeters': accuracy,
                                      'validation': text(metadata.get('validation'), 'Validação', 80, True),
                                      'collectedOn': observed_day(metadata['collectedOn']) if metadata.get('collectedOn') else None,
                                      'source': text(metadata.get('source'), 'Fonte da coordenada', 160, True)},
               'status': item['status'], 'sourceId': 'anp-registry', 'observations': []}
    if not isinstance(item.get('observations'), list):
        fail('EXISTING_INVALID', 'Histórico anterior incompatível.')
    station['observations'] = [previous_observation(value, station) for value in item['observations']]
    if len({value['id'] for value in station['observations']}) != len(station['observations']):
        fail('EXISTING_INVALID', 'Histórico anterior contém observações repetidas.')
    return station


def merge_existing(stations, existing, state, cities, stats):
    if existing is None:
        return
    if not isinstance(existing, dict) or existing.get('version') != 1 or not isinstance(existing.get('stations'), list):
        fail('EXISTING_INVALID', 'A última base não possui o formato canônico esperado.')
    for old in existing['stations']:
        try:
            old = previous_station(old)
            old_cnpj = old['cnpj']
            address = old['address']
            if address['state'] != state or cities and city_key(address['city']) not in cities:
                continue
            if old_cnpj not in stations:
                # A registry snapshot must not silently delete a previous station/history.
                stations[old_cnpj] = copy.deepcopy(old)
                stats['warnings']['previousStationsPreserved'] += 1
            else:
                current = stations[old_cnpj]
                current['observations'] = copy.deepcopy(old['observations'])
                before_day = (old.get('coordinateMetadata') or {}).get('collectedOn')
                next_day = current['coordinateMetadata'].get('collectedOn')
                if old.get('latitude') is not None and (current['latitude'] is None or before_day and (not next_day or next_day < before_day)):
                    for name in ('latitude', 'longitude', 'coordinateSource', 'coordinateConfidence', 'coordinateMetadata'):
                        current[name] = copy.deepcopy(old.get(name))
                    stats['warnings']['previousCoordinatesPreserved'] += 1
        except (KeyError, TypeError, ValueError):
            fail('EXISTING_INVALID', 'A última base contém identificadores ou histórico incompatíveis.')


def build_dataset(registry, prices, state='PR', cities=('CURITIBA',), existing=None, imported_at=None, encoding='utf-8-sig'):
    state = text(state, 'UF', 2).upper()
    if state not in STATES:
        fail('INVALID_SCOPE', 'UF brasileira inválida.')
    city_set = {city_key(value) for value in cities}
    stamp = imported_instant(imported_at or now_iso())
    stats = {'registryRows': 0, 'duplicateRegistryRows': 0, 'priceRows': 0, 'selectedPriceRows': 0,
             'matchedPriceRows': 0, 'duplicatePriceRows': 0, 'unmatchedPriceRows': 0,
             'warnings': {'unsupportedSrid': 0, 'previousStationsPreserved': 0, 'previousCoordinatesPreserved': 0}}
    stations = load_registry(registry, state, city_set, stats, encoding)
    merge_existing(stations, existing, state, city_set, stats)
    seen = {}
    logical = {}

    def check_logical(observation):
        key = (observation['stationId'], observation['sourceId'], observation['fuel'], observation['observedOn'],
               observation['observedAt'], observation['conditions'])
        previous_price = logical.get(key)
        if previous_price is not None and previous_price != observation['priceMicros']:
            fail('CONFLICTING_OBSERVATIONS', 'A mesma fonte, posto, combustível e data têm preços divergentes. Revise a fonte antes de publicar.')
        logical[key] = observation['priceMicros']

    for station in stations.values():
        for item in station['observations']:
            if item.get('stationId') != station['id'] or not isinstance(item.get('id'), str):
                fail('EXISTING_INVALID', 'Observação anterior não pertence ao CNPJ identificado.')
            if item['id'] in seen and seen[item['id']] != item:
                fail('EXISTING_INVALID', 'Observações anteriores divergem para o mesmo identificador.')
            check_logical(item)
            seen[item['id']] = item
    for raw in prices:
        for row in csv_rows(raw, PRICE_HEADERS, encoding):
            stats['priceRows'] += 1
            row_state = row['Estado - Sigla'].strip().upper()
            row_city = row['Municipio'].strip()
            if row_state != state or city_set and city_key(row_city) not in city_set:
                continue
            stats['selectedPriceRows'] += 1
            official_cnpj = cnpj(row['CNPJ da Revenda'])
            fuel, unit = fuel_and_unit(row['Produto'], row['Unidade de Medida'])
            value = price_micros(row['Valor de Venda'])
            day = observed_day(row['Data da Coleta'])
            if day > stamp[:10]:
                fail('FUTURE_OBSERVATION', 'Data efetiva posterior à importação.')
            station = stations.get(official_cnpj)
            if station is None or city_key(station['address']['city']) != city_key(row_city) or station['address']['state'] != row_state:
                stats['unmatchedPriceRows'] += 1
                continue
            item_id = observation_id(station['id'], fuel, day, value)
            observation = {'id': item_id, 'stationId': station['id'], 'fuel': fuel, 'unit': unit, 'priceMicros': value,
                           'observedOn': day, 'observedAt': None, 'importedAt': stamp, 'sourceId': 'anp-lpc',
                           'validationStatus': 'validated', 'conditions': None}
            check_logical(observation)
            stats['matchedPriceRows'] += 1
            if item_id in seen:
                previous = seen[item_id]
                comparable = {k: v for k, v in previous.items() if k != 'importedAt'}
                if comparable != {k: v for k, v in observation.items() if k != 'importedAt'}:
                    fail('DUPLICATE_OBSERVATION', 'Identificador de observação possui valores divergentes.')
                stats['duplicatePriceRows'] += 1
                continue
            station['observations'].append(observation)
            seen[item_id] = observation
    if prices and stats['selectedPriceRows'] and not stats['matchedPriceRows']:
        fail('NO_MATCHED_OBSERVATIONS', 'Nenhum preço selecionado pôde ser associado por CNPJ exato ao cadastro.')
    for station in stations.values():
        station['observations'].sort(key=lambda x: (x['observedOn'], x['sourceId'], x['id']), reverse=True)
    dataset = {'version': 1, 'generatedAt': stamp, 'synthetic': False, 'sources': copy.deepcopy(SOURCES),
               'stations': sorted(stations.values(), key=lambda x: x['cnpj'])}
    stats.update({'stations': len(stations), 'observations': len(seen),
                  'stationsWithCoordinates': sum(s['latitude'] is not None for s in stations.values()),
                  'stationsWithPrices': sum(bool(s['observations']) for s in stations.values())})
    return dataset, stats


def atomic_write(path, content):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix='.' + path.name + '-', suffix='.part', dir=path.parent)
    try:
        with os.fdopen(descriptor, 'wb') as stream:
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def canonical_bytes(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False) + '\n').encode('utf-8')


def import_files(registry_path, price_paths, output, state='PR', cities=('CURITIBA',), existing_path=None,
                 imported_at=None, encoding='utf-8-sig', sql_output=None):
    paths = [Path(registry_path)] + [Path(p) for p in price_paths]
    if len(paths) > MAX_INPUT_FILES:
        fail('INPUT_LIMIT', 'A preparação aceita no máximo 16 arquivos por execução.')
    if any(not path.is_file() for path in paths) or sum(path.stat().st_size for path in paths) > MAX_TOTAL_INPUT_BYTES:
        fail('INPUT_LIMIT', 'Arquivos ausentes ou conjunto maior que 64 MiB; divida o escopo antes de preparar.')
    output = Path(output)
    protected = {p.resolve() for p in paths}
    manifest_path = output.with_name(output.name + '.manifest.json')
    extra_destinations = [manifest_path] + ([Path(sql_output)] if sql_output else [])
    if output.resolve() in protected or any(p.resolve() in protected or p.resolve() == output.resolve() for p in extra_destinations) or \
            len({p.resolve() for p in extra_destinations}) != len(extra_destinations) or \
            existing_path and any(p.resolve() == Path(existing_path).resolve() for p in extra_destinations):
        fail('OUTPUT_PATH', 'O destino não pode substituir a origem ou outro artefato.')
    inputs = []
    total_input_bytes = 0
    for path in paths:
        raw = read_bytes(path)
        total_input_bytes += len(raw)
        if total_input_bytes > MAX_TOTAL_INPUT_BYTES:
            fail('INPUT_LIMIT', 'O conjunto cresceu além do limite total de 64 MiB.')
        inputs.append(raw)
    state = state.upper()
    options = {'formatVersion': FORMAT_VERSION, 'state': state, 'cities': sorted(city_key(c) for c in cities), 'encoding': encoding}
    if existing_path and Path(existing_path).resolve() != output.resolve():
        options['explicitExistingSha256'] = sha256(read_bytes(existing_path))
    input_fingerprints = [{'path': p.name, 'sha256': sha256(raw), 'bytes': len(raw)} for p, raw in zip(paths, inputs)]
    checksum = sha256(canonical_bytes({'registrySha256': input_fingerprints[0]['sha256'],
                                     'priceSha256': sorted(set(item['sha256'] for item in input_fingerprints[1:])),
                                     'options': options}))
    output.parent.mkdir(parents=True, exist_ok=True)
    import fcntl  # The reproducible runner targets Linux; no unsafe lockless removal/write fallback.
    with output.with_name(output.name + '.lock').open('a+b') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            fail('IMPORT_BUSY', 'Outra importação está usando este destino.')
        previous_bytes = read_bytes(output) if output.exists() else None
        if manifest_path.exists() and previous_bytes is not None:
            try:
                previous_manifest = json.loads(manifest_path.read_text())
                if previous_manifest.get('inputChecksum') == checksum and previous_manifest.get('outputSha256') == sha256(previous_bytes):
                    if sql_output:
                        # Reconstruct from the same canonical snapshot, never a new import timestamp.
                        previous_dataset = json.loads(previous_bytes)
                        sql = render_sql(previous_dataset, checksum)
                        sql_bytes = sql.encode('utf-8')
                        sql_path = Path(sql_output)
                        if not sql_path.exists() or sql_path.read_bytes() != sql_bytes:
                            atomic_write(sql_path, sql_bytes)
                    return {**previous_manifest, 'status': 'unchanged'}
            except (json.JSONDecodeError, UnicodeDecodeError):
                pass
        old = json.loads(read_bytes(existing_path)) if existing_path else (json.loads(previous_bytes) if previous_bytes else None)
        dataset, stats = build_dataset(inputs[0], inputs[1:], state, cities, old, imported_at, encoding)
        result_bytes = canonical_bytes(dataset)
        if len(result_bytes) > MAX_INPUT_BYTES:
            fail('OUTPUT_LIMIT', 'A base canônica excede 64 MiB; divida o escopo por UF/municípios antes de preparar.')
        result = {'version': FORMAT_VERSION, 'status': 'prepared', 'inputChecksum': checksum, 'outputSha256': sha256(result_bytes),
                  'inputs': input_fingerprints, 'scope': options, 'generatedAt': dataset['generatedAt'], 'stats': stats,
                  'researchOnly': True, 'redistributionAllowed': False, 'commercialLicenseReviewRequired': True,
                  'databaseChanged': False, 'remoteScheduleActivated': False}
        if (output.read_bytes() if output.exists() else None) != previous_bytes:
            fail('OUTPUT_CONFLICT', 'A última base mudou durante a preparação; nada foi substituído.')
        sql = render_sql(dataset, checksum) if sql_output else None
        if sql_output:
            sql_bytes = sql.encode('utf-8')
            result['sqlOutputSha256'] = sha256(sql_bytes)
            atomic_write(sql_output, sql_bytes)
        # Metadata may be ahead of the JSON after a crash; its checksum prevents
        # an unchanged shortcut in that state. The validated JSON is the commit
        # marker and is replaced last, so preparation failures preserve it.
        atomic_write(manifest_path, canonical_bytes(result))
        atomic_write(output, result_bytes)
        return result


def render_sql(dataset, checksum):
    """Admin-reviewed local artifact only; this function never opens a connection."""
    if not re.fullmatch(r'[0-9a-f]{64}', checksum):
        fail('INVALID_CHECKSUM', 'Checksum da importação incompatível.')
    if not isinstance(dataset, dict) or dataset.get('version') != 1 or not isinstance(dataset.get('stations'), list):
        fail('SQL_DATASET', 'Base canônica incompatível com o adaptador SQL.')
    station_rows, observation_rows = [], []
    for raw_station in dataset['stations']:
        station = previous_station(raw_station)
        station_rows.append({key: value for key, value in station.items() if key != 'observations'})
        for observation in station['observations']:
            observation_rows.append({**observation, 'stationCnpj': station['cnpj']})

    def literal(value):
        # standard_conforming_strings is fixed in the generated transaction.
        return "'" + value.replace("'", "''") + "'"

    def json_literal(value):
        return literal(json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':'))) + '::jsonb'

    def batches(rows):
        pending = []
        for row in rows:
            if len(canonical_bytes(row)) > SQL_BATCH_BYTES:
                fail('SQL_BATCH_LIMIT', 'Um registro excede o limite do lote SQL.')
            if pending and (len(pending) >= SQL_BATCH_ROWS or len(canonical_bytes(pending + [row])) > SQL_BATCH_BYTES):
                yield pending
                pending = []
            pending.append(row)
        if pending:
            yield pending

    lines = ['-- ARTEFATO LOCAL: não executado pelo importador.',
             '-- Revisão e autorização são obrigatórias antes de qualquer aplicação remota.',
             '-- Este arquivo NÃO ativa licença, publicação de fonte, comunidade ou tarefa remota.',
             '-- A transação mantém a base anterior se qualquer validação/lote falhar.',
             '-- inputChecksum: ' + checksum, 'begin;',
             "set local standard_conforming_strings=on;", "set local lock_timeout='5s';",
             "set local statement_timeout='60s';"]
    for source_id, origin, stations, observations in [
            ('anp-registry', REGISTRY_URL, station_rows, []),
            ('anp-lpc', PRICE_URL, [], observation_rows)]:
        payload_checksum = sha256(canonical_bytes({'version': FORMAT_VERSION, 'sourceId': source_id,
                                                   'inputChecksum': checksum, 'stations': stations,
                                                   'observations': observations}))
        run_id = str(uuid.uuid5(uuid.NAMESPACE_URL, 'https://minha-rodagem.local/fuel-import/' + source_id + '/' + payload_checksum))
        lines.append('select fuel_private.begin_import(' + ','.join([
            literal(run_id) + '::uuid', literal(source_id), literal(payload_checksum), literal(origin),
            str(len(stations)), str(len(observations))]) + ');')
        for values in batches(stations):
            lines.append('select fuel_private.stage_import_batch(' + literal(run_id) + '::uuid,' + json_literal(values) + ", '[]'::jsonb);")
        for values in batches(observations):
            lines.append('select fuel_private.stage_import_batch(' + literal(run_id) + "::uuid,'[]'::jsonb," + json_literal(values) + ');')
        lines.append('select fuel_private.finalize_import(' + literal(run_id) + '::uuid);')
    lines.append('commit;')
    return '\n'.join(lines) + '\n'


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    inspect = sub.add_parser('inspect', help='Inspeciona esquema/codificação/tamanho sem publicar.')
    inspect.add_argument('file', type=Path)
    inspect.add_argument('--encoding', default='utf-8-sig')
    run = sub.add_parser('import', help='Prepara JSON local atômico; não conecta a banco nem publica.')
    run.add_argument('--registry', type=Path, required=True)
    run.add_argument('--prices', type=Path, action='append', nargs='+', default=[])
    run.add_argument('--city', action='append', default=None)
    run.add_argument('--state', default='PR')
    run.add_argument('--encoding', default='utf-8-sig')
    run.add_argument('--existing', type=Path)
    run.add_argument('--imported-at')
    run.add_argument('--output', type=Path, required=True)
    run.add_argument('--sql-output', type=Path)
    args = parser.parse_args(argv)
    try:
        if args.command == 'inspect':
            raw = read_bytes(args.file)
            if raw.lstrip().startswith((b'{', b'[')):
                value = json.loads(raw)
                print(json.dumps({'sha256': sha256(raw), 'bytes': len(raw), 'format': 'json', 'topLevel': list(value) if isinstance(value, dict) else 'array'}))
            else:
                rows = iter(csv_rows(raw, (), args.encoding))
                first = next(rows, None)
                count = (1 if first is not None else 0) + sum(1 for _ in rows)
                print(json.dumps({'sha256': sha256(raw), 'bytes': len(raw), 'format': 'csv', 'delimiter': ';', 'encoding': args.encoding,
                                  'fields': list(first) if first else [], 'rows': count}))
            return 0
        result = import_files(args.registry, [p for group in args.prices for p in group], args.output, args.state,
                              args.city or ('CURITIBA',), args.existing, args.imported_at, args.encoding, args.sql_output)
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except (FuelImportError, OSError, json.JSONDecodeError, UnicodeError, RecursionError) as error:
        print(json.dumps({'status': 'failed', 'code': getattr(error, 'code', 'INPUT_OR_STORAGE'),
                          'message': str(error) if isinstance(error, FuelImportError) else 'Arquivo inválido ou armazenamento indisponível.',
                          'databaseChanged': False, 'lastValidDatasetNotIntentionallyRemoved': True}), file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
