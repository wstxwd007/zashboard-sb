#!/usr/bin/env python3
"""Inventory actual pnpm-installed manifests, including build tools. Not a bundle SBOM."""
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import quote


# These exact installed versions omit standalone license files from their npm archives.
# Upstream texts are reviewed separately; never represent them as installed-package files.
# Git blob IDs pin the actual copyright/license bytes, not a generic SPDX template.
REVIEWED_UPSTREAM = {
    ('@bufbuild/protobuf', '2.13.0'): ('(Apache-2.0 AND BSD-3-Clause)', (
        ('Protobuf-ES-2.13.0-APACHE.txt', '0852eae3adf81df4a705737ec733a408a3e9ddc0',
         'https://github.com/bufbuild/protobuf-es/blob/v2.13.0/LICENSE'),
        ('Google-Protobuf-34.1-BSD.txt', '19b305b00060a774a9180fb916c14b49edb2008f',
         'https://github.com/protocolbuffers/protobuf/blob/v34.1/LICENSE'),
    )),
    ('@connectrpc/connect', '2.1.2'): ('Apache-2.0', (
        ('Connect-ES-2.1.2-APACHE.txt', '8f07cb705b0580cc24d2ea8439a6a44705d058c0',
         'https://github.com/connectrpc/connect-es/blob/v2.1.2/LICENSE'),
    )),
    ('@connectrpc/connect-web', '2.1.2'): ('Apache-2.0', (
        ('Connect-ES-2.1.2-APACHE.txt', '8f07cb705b0580cc24d2ea8439a6a44705d058c0',
         'https://github.com/connectrpc/connect-es/blob/v2.1.2/LICENSE'),
    )),
}


def add_reviewed_upstream(root, packages, notices):
    for identity, (expected_license, sources) in REVIEWED_UPSTREAM.items():
        if identity not in packages:
            continue
        row = packages[identity]
        if row['license'] != expected_license:
            raise ValueError('Reviewed upstream license declaration changed: ' + identity[0])
        for filename, expected_blob, source in sources:
            data = (root/'public'/'licenses'/filename).read_bytes()
            blob = hashlib.sha1(f'blob {len(data)}\0'.encode() + data).hexdigest()
            if blob != expected_blob or len(data) < 100:
                raise ValueError('Reviewed upstream license blob mismatch: ' + filename)
            digest = hashlib.sha256(data).hexdigest()
            label = 'reviewed-upstream/' + filename
            row['files'][f'{label}:{digest}'] = {
                'name': label, 'sha256': digest, 'source': source,
                'git_blob': expected_blob, 'origin': 'reviewed_upstream_not_installed_archive',
            }
            notices[(*identity, label, digest)] = data.decode('utf-8')


def inventory(root: Path):
    store = root / 'node_modules' / '.pnpm'
    if not store.is_dir():
        raise ValueError('Expected pnpm virtual store; cannot inventory installed packages')
    packages = {}
    notices = {}
    for directory in sorted(store.glob('*/node_modules')):
        for package in sorted(directory.iterdir()):
            candidates = sorted(package.iterdir()) if package.name.startswith('@') and package.is_dir() and not package.is_symlink() else [package]
            for candidate in candidates:
                if candidate.is_symlink() or not (candidate / 'package.json').is_file():
                    continue
                info = json.loads((candidate / 'package.json').read_text(encoding='utf-8'))
                name, version = info.get('name'), info.get('version')
                if not isinstance(name, str) or not isinstance(version, str):
                    raise ValueError('Invalid installed manifest')
                identity = (name, version)
                license_value = info.get('license') or info.get('licenses') or 'UNKNOWN'
                if not isinstance(license_value, str):
                    license_value = json.dumps(license_value, ensure_ascii=False, sort_keys=True)
                row = packages.setdefault(identity, {'name': name, 'version': version, 'license': license_value, 'files': {}})
                for f in sorted(candidate.iterdir()):
                    if not f.is_file() or f.is_symlink() or not re.match(r'^(licen[sc]e|copying|notice|copyright)([._-].*)?$', f.name, re.I):
                        continue
                    if f.stat().st_size > 2_000_000:
                        raise ValueError('Oversized license file requires review')
                    content = f.read_bytes()
                    digest = hashlib.sha256(content).hexdigest()
                    row['files'][f'{f.name}:{digest}'] = {'name': f.name, 'sha256': digest}
                    notices[(name, version, f.name, digest)] = content.decode('utf-8', errors='replace')
    project = json.loads((root/'package.json').read_text(encoding='utf-8'))
    direct = set(project.get('dependencies', {})) | set(project.get('devDependencies', {}))
    if not packages or direct - {name for name, _ in packages}:
        raise ValueError('Incomplete inventory of direct dependencies')
    add_reviewed_upstream(root, packages, notices)
    rows = []
    components = []
    for (name, version), row in sorted(packages.items()):
        row['files'] = list(row['files'].values())
        rows.append(row)
        purl = f'pkg:npm/{quote(name, safe="/")}@{quote(version, safe="")}'
        components.append({'type': 'library', 'bom-ref': purl, 'name': name, 'version': version, 'purl': purl,
                           'licenses': [{'license': {'name': row['license']}}]})
    bom = {'bomFormat': 'CycloneDX', 'specVersion': '1.6', 'version': 1,
           'metadata': {'component': {'type': 'application', 'name': project['name'], 'version': project['version']},
                        'properties': [{'name': 'zashboard-sb:scope', 'value': 'installed npm packages including dev; not exact bundle membership or dependency graph'}]}, 'components': components}
    return rows, bom, notices


