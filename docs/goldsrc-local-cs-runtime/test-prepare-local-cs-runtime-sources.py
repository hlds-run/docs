import importlib.util
import io
import hashlib
from pathlib import Path
import tarfile
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('runtime_build', Path(__file__).with_name('prepare-local-cs-runtime-sources.py'))
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)

class SourceMaterializerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.base = Path(self.temp.name)
        self.archive = self.base/'fixture.tar.gz'
        self.out = self.base/'out'
        self.out.mkdir()
    def tearDown(self):
        self.temp.cleanup()
    def fixture(self, members):
        with tarfile.open(self.archive,'w:gz') as archive:
            for name, kind, content in members:
                info=tarfile.TarInfo(name)
                info.type=kind
                info.mode=0o755
                if kind==tarfile.REGTYPE:
                    info.size=len(content)
                    archive.addfile(info,io.BytesIO(content))
                else:
                    info.linkname=content.decode()
                    archive.addfile(info)

    def test_extract_strips_archive_envelope(self):
        self.fixture([('upstream/version.txt',tarfile.REGTYPE,b'abc')])
        helper.unpack(self.archive,self.out)
        self.assertEqual((self.out/'version.txt').read_bytes(),b'abc')
    def test_rejects_traversal(self):
        self.fixture([('upstream/../escaped',tarfile.REGTYPE,b'no')])
        with self.assertRaises(ValueError): helper.unpack(self.archive,self.out)
        self.assertFalse((self.base/'escaped').exists())
    def test_rejects_escaping_link(self):
        self.fixture([('upstream/link',tarfile.SYMTYPE,b'../../outside')])
        with self.assertRaises(ValueError): helper.unpack(self.archive,self.out)
        self.assertFalse((self.out/'link').exists())
    def test_rejects_duplicate_destination(self):
        self.fixture([('upstream/file',tarfile.REGTYPE,b'first'),('upstream/file',tarfile.REGTYPE,b'second')])
        with self.assertRaises(FileExistsError): helper.unpack(self.archive,self.out)
        self.assertEqual((self.out/'file').read_bytes(),b'first')
    def test_disallows_other_source_origins(self):
        with self.assertRaises(ValueError): helper.archive_url('https://example.invalid/a/b','a'*40)
        with self.assertRaises(ValueError): helper.archive_url('https://github.com/x/y','main')
    def test_offline_requires_known_digest_and_cache(self):
        url = helper.archive_url('https://github.com/FWGS/xash3d-fwgs','a'*40)
        with self.assertRaisesRegex(ValueError,'no expected archive checksum'):
            helper.fetch(url,self.out,True,{})
        with self.assertRaisesRegex(ValueError,'absent from offline cache'):
            helper.fetch(url,self.out,True,{url:'a'*64})
    def test_cached_data_is_never_reused_without_an_expected_digest(self):
        url = helper.archive_url('https://github.com/FWGS/xash3d-fwgs','a'*40)
        filename = hashlib.sha256(url.encode()).hexdigest() + '.tar.gz'
        cached = self.out / filename
        cached.write_bytes(b'local untrusted bytes')
        with self.assertRaisesRegex(ValueError,'refusing an unverified existing archive'):
            helper.fetch(url,self.out,False,{})
        with self.assertRaisesRegex(ValueError,'archive checksum mismatch'):
            helper.fetch(url,self.out,True,{url:'a'*64})
        self.assertEqual(helper.fetch(url,self.out,True,{url:helper.checksum(cached)}),cached)
    def test_inventory_leaves_extras_out(self):
        plan = list(helper.sources())
        self.assertEqual(len(plan),25)
        self.assertTrue(all('extras' not in str(path) for path,_ in plan))
        self.assertTrue(any(str(path).endswith('ReGameDLL_CS/regamedll/unittests') for path,_ in plan) or any('CSSDK' in url for _,url in plan))

if __name__ == '__main__': unittest.main()
