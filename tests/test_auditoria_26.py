import gzip, json, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
from shapely.geometry import Polygon, MultiPolygon, shape
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from geometria import serializar
import atualizar_brasil as br

class Auditoria26(unittest.TestCase):
    def test_geometria_fina(self):
        g=Polygon([(0,0),(.00001,0),(.00001,.01),(0,.01)])
        q=shape(serializar(g,.0003))
        self.assertTrue(q.is_valid)
        self.assertGreater(q.area,0)
        self.assertLessEqual(g.symmetric_difference(q).area,.01*g.area)

    def test_buraco_e_partes(self):
        g=MultiPolygon([Polygon([(0,0),(.02,0),(.02,.02),(0,.02)], [[(.001,.001),(.00101,.001),(.00101,.01),(.001,.01)]]),Polygon([(.03,0),(.03001,0),(.03001,.01),(.03,.01)])])
        q=shape(serializar(g,.0003))
        self.assertTrue(q.is_valid)
        self.assertEqual(sorted(len(x.interiors) for x in q.geoms),[0,1])
        self.assertLessEqual(g.symmetric_difference(q).area,.01*g.area)

    def test_novidades_idempotentes(self):
        with tempfile.TemporaryDirectory() as d, patch.object(br,'UFS',{'GO':'Goiás'}), patch.object(br,'resumo_processos',return_value={}), patch.object(br,'comparar_processos',return_value=[]) as cmp:
            out=Path(d)
            dia={'data':'2026-12-24','anterior':'2026-12-23','resumo':{'novo':1},'total':1,'truncado':False,'itens':[{'t':'novo','p':'1'}]}
            (out/'GO.json.gz').write_bytes(gzip.compress(b'{"features":[]}'))
            (out/'novidades.json.gz').write_bytes(gzip.compress(json.dumps({'dias':[dia]}).encode()))
            self.assertEqual(br.historico_novidades(out,{},dia['data'],dia['data'])['dias'],[dia])
            cmp.return_value=[{'t':'novo','p':'1'},{'t':'novo','p':'2'}]
            r=br.historico_novidades(out,{},dia['data'],dia['data'])['dias'][0]
            self.assertEqual(r['total'],2)
            self.assertEqual(r['resumo'],{'novo':2})
            self.assertEqual(len(r['itens']),2)

    def test_recuperar_dia_perdido(self):
        with tempfile.TemporaryDirectory() as d, patch.object(br,'UFS',{'GO':'Goiás'}), patch.object(br,'resumo_processos',return_value={}), patch.object(br,'comparar_processos',return_value=[]):
            out=Path(d)
            (out/'GO.json.gz').write_bytes(gzip.compress(b'{"features":[]}'))
            (out/'novidades.json.gz').write_bytes(gzip.compress(json.dumps({'dias':[]}).encode()))
            r=br.historico_novidades(out,{},'2026-12-24','2026-12-24')['dias']
            self.assertEqual(r[0]['data'],'2026-12-24')
            self.assertEqual(r[0]['total'],472)
            self.assertEqual(len(r[0]['itens']),472)
            (out/'novidades.json.gz').write_bytes(gzip.compress(json.dumps({'dias':r}).encode()))
            self.assertEqual(br.historico_novidades(out,{},'2026-12-24','2026-12-24')['dias'],r)

if __name__=='__main__':
    unittest.main()