def bundle_license_review(rows, report):
    """Positive bundle evidence only; non-matches do not prove absence."""
    identities = {(row['name'], row['version']) for row in rows}
    matched = {(row['name'], row['version']) for row in report['packages']}
    if not matched or not isinstance(report['unresolved'], int) or report['unresolved'] < 0:
        raise ValueError('Invalid main chunk package inventory')
    missing = []
    for row in rows:
        if not row['files'] or row['license'] == 'UNKNOWN':
            missing.append({'name': row['name'], 'version': row['version'], 'license': row['license'],
                            'main_chunk_module_seen': (row['name'], row['version']) in matched})
    return {'scope': report['scope'], 'unresolved_module_ids': report['unresolved'],
            'main_chunk_packages': report['packages'], 'missing_license_text_or_declaration': missing,
            'unmatched_chunk_packages': [{'name': n, 'version': v} for n, v in sorted(matched-identities)],
            'status': 'MANUAL_REVIEW_REQUIRED',
            'limitations': 'Non-matches are not proof of absence; CSS, copied assets, worker builds and inlined code need separate review.'}



def workbox_marker_review(root):
    """Compare positive version marker evidence; not a byte identity or SBOM proof."""
    pattern = re.compile(r'workbox:[a-z-]+:[0-9]+\.[0-9]+\.[0-9]+')
    emitted = sorted({m for f in (root/'dist').glob('workbox-*.js') for m in pattern.findall(f.read_text(encoding='utf-8'))})
    installed = []
    for directory in sorted((root/'node_modules/.pnpm').glob('workbox-*/node_modules/workbox-*')):
        if directory.is_symlink() or not (directory/'package.json').is_file():
            continue
        info = json.loads((directory/'package.json').read_text(encoding='utf-8'))
        markers = sorted({m for f in (directory/'_version.js', directory/'_version.mjs', directory/'src/_version.ts') if f.is_file() for m in pattern.findall(f.read_text(encoding='utf-8'))})
        installed.append({'name':info['name'], 'version':info['version'], 'markers':markers})
    known = {m for row in installed for m in row['markers']}
    return {'emitted_markers':emitted, 'installed_markers':installed, 'unmatched_emitted_markers':sorted(set(emitted)-known), 'status':'MANUAL_REVIEW_REQUIRED', 'limitations':'Marker match is not byte identity or complete dependency coverage.'}


def main():
    root = Path(__file__).resolve().parent.parent
    rows, bom, notices = inventory(root)
    out = root/'artifacts'
    out.mkdir(exist_ok=True)
    (out/'installed-dependencies.cdx.json').write_text(json.dumps(bom, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    (out/'dependency-licenses.json').write_text(json.dumps(rows, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    bundle_path = root/'dist'/'zashboard-sb-bundle-packages.json'
    report = json.loads(bundle_path.read_text(encoding='utf-8'))
    review = bundle_license_review(rows, report)
    (out/'bundle-license-review.json').write_text(json.dumps(review, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    bundle_path.unlink()  # build evidence stays in CI artifacts, not the served UI
    (out/'workbox-marker-review.json').write_text(json.dumps(workbox_marker_review(root), indent=2)+'\n', encoding='utf-8')
    text = ['Installed npm dependency notices (includes build tools; review required).\n']
    for (name, version, filename, digest), content in sorted(notices.items()):
        text.append(f'\n===== {name}@{version} / {filename} / SHA256 {digest} =====\n{content}\n')
    (root/'dist'/'THIRD_PARTY_LICENSES.txt').write_text(''.join(text), encoding='utf-8')
    print(f'Inventory: {len(rows)} package versions, {len(notices)} license/notice files; manual license review required')


if __name__ == '__main__':
    main()
