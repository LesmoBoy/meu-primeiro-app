"""Rebuild the focal manifest from official ZIPs and sanitized GitHub run metadata."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import zipfile

from sec01_receipt import REQUIRED, verify_inventory

ARTIFACT_JOB = {'minha-rodagem-postgres':'postgres','minha-rodagem-chromium':'chromium',
                'minha-rodagem-auth-http':'authenticated-http'}
ROOT = Path(__file__).resolve().parents[2]


def sha(data):
    return hashlib.sha256(data).hexdigest()


def git(*args):
    return subprocess.check_output(['git',*args],cwd=ROOT)


def build(directory):
    meta = json.loads((directory/'execution.json').read_bytes())
    head = meta['head']
    if meta['conclusion'] != 'success' or len(meta['jobs']) != 3 or len({j['id'] for j in meta['jobs']}) != 3:
        raise ValueError('Incomplete successful workflow')
    if any(j['head'] != head or j['run'] != meta['run'] or j['conclusion'] != 'success' for j in meta['jobs']):
        raise ValueError('Different job execution')
    if sorted(a['name'] for a in meta['artifacts']) != sorted(ARTIFACT_JOB):
        raise ValueError('Missing or duplicate official artifact')
    if len({a['id'] for a in meta['artifacts']}) != 3:
        raise ValueError('Duplicate artifact ID')
    sources = {}
    for name in git('ls-tree','-r','--name-only',head).decode().splitlines():
        p = Path(name)
        if (p.suffix in {'.js','.cjs','.mjs','.css','.html','.sql','.py','.sh','.yml','.webmanifest'}
                or name in ('package.json','package-lock.json')):
            sources[name] = sha(git('show',head+':'+name))
    reports = []
    for artifact in meta['artifacts']:
        name = artifact['name']
        job = ARTIFACT_JOB[name]
        path = directory/(name+'.zip')
        if artifact['digest'] != 'sha256:'+sha(path.read_bytes()):
            raise ValueError('Official digest differs: '+name)
        with zipfile.ZipFile(path) as archive:
            names = archive.namelist()
            if len(names) != len(set(names)):
                raise ValueError('Duplicate ZIP member')
            receipt = json.loads(archive.read('v331/receipt-'+job+'.json'))
            if (receipt['run'],receipt['head'],receipt['job'],receipt['attempt']) != (meta['run'],head,job,meta['attempt']):
                raise ValueError('Receipt from another execution')
            verify_inventory(job,receipt['reports'])
            for row in receipt['reports']:
                data = archive.read(row['path'])
                if sha(data) != row['sha256']:
                    raise ValueError('Report hash mismatch')
                if row['path'].endswith('.json'):
                    report = json.loads(data)
                    mapping = report.get('sourceSha256',{})
                    if isinstance(mapping,dict):
                        for source,digest in mapping.items():
                            if sha(git('show',head+':'+source)) != digest:
                                raise ValueError('Report source differs: '+source)
                reports.append(dict(**row,artifact=name,artifactId=artifact['id'],classification='final-do-job'))
    return dict(execution=meta,sources=sources,reports=reports,
                scope='SEC-01 focal; outros membros dos ZIPs são auxiliares. Homologação hospedada pendente.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    parser.add_argument('output',type=Path)
    args = parser.parse_args()
    args.output.write_text(json.dumps(build(args.directory),indent=2,ensure_ascii=False)+'\n')
