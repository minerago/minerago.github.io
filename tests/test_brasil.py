import sys
import gzip, json, sys, tempfile, unittest
from pathlib import Path
from shapely.geometry import box
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from atualizar_brasil import build, dump, uf_value, validar_poligonal_anm, comparar_processos, resumo_processos

class BrasilTest(unittest.TestCase):
    def test_uf(self):
        self.assertEqual(uf_value('GO / DF'),{'GO','DF'})
        self.assertEqual(uf_value('XX'),set())

    def test_processo_interestadual_e_disponibilidade(self):
        p={'FASE':'REQUERIMENTO DE LAVRA','AREA_HA':298.17,'NOME':'Titular','SUBS':'QUARTZITO'}
        a=box(-49,-16,-48.99,-15.99)
        b=box(-48.98,-16,-48.97,-15.99)
        groups={'861.336/2004':[(p,a),(p,a),(dict(p,FASE='DISPONIBILIDADE',AREA_HA=677.81),b)]}
        buckets,idx,missing,ambiguous=build(groups,{'861.336/2004':{'GO'}},
            [box(-49.1,-16.1,-48.995,-15.9),box(-48.995,-16.1,-48.9,-15.9)],
            [('Mun A','GO','52'),('Mun B','DF','53')],None,{'GO','DF'})
        self.assertEqual(idx,[['861.336/2004',['DF','GO']]])
        self.assertEqual(len(buckets['GO']),1)
        self.assertEqual(len(buckets['DF']),1)
        pr=buckets['GO'][0]['properties']
        self.assertEqual(pr['area'],298.17)
        self.assertEqual(pr['disponibilidade']['area'],677.81)
        self.assertEqual(set(pr['mun']),{'Mun A (GO)','Mun B (DF)'})
        self.assertEqual((missing,ambiguous),(0,0))

    def test_geometria_fora_do_brasil_nao_invalida_uf(self):
        p={'FASE':'REQUERIMENTO DE LAVRA','AREA_HA':50,'NOME':'Titular'}
        p2=dict(p)
        bad=validar_poligonal_anm(box(0,0,1,1),p2)
        good=box(-49,-16,-48.99,-15.99)
        groups={'001.001/2004':[(p,good)],'001.002/2004':[(p2,bad)]}
        buckets,idx,missing,ambiguous=build(groups,{'001.001/2004':{'GO'},'001.002/2004':{'GO'}},[good],[('Mun','GO','52')],None,{'GO'})
        self.assertEqual(len(buckets['GO']),2)
        f=buckets['GO'][1]
        self.assertIsNone(f['geometry'])
        self.assertIsNone(f['properties']['area'])
        self.assertIn('geometria_fora_envelope_brasileiro',f['properties']['alertas_dados'])
        self.assertEqual((missing,ambiguous),(1,1))
        buckets,idx,_,_=build(groups,{'001.001/2004':{'GO'},'001.002/2004':set()},[good],[('Mun','GO','52')],None,{'GO'})
        self.assertEqual(idx[1][1],[])
        self.assertEqual(idx[1][2]['properties']['p'],'001.002/2004')

    def test_gzip_deterministico(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'a.gz'
            m1=dump(p,{'x':1},True)
            self.assertEqual(json.loads(gzip.decompress(p.read_bytes())),{'x':1})
            self.assertEqual(m1,dump(p,{'x':1},True))

    def test_novidades(self):
        f=lambda p,fase,ev,tit='T':{'properties':{'p':p,'uf':['GO'],'fase':fase,'subs':'OURO','tit':tit,'mun':['A (GO)'],'ev':ev,'area':1}}
        antes=resumo_processos({'GO':[f('1','REQUERIMENTO DE PESQUISA','e1'),f('2','AUTORIZAÇÃO DE PESQUISA','e1'),f('3','LICENCIAMENTO','e1'),f('4','LICENCIAMENTO','e1')]})
        depois=resumo_processos({'GO':[f('1','AUTORIZAÇÃO DE PESQUISA','e2'),f('2','AUTORIZAÇÃO DE PESQUISA','e9'),f('3','LICENCIAMENTO','e1','Outro'),f('5','REQUERIMENTO DE PESQUISA','e0')],'DF':[f('5','REQUERIMENTO DE PESQUISA','e0')]})
        itens=comparar_processos(antes,depois)
        tipos={(i['t'],i['p']) for i in itens}
        self.assertEqual(tipos,{('fase','1'),('evento','2'),('titular','3'),('saiu','4'),('novo','5')})
        self.assertEqual([i for i in itens if i['t']=='fase'][0]['fa'],'REQUERIMENTO DE PESQUISA')
        self.assertEqual(sum(1 for i in itens if i['p']=='5'),1)



class TestEmpresasRSS(unittest.TestCase):
    def test_chave_empresa(self):
        sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
        import empresas_brasil as e
        self.assertEqual(e.chave("Vale S.A."), e.chave("VALE S/A"))
        self.assertEqual(e.chave("Mineração Ltda."), "MINERACAO LTDA")
        self.assertTrue(0 <= e.fatia("VALE S A") < e.FATIAS)

    def test_rss_item(self):
        sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
        import rss_brasil as r
        x = r.item({"t": "novo", "p": "1/2026", "uf": ["GO"], "f": "A", "s": "OURO", "ti": "A & B", "m": [], "e": ""}, {"data": "2026-12-17"})
        self.assertIn("&amp;", x)
        self.assertEqual(r.slug("Água mineral"), "agua-mineral")


if __name__=='__main__':unittest.main()
