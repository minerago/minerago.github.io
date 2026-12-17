"""Regressão das barreiras de publicação e recuperação de saídas."""
import datetime as dt
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

import shapefile
from shapely.geometry import box, mapping

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import atualizar
from seguranca import (BaseInsegura, agrupar_validado, numero_canonico,
                       proteger_etapa, salvar_jsons, verificar_data)

HOJE = dt.date.today()
G = mapping(box(-52, -18, -51.99, -17.99))


def props(i):
    return {"DSPROCESSO": f"861.{i:03d}/2004", "PROCESSO": f"861{i:03d}/2004",
            "ANO": 2004, "FASE": "REQUERIMENTO DE LAVRA", "AREA_HA": 20.0,
            "NOME": "Titular", "SUBS": "QUARTZITO", "USO": "REVESTIMENTO",
            "ULT_EVENTO": "evento"}


def base(n=100):
    return {
        "type": "FeatureCollection",
        "meta": {"atualizado": (HOJE-dt.timedelta(days=1)).isoformat(), "total": n, "poligonos": n},
        "features": [
            {"type": "Feature", "geometry": G,
             "properties": {"p": props(i)["DSPROCESSO"], "area": 20, "fase": "REQUERIMENTO DE LAVRA", "mun": ["Jataí"]}}
            for i in range(n)
        ]
    }


def zip_go(pasta, registros, data=HOJE, campos_excluidos=()):
    path = Path(pasta)
    w = shapefile.Writer(str(path / "GO"), shapeType=shapefile.POLYGON, encoding="utf-8")
    cols = [("PROCESSO", "C", 11, 0), ("DSPROCESSO", "C", 12, 0), ("ANO", "N", 4, 0),
            ("FASE", "C", 40, 0), ("AREA_HA", "N", 14, 2), ("NOME", "C", 80, 0),
            ("SUBS", "C", 30, 0), ("USO", "C", 30, 0), ("ULT_EVENTO", "C", 120, 0)]
    cols = [c for c in cols if c[0] not in campos_excluidos]
    for c in cols:
        w.field(*c)
    for p, g in registros:
        if g is None:
            w.null()
        else:
            w.poly([list(reversed(g["coordinates"][0]))])
        w.record(*[p[c[0]] for c in cols])
    w.close()
    zpath = path / "GO.zip"
    with zipfile.ZipFile(zpath, "w") as z:
        for ext in (".shp", ".shx", ".dbf"):
            info = zipfile.ZipInfo("GO" + ext, (data.year, data.month, data.day, 12, 0, 0))
            z.writestr(info, (path / ("GO" + ext)).read_bytes())
        z.writestr("GO.cpg", "utf-8")
    return zpath


class SegurancaTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.pasta = Path(self.tmp.name)
        self.antigo = base()
        self.iniciais = {
            "processos.json": self.antigo,
            "mudancas.json": [{"d": HOJE.isoformat(), "p": "861.000/2004", "t": "novo"}],
            "auditoria_processos.json": {"total_processos": 100},
            "status.json": {"etapas": {"processos": "ok"}},
            "restricoes.json": {"r": {}},
            "municipios.json": {"type": "FeatureCollection", "features": [
                {"type": "Feature", "properties": {"nome": "Jataí"}, "geometry": mapping(box(-53,-19,-51,-17))}
            ]},
        }
        salvar_jsons(self.pasta, self.iniciais)

    def verificar_preservacao(self, path, motivo=None):
        antes = {k: (self.pasta/k).read_bytes() for k in self.iniciais}
        with patch.object(atualizar, "DADOS", str(self.pasta)), patch.object(sys,"argv",["atualizar.py","--zip",str(path),"--somente-processos"]):
            with self.assertRaisesRegex(BaseInsegura, motivo or ".+"):
                atualizar.main()
        self.assertEqual(antes, {k: (self.pasta/k).read_bytes() for k in self.iniciais})

    def test_zip_html_erro_preserva(self):
        p=self.pasta/"GO.zip";p.write_bytes(b"<html>503 Service Unavailable</html>")
        self.verificar_preservacao(p, "ZIP válido")

    def test_zip_sem_dbf_preserva(self):
        p=self.pasta/"GO.zip"
        with zipfile.ZipFile(p,"w") as z:
            z.writestr("GO.shp", "incompleto")
            z.writestr("GO.shx", "incompleto")
        self.verificar_preservacao(p, "ZIP incompleto")

    def test_zip_valido_mas_truncado_preserva(self):
        p=zip_go(self.pasta, [(props(i),G) for i in range(40)])
        self.verificar_preservacao(p, "Variação anormal")

    def test_zip_antigo_preserva(self):
        p=zip_go(self.pasta, [(props(i),G) for i in range(100)], HOJE-dt.timedelta(days=3))
        self.verificar_preservacao(p, "anterior à base publicada")

    def test_campo_essencial_ausente_preserva(self):
        p=zip_go(self.pasta, [(props(i),G) for i in range(100)], campos_excluidos=("FASE",))
        self.verificar_preservacao(p, "Campos essenciais")

    def test_dados_com_mesma_contagem_mas_ids_trocados_preserva(self):
        p=zip_go(self.pasta, [(props(i),G) for i in range(100,200)])
        self.verificar_preservacao(p, "Desaparecimento anormal")

    def test_geometria_em_outro_estado_preserva(self):
        p=zip_go(self.pasta, [(props(i),G if i else mapping(box(-40,-12,-39,-11))) for i in range(100)])
        self.verificar_preservacao(p, "envelope geográfico")

    def test_data_futura(self):
        with self.assertRaisesRegex(BaseInsegura,"futuro"):
            verificar_data((HOJE+dt.timedelta(days=9)).isoformat(), self.antigo)

    def test_duplicatas_legitimas_e_nova_base_valida(self):
        registros=[(props(i),G) for i in range(101)] + [(props(1), G)]
        p=zip_go(self.pasta, registros)
        with patch.object(atualizar, "DADOS", str(self.pasta)), patch.object(sys,"argv",["atualizar.py","--zip",str(p),"--somente-processos"]):
            atualizar.main()
        novo=json.loads((self.pasta/"processos.json").read_text())
        self.assertEqual(novo["meta"]["total"],101)
        self.assertEqual(novo["meta"]["poligonos"],102)
        self.assertEqual(len(novo["meta"]["assinatura"]),64)
        self.assertEqual(numero_canonico("696/1945"),"000.696/1945")

    def test_ids_contraditorios(self):
        p=props(0);p["PROCESSO"]="861123/2004"
        with self.assertRaisesRegex(BaseInsegura,"conflitantes"):
            agrupar_validado([(p,G)], HOJE.isoformat(),base(1))

    def test_fonte_alternativa_apos_zip_ruim(self):
        p=zip_go(self.pasta, [(props(i),G) for i in range(100)])
        class R:
            def __init__(self, content): self.content=content
            def raise_for_status(self): pass
        resp=[R(b"erro"), R(p.read_bytes())]
        with patch.object(atualizar,"URLS",["https://exemplo.invalid/primeiro","https://exemplo.invalid/segundo"]), patch.object(atualizar.requests,"get",side_effect=resp) as get:
            linhas,grupos=atualizar.baixar(self.antigo)
        self.assertEqual((len(linhas),len(grupos),get.call_count),(100,100,2))

    def test_etapa_parcial_feeds_restaura_arquivos(self):
        d=self.pasta/"feeds";d.mkdir();(d/"a.xml").write_text("antigo")
        def parcial():
            (d/"a.xml").write_text("novo")
            (d/"b.xml").write_text("incompleto")
            raise RuntimeError("falhou")
        with self.assertRaises(RuntimeError):
            proteger_etapa(self.pasta,"feeds",parcial)
        self.assertEqual((d/"a.xml").read_text(),"antigo")
        self.assertFalse((d/"b.xml").exists())

    def test_semad_perde_mes_e_restaura(self):
        p=self.pasta/"licencas.json"
        v={"meta":{"meses":["2025-01","2025-02"]},"itens":[{"n":"1"},{"n":"2"}]}
        p.write_text(json.dumps(v))
        antes=p.read_bytes()
        def parcial():
            p.write_text(json.dumps({"meta":{"meses":["2025-02"]},"itens":[{"n":"2"}]}))
        with self.assertRaisesRegex(BaseInsegura,"meses"):
            proteger_etapa(self.pasta,"licencas",parcial)
        self.assertEqual(p.read_bytes(),antes)

    def test_cfem_regressao_restaura(self):
        p=self.pasta/"cfem.json"
        v={"meta":{"completo_ate":"2026-06"},"est":{"2025":200},"estm":{},"mun":{},"sub":{},"ms":{},"proc":{}}
        p.write_text(json.dumps(v))
        antes=p.read_bytes()
        def parcial():
            p.write_text(json.dumps({**v,"est":{"2025":10}}))
        with self.assertRaisesRegex(BaseInsegura,"redução suspeita"):
            proteger_etapa(self.pasta,"cfem",parcial)
        self.assertEqual(p.read_bytes(),antes)

    def test_assinatura_divergente_restaura_cruzamento(self):
        p=self.pasta/"restricoes.json"
        proc=self.antigo.copy()
        proc["meta"]={**proc["meta"],"assinatura":"nova"}
        salvar_jsons(self.pasta,{"processos.json":proc})
        antes=p.read_bytes()
        def parcial():
            p.write_text(json.dumps({"assinatura":"antiga","r":{},"n":{}}))
        with self.assertRaisesRegex(BaseInsegura,"outra versão"):
            proteger_etapa(self.pasta,"restricoes",parcial)
        self.assertEqual(p.read_bytes(),antes)

    def test_json_invalido_nao_substitui_nenhum_arquivo(self):
        p=self.pasta/"processos.json";antes=p.read_bytes()
        with self.assertRaises(ValueError):
            salvar_jsons(self.pasta, {"processos.json": {"novo":True},"status.json":{"x":float("nan")}})
        self.assertEqual(p.read_bytes(),antes)


if __name__ == "__main__":
    unittest.main()
