import unittest
from scripts.solos_brasil import classe, ORDENS
class TestSolos(unittest.TestCase):
    def test_ordens(self):
        for x in ORDENS:self.assertEqual(classe(x.upper()),x)
    def test_desconhecido(self):self.assertEqual(classe(None),'Outras unidades / não identificadas')
    def test_subclasse(self):self.assertEqual(classe('LATOSSOLOS VERMELHOS'),'Latossolos')
    def test_nao_solo(self):self.assertEqual(classe('Área urbana'),'Área urbana')
if __name__=='__main__':unittest.main()
