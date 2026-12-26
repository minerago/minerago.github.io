"""Regressões da consolidação SIGMINE; poligonais/atributos sintéticos."""
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

import shapefile
from shapely.geometry import box, mapping, shape

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from processos import consolidar, FASE_DIVERGENTE, mudanca_metodologica
import atualizar

LAV = "REQUERIMENTO DE LAVRA"
DISP = "DISPONIBILIDADE"
EV_1045 = "1045 - REQ LAV/TRANSF DIREITOS-CESSÃO TOTAL REQ LAV NEGADA PUBL EM 05/12/2025"
EV_351 = "351 - REQ LAV/DESISTÊNCIA REQUERIMENTO LAVRA PROTOC EM 20/09/2023"
G1 = box(-52.0, -18.0, -51.99, -17.99)
G2 = box(-51.98, -18.0, -51.97, -17.99)


def registro(fase, area, geo, evento=EV_1045, nome="Titular A"):
    return ({"FASE": fase, "AREA_HA": area, "NOME": nome, "SUBS": "QUARTZITO",
             "USO": "REVESTIMENTO", "ULT_EVENTO": evento}, geo)


class ConsolidacaoTest(unittest.TestCase):
    def test_caso_861336_sintetico(self):
        # 677,81 é a diferença entre os números observados, não uma
        # medição confirmada do shapefile original.
        partes = [registro(DISP, 677.81, G2, EV_351, "Titular antigo"),
                  registro(LAV, 298.17, G1)]
        for ordem in (partes, partes[::-1]):
            d = consolidar(ordem)
            self.assertEqual(d["fase"], LAV)
            self.assertEqual(d["area"], 298.17)
            self.assertEqual(d["campos"]["tit"], "Titular A")
            self.assertEqual(d["campos"]["ev"], EV_1045)
            self.assertTrue(d["geometry"].equals(G1))
            self.assertEqual(d["disponibilidade"]["area"], 677.81)
            self.assertTrue(d["disponibilidade"]["geometry"].equals(G2))
            self.assertEqual(len(d["auditoria"]["registros"]), 2)

    def test_disponibilidade_sozinha_nao_e_apagada(self):
        d = consolidar([registro(DISP, 100, G1)])
        self.assertEqual(d["fase"], DISP)
        self.assertEqual(d["area"], 100)
        self.assertIsNone(d["disponibilidade"])

    def test_aptidao_para_disponibilidade_tambem_e_separada(self):
        d = consolidar([registro("APTO PARA DISPONIBILIDADE", 50, G2),
                        registro(LAV, 100, G1)])
        self.assertEqual(d["fase"], LAV)
        self.assertEqual(d["area"], 100)

    def test_duas_fases_nao_disponibilidade_nao_sao_inferidas(self):
        d = consolidar([registro(LAV, 100, G1), registro("CONCESSÃO DE LAVRA", 200, G2)])
        self.assertEqual(d["fase"], FASE_DIVERGENTE)
        self.assertIsNone(d["area"])
        self.assertTrue(d["geometry"].equals(G1.union(G2)))

    def test_dado_sem_fase_nao_deve_ser_assumido_disponivel(self):
        d = consolidar([registro("", 100, G1), registro(DISP, 200, G2)])
        self.assertEqual(d["fase"], FASE_DIVERGENTE)
        self.assertIsNone(d["area"])

    def test_partes_disjuntas_mesma_fase_somadas(self):
        d = consolidar([registro(LAV, 100, G1), registro(LAV, 200, G2)])
        self.assertEqual(d["area"], 300)
        self.assertEqual(d["n"], 2)

    def test_duplicata_exata_nao_dobra_area(self):
        d = consolidar([registro(LAV, 100, G1), registro(LAV, 100, G1)])
        self.assertEqual(d["area"], 100)
        self.assertEqual(d["n"], 1)

    def test_duplicata_area_divergente_nao_inventa_area(self):
        d = consolidar([registro(LAV, 100, G1), registro(LAV, 200, G1)])
        self.assertIsNone(d["area"])
        self.assertIn("duplicata_area_divergente", d["alertas"])

    def test_sobreposicao_nao_soma(self):
        d = consolidar([registro(LAV, 100, G1), registro(LAV, 200, box(-51.995,-18,-51.98,-17.99))])
        self.assertIsNone(d["area"])
        self.assertIn("poligonais_sobrepostas", d["alertas"])

    def test_evento_mais_recente_na_fase_selecionada(self):
        d = consolidar([registro(LAV, 100, G1, EV_351), registro(LAV, 200, G2, EV_1045)])
        self.assertEqual(d["campos"]["ev"], EV_1045)
        d = consolidar([registro(LAV, 100, G1, "evento A"), registro(LAV, 200, G2, "evento B")])
        self.assertIn("eventos_divergentes", d["alertas"])

    def test_migracao_nao_e_mudanca_de_fase(self):
        ant = {"fase": DISP+" / "+LAV}
        atual = {"fase": LAV, "fases_sigmine": [DISP, LAV]}
        self.assertTrue(mudanca_metodologica(ant, atual, None))
        self.assertFalse(mudanca_metodologica(ant, atual, 2))
        self.assertFalse(mudanca_metodologica({"fase": "AUTORIZAÇÃO DE PESQUISA"}, atual, None))

    def test_pipeline_zip_sintetico(self):
        with tempfile.TemporaryDirectory() as pasta:
            d = Path(pasta)
            # shapefile real (mas com geometrias e números de teste)
            w = shapefile.Writer(str(d / "GO"), shapeType=shapefile.POLYGON, encoding="utf-8")
            for nome, tipo, size, dec in [
                ("PROCESSO","C",11,0),("DSPROCESSO","C",12,0),("ANO","N",4,0),
                ("FASE","C",40,0),("AREA_HA","N",14,2),("NOME","C",80,0),
                ("SUBS","C",30,0),("USO","C",30,0),("ULT_EVENTO","C",120,0),
            ]:
                w.field(nome,tipo,size,dec)
            for f,a,g,e in [(DISP,677.81,G2,EV_351),(LAV,298.17,G1,EV_1045)]:
                w.poly([list(reversed(list(g.exterior.coords)))])
                w.record("861336/2004","861.336/2004",2004,f,a,"Titular A","QUARTZITO","REVESTIMENTO",e)
            w.close()
            (d/"GO.cpg").write_text("utf-8")
            zpath = d/"GO.zip"
            with zipfile.ZipFile(zpath,"w") as z:
                for ext in ("shp","shx","dbf","cpg"):
                    z.write(d/f"GO.{ext}",f"GO.{ext}")
            mun = {"type":"FeatureCollection","features":[
                {"type":"Feature","properties":{"nome":"Jataí"},"geometry":mapping(box(-53,-19,-51,-17))}
            ]}
            (d/"municipios.json").write_text(json.dumps(mun))
            antigo = {"type":"FeatureCollection","meta":{},"features":[
                {"type":"Feature","properties":{"p":"861.336/2004","fase":DISP+" / "+LAV,"ev":EV_1045}}
            ]}
            (d/"processos.json").write_text(json.dumps(antigo))
            with patch.object(atualizar,"DADOS",pasta), patch.object(sys,"argv",["atualizar.py","--zip",str(zpath),"--somente-processos"]):
                atualizar.main()
            res = json.loads((d/"processos.json").read_text())
            self.assertEqual(len(res["features"]), 1)
            f = res["features"][0]
            p = f["properties"]
            self.assertEqual(p["fase"], LAV)
            self.assertEqual(p["area"], 298.17)
            self.assertEqual(p["mun"], ["Jataí"])
            self.assertEqual(p["disponibilidade"]["area"], 677.81)
            self.assertAlmostEqual(shape(f["geometry"]).area, G1.area)
            self.assertEqual(json.loads((d/"mudancas.json").read_text()), [])
            audit=json.loads((d/"auditoria_processos.json").read_text())
            self.assertEqual(audit["fases_mistas"],1)
            self.assertEqual(audit["disponibilidade_associada"],1)
            # A atualização repetida no mesmo dia não pode apagar novidades já registradas.
            hoje = atualizar.dt.date.today().isoformat()
            anterior = {"d": hoje, "t": "novo", "p": "861.336/2004", "fase": LAV}
            (d/"mudancas.json").write_text(json.dumps([anterior]))
            with patch.object(atualizar,"DADOS",pasta), patch.object(sys,"argv",["atualizar.py","--zip",str(zpath),"--somente-processos"]):
                atualizar.main()
            self.assertEqual(json.loads((d/"mudancas.json").read_text()), [anterior])
            self.assertEqual(json.loads((d/"processos.json").read_text())["meta"]["mudancas_hoje"], 1)
            # Município cujo polígono não toca o processo não pode entrar no filtro/estatística.
            mun["features"][0]["geometry"] = mapping(box(-50,-16,-49,-15))
            (d/"municipios.json").write_text(json.dumps(mun))
            with patch.object(atualizar,"DADOS",pasta), patch.object(sys,"argv",["atualizar.py","--zip",str(zpath),"--somente-processos"]):
                atualizar.main()
            p = json.loads((d/"processos.json").read_text())["features"][0]["properties"]
            self.assertEqual(p["mun"], [])
            self.assertTrue(p["municipio_estimado"])
            self.assertEqual(p["municipio_proximo"], "Jataí")



if __name__ == "__main__":
    unittest.main()

