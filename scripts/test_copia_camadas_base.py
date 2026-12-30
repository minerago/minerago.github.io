import unittest
from unittest.mock import patch
from copia_camadas_base import ids_response, validate_batch, classify, ogc_pages
class Checks(unittest.TestCase):
    def test_ids(self):
        self.assertEqual(ids_response([2,1],2),[1,2])
        self.assertEqual(ids_response([],0),[])
        for a,b in [(None,0),([1,1],2),([1],2),([],None)]:
            with self.assertRaises(ValueError): ids_response(a,b)
    def test_batch(self):
        f={"properties":{"ID":1}}
        self.assertEqual(validate_batch({"features":[f]},[1],"ID"),[f])
        for d in [{"features":[]},{"features":[f,f]},{"features":[f],"exceededTransferLimit":True},{"error":{}}]:
            with self.assertRaises(ValueError): validate_batch(d,[1],"ID")
    def test_ogc_pagination(self):
        pages=[{"numberMatched":2,"numberReturned":1,"features":[{"id":1}]},{"numberMatched":2,"numberReturned":1,"features":[{"id":2}]}]
        with patch("copia_camadas_base.request",side_effect=pages) as req:
            self.assertEqual([x["id"] for x in ogc_pages("test",[0,0,1,1],999)], [1,2])
        with patch("copia_camadas_base.request",side_effect=[pages[0],pages[0]]):
            with self.assertRaises(ValueError): list(ogc_pages("test",[0,0,1,1],999))
    def test_color(self):
        a=classify({"SIGLA":"A"},{"field1":"SIGLA","uniqueValueInfos":[{"value":"A","label":"Unidade A","symbol":{"color":[1,2,3,255]}}]},{"SIGLA":"SIGLA"},"polygon")
        self.assertEqual(a["cor"],"#010203")
        self.assertTrue(a["cor_oficial"])
        self.assertFalse(classify({}, {}, {}, "polygon")["cor_oficial"])
if __name__=="__main__": unittest.main()
