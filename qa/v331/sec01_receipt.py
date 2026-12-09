"""Bind freshly generated, job-specific evidence to a single Actions checkout."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

REQUIRED = {
    'postgres': ['postgres-personal-ci.log','postgres-enterprise-ci.log','migrations-chain-report.json',
                 'v330/fuel-postgres-report.json','v330/import-sql-report.json',
                 'v330/fuel-security-races-report.json','v331/sec01-preflight-report.json'],
    'authenticated-http': ['v323/auth-http-report.json','v330/fuel-http-report.json',
                           'v331/sec01-private-http-report.json'],
    'chromium': ['report.json','gps-report.json','profiles-report.json','fleet-report.json',
                 'google-identity-report.json','business-report.json','v323/browser-report.json',
                 'v323/local-suite-report.json','v323/rollback-dry-run-report.json','v330/browser-report.json',
                 'v330/local-summary.json','v331/fin03-report.json','v331/privacy-report.json',
                 *['v330/'+n+'-report.json' for n in ('core','economy','geo','location','ui',
                                                      'client-cache','handoff-community','importer')]]
}


def verify_inventory(job, rows):
    paths = [r['path'] for r in rows]
    if sorted(paths) != sorted(REQUIRED[job]) or len(paths) != len(set(paths)):
        raise ValueError('Incomplete or repeated evidence for '+job)


def main():
    job = os.environ['GITHUB_JOB']
    root = Path(__file__).resolve().parents[2]
    head = subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()
    if head != os.environ['GITHUB_SHA']:
        raise ValueError('Unexpected checkout')
    rows = []
    for path in REQUIRED[job]:
        content = (root/'qa'/path).read_bytes()
        if not content.strip():
            raise ValueError('Empty required report '+path)
        rows.append({'path':path,'sha256':hashlib.sha256(content).hexdigest()})
    verify_inventory(job,rows)
    receipt = {'head':head,'job':job,'run':int(os.environ['GITHUB_RUN_ID']),
               'attempt':int(os.environ['GITHUB_RUN_ATTEMPT']),'reports':rows}
    (root/'qa/v331'/('receipt-'+job+'.json')).write_text(json.dumps(receipt,indent=2)+'\n')


if __name__ == '__main__':
    main()
