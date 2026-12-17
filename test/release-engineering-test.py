import importlib.util, json, tempfile, unittest, zipfile, hashlib
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent

def module(name, path):
    spec=importlib.util.spec_from_file_location(name,ROOT/path)
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);return mod

release=module('release','scripts/prepare-release.py')
inv=module('inventory','scripts/release-inventory.py')

class ReleaseTest(unittest.TestCase):
    def fixture(self, root, extra=None, high=0, wrong=False, bad_marker=False):
        commit='a'*40; version='1.0.0-rc.1'; src=root/f'zashboard-sb-candidate-{commit}';src.mkdir()
        a=src/f'Zashboard-SB-v{version}-dist.zip'
        with zipfile.ZipFile(a,'w') as z:
            for n in ['index.html','LICENSE.txt','THIRD_PARTY_NOTICES.md','THIRD_PARTY_LICENSES.txt','assets/app.js'] + ([extra] if extra else []): z.writestr(n,'test')
            z.writestr('zashboard-sb-version.json',json.dumps({'project':'Zashboard-SB','version':'0.0.1' if bad_marker else version}))
        digest=hashlib.sha256(a.read_bytes()).hexdigest()
        (src/(a.name+'.sha256')).write_text(digest+'  '+a.name+'\n')
        (src/'build-metrics.json').write_text(json.dumps({'version':version,'sha256':'0'*64 if wrong else digest,'zip_bytes':a.stat().st_size}))
        (src/'dependency-audit.json').write_text(json.dumps({'metadata':{'vulnerabilities':{'info':0,'low':0,'moderate':0,'high':high,'critical':0}},'advisories':{'1':{'severity':'high'}} if high else {}}))
        (src/'dependency-audit.exit-code.txt').write_text(str(int(bool(high))))
        (src/'installed-dependencies.cdx.json').write_text(json.dumps({'components':[{'name':'fixture'}],'metadata':{'component':{'version':version}}}))
        (src/'dependency-licenses.json').write_text('[{"name":"fixture"}]')
        return src,commit,version
    def run_case(self, expected=None, **kwargs):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);src,commit,version=self.fixture(root,**kwargs)
            if kwargs or expected:
                with self.assertRaises(ValueError): release.prepare(src,root/'out',commit,expected or version)
                self.assertFalse((root/'out').exists())
            else:
                release.prepare(src,root/'out',commit,version)
                self.assertEqual((root/'out'/'dist.zip').read_bytes(),next(src.glob('*.zip')).read_bytes())
    def test_good(self): self.run_case()
    def test_traversal(self): self.run_case(extra='../config.json')
    def test_high(self): self.run_case(high=1)
    def test_hash(self): self.run_case(wrong=True)
    def test_marker(self): self.run_case(bad_marker=True)
    def test_version(self): self.run_case(expected='1.0.0')
    def test_inventory_actual_manifest_and_license(self):
        with tempfile.TemporaryDirectory() as d:
            r=Path(d); (r/'package.json').write_text('{"name":"fixture","version":"1.0.0","dependencies":{"@scope/x":"1"}}')
            p=r/'node_modules/.pnpm/scope+x@1/node_modules/@scope/x';p.mkdir(parents=True)
            (p/'package.json').write_text('{"name":"@scope/x","version":"1.0.0","license":"MIT"}')
            (p/'LICENSE').write_text('fixture notice')
            rows,bom,notices=inv.inventory(r)
            self.assertEqual(rows[0]['name'],'@scope/x');self.assertEqual(len(notices),1)
            self.assertEqual(bom['components'][0]['version'],'1.0.0')
            self.assertEqual(bom['components'][0]['purl'],'pkg:npm/%40scope/x@1.0.0')
    def test_bundle_review_is_positive_evidence_only(self):
        rows = [{'name':'a','version':'1','license':'MIT','files':[]}, {'name':'b','version':'2','license':'MIT','files':[]}, {'name':'c','version':'3','license':'ISC','files':[{'name':'LICENSE'}]}]
        result = inv.bundle_license_review(rows, {'scope':'fixture','unresolved':1,'packages':[{'name':'a','version':'1'},{'name':'other','version':'1'}]})
        self.assertEqual([r['main_chunk_module_seen'] for r in result['missing_license_text_or_declaration']], [True,False])
        self.assertEqual(result['status'],'MANUAL_REVIEW_REQUIRED')
        self.assertEqual(result['unmatched_chunk_packages'],[{'name':'other','version':'1'}])
        with self.assertRaises(ValueError): inv.bundle_license_review(rows,{'scope':'fixture','unresolved':0,'packages':[]})

    def test_inventory_missing_direct_dependency_fails(self):
        with tempfile.TemporaryDirectory() as d:
            r=Path(d);(r/'node_modules/.pnpm').mkdir(parents=True);(r/'package.json').write_text('{"name":"fixture","version":"1.0.0","dependencies":{"missing":"1"}}')
            with self.assertRaises(ValueError): inv.inventory(r)

if __name__=='__main__': unittest.main()
