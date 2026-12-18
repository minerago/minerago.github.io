import sys, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from economia_brasil import group,UFS,parse_rais,read_comex
from tempfile import TemporaryDirectory
class Economy(unittest.TestCase):
    def test_scope(self):
        self.assertEqual(group('26011100'),'26')
        self.assertEqual(group('25232910'),'25')
        self.assertEqual(group('71081210'),'7108')
        self.assertIsNone(group('27090010'))
        self.assertIsNone(group('72010000'))
    def test_uf(self):self.assertEqual(len(set(UFS.values())),27)
    def test_reject_bad_comex(self):
        with TemporaryDirectory() as d:
            f=Path(d)/'file.csv';f.write_text('not a csv')
            with self.assertRaises(ValueError):read_comex(f,2025)
if __name__=='__main__':unittest.main()
