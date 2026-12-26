"""Regressões de serialização, triagem ambiental e segurança de Goiás."""
import sys, unittest
from pathlib import Path
from shapely.geometry import Polygon, MultiPolygon, shape
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from geometria import serializar
from seguranca import BaseInsegura, validar_consolidada

class GeometriaGo(unittest.TestCase):
    def test_poligono_estreito_e_buraco(self):
        p=Polygon([(0,0),(.02,0),(.02,.02),(0,.02)], [[(.001,.001),(.00101,.001),(.00101,.01),(.001,.01)]])
        q=Polygon([(.03,0),(.03001,0),(.03001,.01),(.03,.01)])
        g=MultiPolygon([p,q])
        a=shape(serializar(g,.0003))
        self.assertTrue(a.is_valid)
        self.assertGreater(a.area,0)
        self.assertEqual(sorted(len(x.interiors) for x in a.geoms),[0,1])
        self.assertLessEqual(g.symmetric_difference(a).area,.01*g.area)
    def test_barreira_rejeita_geometria_serializada_degenerada(self):
        f={"properties":{"p":"861.001/2026","area":1,"fase":"REQUERIMENTO DE LAVRA","mun":["Teste"]},
           "geometry":{"type":"Polygon","coordinates":[[[0,0],[0,0],[0,1],[0,0]]]}}
        with self.assertRaises(BaseInsegura):
            validar_consolidada([f],{"861.001/2026":[]},None)

if __name__=="__main__":
    unittest.main()
