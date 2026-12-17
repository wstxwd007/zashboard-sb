import importlib.util, tempfile, pathlib, zipfile, hashlib, unittest
SCRIPT=pathlib.Path(__file__).resolve().parent.parent/'scripts/package-static.py'
class PackageTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        root=pathlib.Path(self.temp.name)
        spec=importlib.util.spec_from_file_location('pack',SCRIPT)
        self.module=importlib.util.module_from_spec(spec);spec.loader.exec_module(self.module)
        m=self.module;m.ROOT=root;m.DIST=root/'dist';m.OUT=root/'artifacts';m.DIST.mkdir()
        (root/'LICENSE').write_text('fixture');(m.DIST/'index.html').write_text('<html><script type="module" src="./app.js"></script></html>');(m.DIST/'app.js').write_text('console.log("fixture")')
    def test_zip_and_hash(self):
        m=self.module;m.package();z=next(m.OUT.glob('*.zip'))
        with zipfile.ZipFile(z) as archive:self.assertEqual(archive.namelist(),['app.js','index.html','LICENSE.txt'])
        self.assertIn(hashlib.sha256(z.read_bytes()).hexdigest(),(m.OUT/(z.name+'.sha256')).read_text())
    def test_reject_sensitive(self):
        m=self.module;(m.DIST/'config.json').write_text('{}')
        with self.assertRaisesRegex(SystemExit,'Unexpected'):m.package()
    def test_reject_missing_asset(self):
        m=self.module;(m.DIST/'app.js').unlink()
        with self.assertRaisesRegex(SystemExit,'missing entry'):m.package()
if __name__=='__main__':unittest.main()
