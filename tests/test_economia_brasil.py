import sys, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
try:
    from economia_brasil import group,UFS,parse_rais,read_comex,emprego_series
except ModuleNotFoundError as e:  # openpyxl só é instalado nos robôs de economia
    raise unittest.SkipTest(f'dependência ausente: {e.name}')
from tempfile import TemporaryDirectory
from unittest.mock import patch,Mock
class Economy(unittest.TestCase):
    def test_scope(self):
        self.assertEqual(group('26011100'),'26')
        self.assertEqual(group('25232910'),'25')
        self.assertEqual(group('71081210'),'7108')
        self.assertIsNone(group('27090010'))
        self.assertIsNone(group('72010000'))
    def test_uf(self):self.assertEqual(len(set(UFS.values())),27)
    def test_emprego_preserves_missing(self):
        rows=[{'localidade':{'id':i},'serie':{'2024':'-' if str(i)=='1' else '12'}} for i in ['1',*UFS]]
        response=Mock();response.json.return_value=[{'resultados':[{'series':rows}]}]
        with patch('economia_brasil.get',return_value=response):
            data=emprego_series('endpoint',{'id':1},{'id':2})
            self.assertEqual(len(data),28)
            self.assertIn(['BR','2024',None],data)
            rows.pop()
            with self.assertRaises(ValueError):emprego_series('endpoint',{'id':1},{'id':2})
    def test_reject_bad_comex(self):
        with TemporaryDirectory() as d:
            f=Path(d)/'file.csv';f.write_text('not a csv')
            with self.assertRaises(ValueError):read_comex(f,2025)
if __name__=='__main__':unittest.main()
