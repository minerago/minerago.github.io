"""Comparação auditável GO.zip x BRASIL.zip. Não altera as bases nem força igualdade."""
import argparse, gzip, json, hashlib
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]

def comparar(go, nacional, manifesto):
    def index(d):
        out={}
        for f in d["features"]:
            p=f["properties"]
            if p["p"] in out: raise ValueError("ID duplicado: "+p["p"])
            out[p["p"]]=p
        return out
    a,b=index(go),index(nacional)
    comuns=sorted(a.keys() & b.keys())
    def area_diff(x,y):
        if x is None or y is None: return x is not y
        return abs(x-y)>.01
    fases=[p for p in comuns if a[p].get("fase")!=b[p].get("fase")]
    areas=[p for p in comuns if area_diff(a[p].get("area"),b[p].get("area"))]
    data_go=go.get("meta",{}).get("atualizado")
    data_br=manifesto.get("base_anm")
    return {"base_go":data_go,"base_br":data_br,"mesma_data":bool(data_go and data_go==data_br),
            "total_go":len(a),"total_br_go":len(b),"comuns":len(comuns),
            "so_go":sorted(a.keys()-b.keys()),"so_br_go":sorted(b.keys()-a.keys()),
            "fases_divergentes":[[p,a[p].get("fase"),b[p].get("fase")] for p in fases],
            "areas_divergentes":[[p,a[p].get("area"),b[p].get("area")] for p in areas],
            "br_go_sem_go_declarado":[p for p in sorted(b) if "GO" not in b[p].get("uf_sigmine",[])],
            "br_go_multiplas_ufs":[p for p in sorted(b) if len(b[p].get("uf",[]))>1],
            "nota":"GO.zip e BRASIL.zip têm recortes/metodologias distintos. Divergências são sinais para investigação; não comprovam erro da ANM."}

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--go",type=Path,default=ROOT/"data/processos.json")
    ap.add_argument("--br-go",type=Path,default=ROOT/"brasil/dados/GO.json.gz")
    ap.add_argument("--manifesto",type=Path,default=ROOT/"brasil/dados/manifest.json")
    ap.add_argument("--saida",type=Path)
    a=ap.parse_args()
    m=json.loads(a.manifesto.read_text()); raw=a.br_go.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=m["ufs"]["GO"]["sha256"]:
        raise ValueError("Arquivo nacional de Goiás não corresponde ao manifesto")
    go=json.loads(a.go.read_text()); br=json.loads(gzip.decompress(raw))
    r=comparar(go,br,m)
    if a.saida: a.saida.write_text(json.dumps(r,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps({k:len(v) if isinstance(v,list) else v for k,v in r.items()},ensure_ascii=False,indent=2))

if __name__=="__main__": main()
