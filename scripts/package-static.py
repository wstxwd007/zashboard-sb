#!/usr/bin/env python3
"""Package the Vite output, never source or configuration files."""
import gzip, hashlib, json, zipfile
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / 'dist'
OUT = ROOT / 'artifacts'
VERSION = json.loads((ROOT / 'package.json').read_text())['version']

class EntryRefs(HTMLParser):
    def __init__(self):
        super().__init__(); self.refs = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'script' and a.get('src'): self.refs.append(a['src'])
        if tag == 'link' and a.get('href') and a.get('rel') in ('stylesheet','modulepreload','manifest','icon'): self.refs.append(a['href'])

def package():
    entry = DIST / 'index.html'
    if not entry.is_file(): raise SystemExit('dist/index.html missing: run Vite build first')
    parser = EntryRefs(); parser.feed(entry.read_text(encoding='utf-8'))
    if not any(x.endswith('.js') for x in parser.refs): raise SystemExit('No JS entry in built index')
    for ref in parser.refs:
        parsed = urlsplit(ref)
        if parsed.scheme or parsed.netloc or parsed.path.startswith('/'):
            raise SystemExit(f'Non-relative entry reference: {ref}')
        target = (DIST / unquote(parsed.path)).resolve()
        if not target.is_relative_to(DIST.resolve()) or not target.is_file():
            raise SystemExit(f'Invalid or missing entry asset: {ref}')
    paths = sorted(p for p in DIST.rglob('*') if p.is_file())
    for p in paths:
        if p.is_symlink() or not p.resolve().is_relative_to(DIST.resolve()) or p.suffix.lower() in ('.key','.pem','.db','.map') or p.name in ('config.json','zashboard-settings.json','.env'):
            raise SystemExit(f'Unexpected sensitive or nondeployable file: {p}')
    OUT.mkdir(exist_ok=True)
    archive = OUT / f'Zashboard-SB-v{VERSION}-dist.zip'
    with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for p in paths: z.write(p, p.relative_to(DIST).as_posix())
        z.write(ROOT/'LICENSE','LICENSE.txt')
    with zipfile.ZipFile(archive) as z:
        if z.testzip() or 'index.html' not in z.namelist(): raise SystemExit('Invalid ZIP')
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    (OUT/(archive.name+'.sha256')).write_text(f'{digest}  {archive.name}\n')
    text = [p for p in paths if p.suffix in ('.js','.css','.html')]
    metrics = {'version':VERSION, 'files':len(paths), 'static_bytes':sum(p.stat().st_size for p in paths), 'zip_bytes':archive.stat().st_size, 'js_css_html_bytes':sum(p.stat().st_size for p in text), 'js_css_html_gzip_bytes':sum(len(gzip.compress(p.read_bytes(),mtime=0)) for p in text), 'sha256':digest}
    (OUT/'build-metrics.json').write_text(json.dumps(metrics,indent=2)+'\n')
    print(json.dumps(metrics,indent=2))

if __name__ == '__main__': package()
