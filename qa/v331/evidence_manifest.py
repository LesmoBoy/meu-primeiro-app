"""Canonical LOCAL evidence only. No CI, external or commercial approval inferred."""
import hashlib,json,pathlib,subprocess
ROOT=pathlib.Path(__file__).resolve().parents[2]
def digest(data):return hashlib.sha256(data).hexdigest()
def validate_report(report,commit):
    path=ROOT/report
    data=path.read_bytes();value=json.loads(data)
    if value.get('failed') or value.get('errors') or value.get('failures'):raise ValueError('failed report: '+report)
    sources=value.get('sourceSha256')
    if not isinstance(sources,dict) or not sources:raise ValueError('explicit source hashes required')
    for name,expected in sources.items():
        local=(ROOT/name).read_bytes()
        committed=subprocess.check_output(['git','show',commit+':'+name],cwd=ROOT)
        if digest(local)!=expected or digest(committed)!=expected:raise ValueError('incompatible source: '+name)
    return {'path':report,'sha256':digest(data),'classification':value['classification'],'sources':sources,'ciId':None,'artifact':None,'approvalScope':'local tests only; not complete candidate approval'}
def build():
    commit=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
    entries=[validate_report(p,commit) for p in ['qa/v331/fin03-report.json','qa/v331/privacy-report.json']]
    manifest={'schemaVersion':1,'codeCommit':commit,'classification':'local-intermediate-not-release','ciId':None,'commercialApproval':False,'candidateApproval':False,'evidence':entries,'historicalEvidence':'qa/v331/baseline/','pending':'Complete-runtime, CI, PostgreSQL, external and physical verification are not represented by these local reports.'}
    (ROOT/'qa/v331/local-evidence-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
if __name__=='__main__':build()
