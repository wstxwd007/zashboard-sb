#!/usr/bin/env python3
"""Collect upstream license/provenance evidence using the owner's authenticated gh CLI.
No publishing or repo settings changes. Binary fonts are not exported.
"""
import argparse
import base64
import hashlib
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = (
    ('Noto-OFL-1.1.txt', 'googlefonts/noto-emoji', 'v2.047', 'fonts/LICENSE'),
    ('Mozilla-Twemoji-LICENSE.md', 'mozilla/twemoji-colr', 'v0.7.0', 'LICENSE.md'),
    ('Twemoji-GRAPHICS-LICENSE.txt', 'twitter/twemoji', 'v14.0.2', 'LICENSE-GRAPHICS'),
)


def api(endpoint):
    return json.loads(subprocess.check_output(['gh', 'api', '--method', 'GET', endpoint], encoding='utf-8'))


def blob_hash(data):
    return hashlib.sha1(f'blob {len(data)}\0'.encode() + data).hexdigest()


def contents(repo, ref, path):
    return api(f'repos/{repo}/contents/{path}?ref={ref}')


def decoded(entry):
    if entry.get('type') != 'file' or entry.get('encoding') != 'base64':
        raise ValueError('Expected base64 encoded upstream file')
    data = base64.b64decode(''.join(entry['content'].split()), validate=True)
    if len(data) != entry['size'] or blob_hash(data) != entry['sha']:
        raise ValueError('Upstream content integrity mismatch')
    return data


def collect(out, install=False):
    out.mkdir(parents=True, exist_ok=False)
    report = {'status': 'MANUAL_REVIEW_REQUIRED', 'licenses': [], 'fonts': [], 'errors': []}
    for name, repo, ref, path in SOURCES:
        try:
            entry = contents(repo, ref, path)
            data = decoded(entry)
            if len(data) < 100 or b'\0' in data:
                raise ValueError('Invalid license text')
            (out/name).write_bytes(data)
            report['licenses'].append({'file': name, 'source': f'https://github.com/{repo}/blob/{ref}/{path}', 'git_blob': entry['sha'], 'sha256': hashlib.sha256(data).hexdigest()})
        except Exception as e:
            report['errors'].append({'source': name, 'error_type': type(e).__name__})
    for filename, repo, ref, path in (
        ('NotoColorEmoji-flagsonly.ttf', 'googlefonts/noto-emoji', 'v2.047', 'fonts/NotoColorEmoji-flagsonly.ttf'),
        ('TwemojiMozilla-flags.woff2', 'Zephyruso/zashboard', 'v3.30.0', 'src/assets/fonts/TwemojiMozilla-flags.woff2'),
    ):
        data = (ROOT/'src/assets/fonts'/filename).read_bytes()
        row = {'file': filename, 'sha256': hashlib.sha256(data).hexdigest(), 'git_blob': blob_hash(data), 'source': f'https://github.com/{repo}/blob/{ref}/{path}'}
        try:
            entry = contents(repo, ref, path)
            row['source_git_blob'] = entry['sha']
            row['exact_match'] = entry['sha'] == row['git_blob'] and entry['size'] == len(data)
        except Exception as e:
            row['error_type'] = type(e).__name__
        report['fonts'].append(row)
    try:
        rows = api('repos/Zephyruso/zashboard/commits?sha=v3.30.0&path=src/assets/fonts/TwemojiMozilla-flags.woff2&per_page=100')
        report['twemoji_upstream_history'] = [{'sha': r['sha'], 'url': r['html_url'], 'message': r['commit']['message']} for r in rows]
        report['twemoji_history_may_be_truncated'] = len(rows) == 100
    except Exception as e:
        report['errors'].append({'source': 'Twemoji upstream history', 'error_type': type(e).__name__})
    report['limitations'] = ['Twemoji exact match to Zashboard does not establish the subset producer or original font lineage. Review history and upstream v0.7.0 font/graphics notices.', 'Review non-font assets, historical resources, dependency notices and GitHub metadata separately. This is not legal clearance.']
    (out/'license-evidence.json').write_text(json.dumps(report, indent=2, ensure_ascii=False)+'\n', encoding='utf-8')
    if install:
        if len(report['licenses']) != len(SOURCES) or not all(r.get('exact_match') for r in report['fonts']):
            raise SystemExit('Notice installation blocked: incomplete license downloads or unmatched font files; review evidence')
        dest = ROOT/'public/licenses'
        dest.mkdir(exist_ok=True)
        for name, *_ in SOURCES:
            (dest/name).write_bytes((out/name).read_bytes())
    print(f'Evidence: {out}; manual review required; no release performed')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--out', required=True, type=Path)
    p.add_argument('--install-notices', action='store_true', help='Copy fetched license texts into public/licenses after source hash checks; does not approve distribution')
    args = p.parse_args()
    collect(args.out, args.install_notices)
