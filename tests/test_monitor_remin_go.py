import sys
import unittest
import tempfile
import json
import hashlib
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from monitor_remin_go import categoria, registro, comparar, csv_bytes, save, JSON_NAME, CSV_ATUAL, CSV_HIST


def r(**kw):
    return registro(dict(p="860.123/2020", tit="Empresa A", subs="BASALTO", mun=["Goiânia"],
                         fase="CONCESSÃO DE LAVRA", **{} ) | kw)


def diff(a,b):
    return comparar({"860.123/2020": a} if a else {}, {"860.123/2020": b} if b else {})


class TestMonitorRemin(unittest.TestCase):
    def test_recorte(self):
        self.assertEqual(categoria("CALCÁRIO DOLOMÍTICO"), "Calcário")
        self.assertEqual(categoria("CALCÁRIO INDUSTRIAL"), "Calcário")
        self.assertIsNone(categoria("DOLOMITO"))
        self.assertIsNone(categoria("DIABÁSIO"))
        self.assertEqual(categoria("MINÉRIO DE COBRE"), "Cobre")

    def test_fase(self):
        self.assertFalse(r(fase="REQUERIMENTO DE LAVRA")["elegivel"])
        self.assertTrue(r(fase="LICENCIAMENTO")["elegivel"])
        self.assertEqual(diff(r(), r(fase="AUTORIZAÇÃO DE PESQUISA"))[0]["tipo"], "Exclusão do recorte")

    def test_alteracoes_simultaneas(self):
        e = diff(r(), r(tit="Empresa B", subs="GNAISSE", mun=["Anápolis"]))[0]
        self.assertEqual(e["tipo"], "Alteração cadastral")
        self.assertEqual(e["campos"], ["Titular", "Municípios", "Substância"])

    def test_inclusao(self):
        e = diff(r(fase="REQUERIMENTO DE LAVRA"), r())[0]
        self.assertEqual(e["tipo"], "Inclusão no recorte")
        self.assertIsNotNone(e["antes"])

    def test_ausencia(self):
        self.assertIn("conferir SCM", diff(r(), None)[0]["tipo"])

    def test_divergencia(self):
        self.assertEqual(diff(r(), r(fase="FASES DIVERGENTES - CONFERIR ANM"))[0]["tipo"],
                         "Conferência necessária")

    def test_ordem_municipio(self):
        self.assertEqual(diff(r(mun=["Anápolis", "Goiânia"]), r(mun=["Goiânia", "Anápolis"])), [])

    def test_sem_mudanca(self):
        self.assertEqual(diff(r(), r(tit="empresa a")), [])

    def test_csv(self):
        self.assertIn("'=1", csv_bytes(["nome"], [["=1"]]).decode("utf-8-sig"))
        self.assertNotIn("123.456.789-00", r(tit="Empresa 123.456.789-00")["titular"])

    def test_publicacao_e_historico(self):
        def base(path, empresa, day):
            features = [{"properties": {"p": f"860.{i:03d}/2020", "tit": empresa if i == 0 else "Empresa A",
                                         "subs": "BASALTO", "fase": "CONCESSÃO DE LAVRA", "mun": ["Goiânia"]}}
                        for i in range(1000)]
            sig = hashlib.sha256(json.dumps(features, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode()).hexdigest()
            path.write_text(json.dumps({"meta":{"metodologia":2,"fonte":"ANM - SIGMINE","total":1000,
                                                 "atualizado":day,"assinatura":sig},"features":features}), encoding="utf-8")
        with tempfile.TemporaryDirectory() as d:
            out = Path(d); a=out/"a.json"; b=out/"b.json"
            base(a,"Empresa A","2026-01-01"); base(b,"Empresa B","2026-01-02")
            save(a,a,"a"*40,out)
            self.assertEqual(json.loads((out/JSON_NAME).read_text())["mudancas"],[])
            save(a,b,"b"*40,out)
            doc=json.loads((out/JSON_NAME).read_text())
            self.assertEqual(doc["commit_fonte"],"b"*40)
            self.assertEqual(len(doc["mudancas"]),1)
            self.assertTrue((out/CSV_ATUAL).exists() and (out/CSV_HIST).exists())
            save(b,b,"c"*40,out)
            self.assertEqual(len(json.loads((out/JSON_NAME).read_text())["mudancas"]),1)
            with self.assertRaises(ValueError):
                save(a,b,"d"*40,out)
