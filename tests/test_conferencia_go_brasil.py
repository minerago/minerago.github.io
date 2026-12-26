import sys, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from conferir_go_brasil import comparar
class ConferenciaGO(unittest.TestCase):
    def test_diferencas_nao_forcam_contagens(self):
        def f(p,fase,area,uf=None,uf_sigmine=None):
            return {"properties":{"p":p,"fase":fase,"area":area,"uf":uf or [],"uf_sigmine":uf_sigmine or []}}
        a={"meta":{"atualizado":"2026-12-24"},"features":[f("1","A",5),f("2","B",7)]}
        b={"features":[f("1","B",6,["GO","MG"],["MG"]),f("3","A",5,["GO"],["GO"])]}
        r=comparar(a,b,{"base_anm":"2026-12-24"})
        self.assertTrue(r["mesma_data"])
        self.assertEqual(r["so_go"],["2"])
        self.assertEqual(r["so_br_go"],["3"])
        self.assertEqual(r["fases_divergentes"],[["1","A","B"]])
        self.assertEqual(r["areas_divergentes"],[["1",5,6]])
        self.assertEqual(r["br_go_multiplas_ufs"],["1"])
        self.assertEqual(r["br_go_sem_go_declarado"],["1"])
