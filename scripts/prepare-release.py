#!/usr/bin/env python3
"""Prepare a local release staging directory from a verified CI artifact; never publish."""
import argparse, hashlib, json, re, shutil, stat, zipfile
from pathlib import Path, PurePosixPath

def prepare(src, out, commit, expected_version=None):
    if not re.fullmatch('[0-9a-f]{40}', commit): raise ValueError('Full Git commit required')
    if src.name != f'zashboard-sb-candidate-{commit}': raise ValueError('Artifact directory does not match commit')
    if out.exists(): raise ValueError('Output already exists')
    metrics=json.loads((src/'build-metrics.json').read_text(encoding='utf-8-sig'))
    version=metrics['version']
    if expected_version is not None and version != expected_version: raise ValueError('Version does not match release request')
    if not re.fullmatch(r'\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?',version): raise ValueError('Invalid version')
    archive=src/f'Zashboard-SB-v{version}-dist.zip'
    sha=hashlib.sha256(archive.read_bytes()).hexdigest()
    if sha!=metrics['sha256'] or sha!=(src/(archive.name+'.sha256')).read_text().split()[0] or archive.stat().st_size!=metrics['zip_bytes']:raise ValueError('Archive integrity mismatch')
    audit=json.loads((src/'dependency-audit.json').read_text(encoding='utf-8-sig'));counts=audit['metadata']['vulnerabilities'];advisories=audit['advisories'];code=int((src/'dependency-audit.exit-code.txt').read_text())
    if code not in (0,1) or bool(code)!=bool(advisories):raise ValueError('Audit execution incomplete')
    for level in ('info','low','moderate','high','critical'):
        if counts[level]!=sum(a['severity']==level for a in advisories.values()):raise ValueError('Audit counts inconsistent')
    if counts['high'] or counts['critical']:raise ValueError('Security gate failed')
    review=json.loads((src/'bundle-license-review.json').read_text(encoding='utf-8'))
    if not review['main_chunk_packages'] or review['unresolved_module_ids'] or review['unmatched_chunk_packages'] or any(row['main_chunk_module_seen'] for row in review['missing_license_text_or_declaration']):
        raise ValueError('Main bundle license evidence incomplete')
    with zipfile.ZipFile(archive) as z:
        names=set(); normalized=set(); total=0
        for item in z.infolist():
            p=PurePosixPath(item.filename)
            total += item.file_size
            if total > 64*1024*1024 or len(names) >= 4096: raise ValueError('Unexpected distribution size')
            norm=p.as_posix().casefold()
            if norm in normalized or not p.parts or p.is_absolute() or any(part in ('.','..','') for part in item.filename.rstrip('/').split('/')) or '..' in p.parts or '\\' in item.filename or ':' in item.filename or stat.S_ISLNK(item.external_attr>>16) or item.filename in names:raise ValueError('Unsafe ZIP entry')
            if p.name.lower() in ('config.json','zashboard-settings.json','cache.db','.env') or p.suffix.lower() in ('.pem','.key','.db','.map'):raise ValueError('Unexpected sensitive ZIP entry')
            names.add(item.filename); normalized.add(norm)
        if not {'index.html','LICENSE.txt','THIRD_PARTY_NOTICES.md','THIRD_PARTY_LICENSES.txt','zashboard-sb-version.json'}.issubset(names) or z.testzip():raise ValueError('Incomplete or corrupt distribution')
        if '-' not in version:
            for name in ('Noto-OFL-1.1.txt','Mozilla-Twemoji-LICENSE.md','Twemoji-GRAPHICS-LICENSE.txt','Apache-2.0.txt'):
                path='licenses/'+name
                if path not in names or len(z.read(path)) < 100: raise ValueError('Missing font license notice: '+path)
        marker=json.loads(z.read('zashboard-sb-version.json'))
        if marker != {'project':'Zashboard-SB','version':version}: raise ValueError('Version marker mismatch')
        if not any(x.startswith('assets/') and x.endswith('.js') for x in names):raise ValueError('Missing JavaScript')
    bom=json.loads((src/'installed-dependencies.cdx.json').read_text(encoding='utf-8'))
    licenses=json.loads((src/'dependency-licenses.json').read_text(encoding='utf-8'))
    if not bom.get('components') or not licenses or bom['metadata']['component']['version'] != version: raise ValueError('Dependency inventory missing or mismatched')
    out.mkdir(parents=True)
    for name in ('installed-dependencies.cdx.json','dependency-licenses.json','build-metrics.json','dependency-audit.json','bundle-license-review.json'): shutil.copyfile(src/name,out/name)
    shutil.copyfile(archive,out/'dist.zip');(out/'dist.zip.sha256').write_text(f'{sha}  dist.zip\n',encoding='ascii')
    manifest={'project':'Zashboard-SB','version':version,'commit':commit,'asset':'dist.zip','sha256':sha,'bytes':archive.stat().st_size,'audit':counts,'status':'ARTIFACT_CHECKED_NOT_SIGNATURE'}
    (out/'release-manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(manifest,indent=2))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--artifact',required=True,type=Path);p.add_argument('--out',required=True,type=Path);p.add_argument('--commit',required=True);p.add_argument('--version',required=True);a=p.parse_args();prepare(a.artifact,a.out,a.commit,a.version)
