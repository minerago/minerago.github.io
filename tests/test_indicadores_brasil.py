import sys,unittest,tempfile,csv
from pathlib import Path
from decimal import Decimal
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from indicadores_brasil import number, norm, read_cfem, read_amb
from seguranca import BaseInsegura
from atualizar_brasil import UFS
class IndicadoresBrasil(unittest.TestCase):
    def test_number(self):
        self.assertEqual(number('1.234,56'),Decimal('1234.56'))
        self.assertIsNone(number('*'))
        with self.assertRaises(BaseInsegura):number('invalido')
    def test_cfem_ufs_e_centavos(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'cfem.csv'
            with p.open('w',encoding='latin1',newline='') as f:
                w=csv.writer(f);w.writerow(['UF','Ano','Mês','ValorRecolhido','CodigoMunicipio','Substância','Processo','AnoDoProcesso'])
                for uf in UFS:
                    for _ in range(40):w.writerow([uf,2024,1,'1,23','1234567','OURO','861336','2004'])
            r=read_cfem(p,2022,2026)
            self.assertEqual(r['nac'],[['2024',27*40*123]])
            self.assertEqual(r['proc'],[['861.336/2004','2024',27*40*123]])
    def test_amb_separa_unidades(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'amb.csv'
            with p.open('w',encoding='latin1',newline='') as f:
                w=csv.writer(f);w.writerow(['Ano base','UF','Substância Mineral','Quantidade Produção','Unidade de Medida - Produção'])
                for u in UFS:
                    for i in range(40):w.writerow([2024,u,'OURO','1,5','kg' if i%2 else 't'])
            r=read_amb(p,'beneficiada')
            self.assertEqual(set(x[3] for x in r['dados']),{'kg','t'})
            self.assertEqual(len(r['dados']),1080)
if __name__=='__main__':unittest.main()
