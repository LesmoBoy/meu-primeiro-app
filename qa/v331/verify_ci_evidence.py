"""Check pinned sources/reports locally; never infer commercial approval."""
import hashlib,json,pathlib,subprocess
ROOT=pathlib.Path(__file__).resolve().parents[2]
def verify(value):
    commit=value['codeCommit'];run=value['ciRun']
    def read(name):
        p=(ROOT/name).resolve()
        if not p.is_relative_to(ROOT):raise ValueError('path outside checkout')
        return p.read_bytes()
    def check(actual,expected):
        if hashlib.sha256(actual).hexdigest()!=expected:raise ValueError('incompatible evidence')
    for name,h in value['sourceSha256'].items():
        check(read(name),h);check(subprocess.check_output(['git','show',commit+':'+name],cwd=ROOT),h)
    for e in value['reports']:
        if e['codeCommit']!=commit or e['ciRun']!=run:raise ValueError('mixed execution')
        raw=read(e['path']);check(raw,e['sha256']);d=json.loads(raw)
        if d.get('errors') or d.get('failed') or d.get('failures'):raise ValueError('failed report')
        if isinstance(d.get('sourceSha256'),dict):
            for name,h in d['sourceSha256'].items():check(subprocess.check_output(['git','show',commit+':'+name],cwd=ROOT),h)
    return len(value['reports'])
if __name__=='__main__':
    import copy
    data=json.loads((ROOT/'qa/v331/ci-evidence-manifest.json').read_text())
    count=verify(data)
    for mode in ['source','report','run']:
        bad=copy.deepcopy(data)
        if mode=='source':bad['sourceSha256']['fuel-cache.js']='0'*64
        if mode=='report':bad['reports'][0]['sha256']='0'*64
        if mode=='run':bad['reports'][0]['ciRun']+=1
        try:verify(bad)
        except ValueError:pass
        else:raise AssertionError('incompatible evidence accepted: '+mode)
    print('PASS',count,'CI reports; altered source/report and mixed execution rejected. No release approval inferred.')
