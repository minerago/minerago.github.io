import sys, unittest, datetime as dt, tempfile, zipfile, io
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from monitor_remin_go import registro
from monitor_remin_go_scm import decide, vigente, merge, extract

def s(pid="860.123/2020",**kw):
    return registro(dict(p=pid,tit="Empresa A LTDA",subs="BASALTO",mun=["Goiânia"],fase="CONCESSÃO DE LAVRA")|kw)

def c(pid="860.123/2020",**kw):
    return dict(processo=pid,ativo="S",fase="Concessão de Lavra",municipios=["GOIÂNIA"],outras_ufs=[],
                substancias=["BASALTO"],vinculos=[("1","EMPRESA A LTDA","EMPRESA A LTDA")],incerto=False)|kw

class TestCruzamentoSCM(unittest.TestCase):
    def test_concordancia(self):
        st,r,_=decide("p",s(),c())
        self.assertEqual(st,"confirmada")
        self.assertEqual(r["situacao_recorte"],"Ativo no SCM · em fase de lavra")
    def test_holder_matches_arrendatario(self):
        st,r,_=decide("p",s(tit="Arrendador B LTDA"),c(vinculos=[("1","Empresa A LTDA","Empresa A LTDA"),("2","Arrendador B LTDA","Arrendador B LTDA")]))
        self.assertEqual(st,"confirmada");self.assertEqual(r["arrendatarios"],["Arrendador B LTDA"])
    def test_divergencias(self):
        for cr in [c(fase="Licenciamento"),c(municipios=["ANÁPOLIS"]),c(substancias=["GNAISSE"]),c(vinculos=[("1","Outra","Outra")]),c(incerto=True),c(ativo="N"),c(substancias=["BASALTO","GNAISSE"]),c(substancias=["CALCÁRIO","CALCÁRIO DOLOMÍTICO"])]:
            self.assertEqual(decide("p",s(),cr)[0],"pendente")
    def test_inativo_so_quando_consistente(self):
        self.assertEqual(decide("p",None,c(ativo="N"))[0],"excluida")
        self.assertEqual(decide("p",s(),c(ativo="N"))[0],"pendente")
        self.assertEqual(decide("p",None,c())[0],"pendente")
        self.assertEqual(decide("p",s(),None)[0],"pendente")
    def test_mesma_categoria_variantes_divergentes(self):
        self.assertEqual(decide("p",s(subs="CALCÁRIO"),c(substancias=["CALCÁRIO","CALCÁRIO DOLOMÍTICO"]))[0],"pendente")
    def test_fase_fora_recorte(self):
        self.assertEqual(decide("p",s(fase="AUTORIZAÇÃO DE PESQUISA"),c(fase="Autorização de Pesquisa"))[0],"excluida")
    def test_vigencia(self):
        today=dt.date(2026,12,24)
        row=dict(DTInicioVigencia="2020-01-01",DTFimVigencia="",DTPrazoArrendamento="2026-12-25")
        self.assertEqual(vigente(row,today,arr=True),(True,False))
        self.assertEqual(vigente(row|{"DTPrazoArrendamento":"2026-12-23"},today,arr=True),(False,False))
        self.assertEqual(vigente(row|{"DTPrazoArrendamento":""},today,arr=True),(False,True))
        self.assertEqual(vigente(row|{"DTFimVigencia":"2026-12-24"},today),(False,True))
    def test_pf_privacidade(self):
        st,r,_=decide("p",s(tit="Nome de Pessoa"),c(vinculos=[("1","Nome de Pessoa","Pessoa física")]))
        self.assertEqual(st,"confirmada")
        self.assertNotIn("Nome de Pessoa",str(r))
    def test_baseline_e_reter_divergencias(self):
        sig={f"860.{i:03d}/2020":s(pid=f"860.{i:03d}/2020") for i in range(220)}
        scm={p:c(pid=p) for p in sig}
        m={"data":"2026-12-24","assinatura":"a"*64};sc={"data":"2026-12-24","sha256":"b"*64}
        doc=merge(sig,scm,{},m,sc,"a"*40)
        self.assertEqual(doc["total"],220);self.assertEqual(doc["mudancas"],[])
        p="860.000/2020";scm[p]=c(pid=p,municipios=["Anápolis"])
        q="860.001/2020";scm[q]=c(pid=q,titular="X",vinculos=[("1","Nova Empresa","Nova Empresa")]);sig[q]=s(pid=q,tit="Nova Empresa")
        z="860.002/2020";scm[z]=c(pid=z,ativo="N");del sig[z]
        m2={"data":"2026-12-25","assinatura":"c"*64};sc2={"data":"2026-12-25","sha256":"d"*64}
        new=merge(sig,scm,doc,m2,sc2,"b"*40)
        self.assertEqual(new["total"],219);self.assertEqual(new["validacao"]["retidos"],1)
        self.assertTrue(next(r for r in new["processos"] if r["processo"]==p)["pendente_revalidacao"])
        self.assertEqual({e["tipo"] for e in new["mudancas"]},{"Exclusão confirmada do recorte","Alteração cadastral confirmada"})
        with self.assertRaises(ValueError):merge(sig,{},doc,m2,sc2,"b"*40)
    def test_schema_real_simulado(self):
        pid="860.123/2020"
        tables={"Municipio":"IDMunicipio;NMMunicipio;SGUF\n1;Goiânia;GO\n",
                "Substancia":"IDSubstancia;NMSubstancia\n1;BASALTO\n",
                "FaseProcesso":"IDFaseProcesso;DSFaseProcesso\n4;Concessão de Lavra\n6;Lavra Garimpeira\n7;Licenciamento\n9;Manifesto de Mina\n12;Registro de Extração\n",
                "TipoRelacao":"IDTipoRelacao;DSTipoRelacao\n1;Titular\\Requerente\n2;Arrendatário\n",
                "ProcessoMunicipio":f"DSProcesso;IDMunicipio\n{pid};1\n",
                "Processo":f"DSProcesso;BTAtivo;IDFaseProcesso\n{pid};S;4\n",
                "ProcessoSubstancia":f"DSProcesso;IDSubstancia;IDMotivoEncerramentoSubstancia;DTInicioVigencia;DTFimVigencia\n{pid};1;;2020-01-01;\n",
                "ProcessoPessoa":f"DSProcesso;IDPessoa;IDTipoRelacao;DTPrazoArrendamento;DTInicioVigencia;DTFimVigencia\n{pid};1;1;;2020-01-01;\n",
                "Pessoa":"IDPessoa;TPPessoa;NMPessoa\n1;J;Empresa A LTDA\n"}
        b=io.BytesIO()
        with zipfile.ZipFile(b,"w") as z:
            for tbl,txt in tables.items():z.writestr(tbl+".txt",txt)
        with zipfile.ZipFile(b) as z:
            out=extract(z,dt.date(2026,12,24),[pid],mins={})
        self.assertEqual(decide(pid,s(),out[pid])[0],"confirmada")
