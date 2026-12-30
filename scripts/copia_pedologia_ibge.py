#!/usr/bin/env python3
"""Cópia de visualização do mapa de solos IBGE BDiA/MRN, 1:250.000, edição 2026."""
import datetime as dt
import gzip
import hashlib
import json
import math
from pathlib import Path
import tempfile
import zipfile
from copia_camadas_base import require, derived_color, polygon_part, text

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"brasil/pedologia_ibge"
URL="https://geoftp.ibge.gov.br/informacoes_ambientais/pedologia/vetores/escala_250_mil/versao_2026/pedo_area.zip"
VERSION="2026"
TOL=.0007

def national_member(names):
    shp=[n for n in names if n.lower().endswith(".shp")]
    national=[n for n in shp if "brasil" in Path(n).stem.lower() and "pedo" in Path(n).stem.lower()]
    require(len(national)==1 or len(shp)==1, "não foi possível identificar inequivocamente a camada nacional")
    return national[0] if national else shp[0]

def main():
    import requests
    import fiona
    from pyproj import CRS, Transformer
    from shapely.geometry import shape, mapping
    from shapely.ops import transform
    from shapely.strtree import STRtree
    OUT.mkdir(parents=True,exist_ok=True)
    mp=OUT/"manifest.json"
    old=json.loads(mp.read_text()) if mp.exists() else {}
    if old.get("versao")==VERSION and len(old.get("estados",{}))==27 and all((OUT/m["arquivo"]).is_file() for m in old["estados"].values()):
        print("Edição oficial já armazenada; não baixar novamente.")
        return
    states={f["properties"]["uf"]:shape(f["geometry"]).buffer(0) for f in json.loads((ROOT/"brasil/dados/ufs.json").read_text())["features"]}
    require(len(states)==27 and "GO" in states,"limites estaduais inválidos")
    ufs=list(states); shapes=list(states.values()); tree=STRtree(shapes)
    results={u:0 for u in ufs}
    with tempfile.TemporaryDirectory() as tmp:
        archive=Path(tmp)/"pedo_area.zip"
        with requests.get(URL,stream=True,timeout=(15,90),headers={"User-Agent":"UnificaGeo/1.0"}) as r:
            r.raise_for_status()
            size=0
            digest=hashlib.sha256()
            with archive.open("wb") as dst:
                for b in r.iter_content(1024*1024):
                    if not b: continue
                    size+=len(b)
                    require(size<=850*1024*1024,"arquivo maior que o limite previsto")
                    dst.write(b);digest.update(b)
            if r.headers.get("Content-Length") and not r.headers.get("Content-Encoding"):
                require(size==int(r.headers["Content-Length"]),"download incompleto")
        with zipfile.ZipFile(archive) as z:
            require(sum(x.file_size for x in z.infolist())<8*1024**3,"ZIP excessivo")
            member=national_member(z.namelist())
            require(z.testzip() is None,"ZIP corrompido")
        print("Arquivo oficial:",size,"bytes; camada:",member,flush=True)
        with fiona.open(f"zip://{archive}!{member}") as src:
            names={k.lower():k for k in src.schema["properties"]}
            require("id1" in names and "legenda" in names,"atributos oficiais não reconhecidos")
            require(bool(src.crs),"SRC ausente")
            tf=Transformer.from_crs(CRS.from_user_input(src.crs),CRS.from_epsg(4326),always_xy=True)
            seen=set(); expected=len(src); n=0; outside=0
            for f in src:
                n+=1
                require(bool(f.geometry),"feição sem geometria")
                p=dict(f.properties);i=p[names["id1"]]
                require(i is not None and i not in seen,"identificador ausente ou duplicado")
                seen.add(i)
                g=transform(tf.transform,shape(f.geometry))
                require(not g.is_empty and all(math.isfinite(v) for v in g.bounds) and -76<=g.bounds[0]<=g.bounds[2]<=-26 and -36<=g.bounds[1]<=g.bounds[3]<=7,"geometria fora do Brasil")
                if not g.is_valid:g=g.buffer(0)
                g=polygon_part(g)
                require(g is not None and not g.is_empty,"polígono inválido")
                cls=text(p[names["legenda"]])
                require(bool(cls),"classe de solo ausente")
                props={"classe":cls,"cor":derived_color(cls),"cor_oficial":False}
                for field in ("cod_simbol","nom_unidad","ordem","subordem","grande_gru","textura","relevo","erosao","val_ncompo"):
                    if field in names: props[field]=text(p[names[field]])
                hit=False
                for j in tree.query(g,predicate="intersects"):
                    clipped=polygon_part(g.intersection(shapes[j]))
                    if clipped is None or clipped.is_empty:continue
                    simplified=clipped.simplify(TOL,preserve_topology=True)
                    require(not simplified.is_empty and simplified.is_valid,"recorte inválido")
                    with (Path(tmp)/(ufs[j]+".jsonl")).open("a",encoding="utf-8") as part:
                        part.write(json.dumps({"type":"Feature","geometry":mapping(simplified),"properties":props},ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n")
                    results[ufs[j]]+=1
                    hit=True
                outside+=not hit
            require(n==expected==len(seen) and n>1000,"leitura integral não confirmada")
            require(outside/n<.02,"excesso de feições fora dos limites")
        print("Feições lidas:",n,"sem interseção estadual:",outside,flush=True)
        entries={}; files={}; total=0
        for u,count in results.items():
            require(count>0,f"UF sem feições: {u}")
            lines=(Path(tmp)/(u+".jsonl")).read_bytes().splitlines()
            require(len(lines)==count,"contagem do recorte divergente")
            raw=b'{"type":"FeatureCollection","features":['+b",".join(lines)+b"]}"
            del lines
            h=hashlib.sha256(raw).hexdigest()
            name=f"{u}-{h[:16]}.json.gz"; data=gzip.compress(raw,6,mtime=0)
            require(len(data)<12*1024**2,f"UF acima do limite: {u}")
            total+=len(data)
            files[name]=data
            entries[u]={"arquivo":name,"sha256":h,"feicoes":count,"data":dt.date.today().isoformat(),"fonte":URL,"fonte_nome":"IBGE · BDiA/MRN 2026","escala":"1:250.000","tipo":"polygon","cores_oficiais":False,"simplificacao_graus":TOL}
        require(total<100*1024**2,"espelho nacional acima do limite de publicação")
        for name,b in files.items():(OUT/name).write_bytes(b)
        mp.write_text(json.dumps({"schema":1,"versao":VERSION,"fonte":URL,"sha256_zip":digest.hexdigest(),"feicoes_fonte":n,"estados":entries},ensure_ascii=False,indent=1))
        for m in old.get("estados",{}).values():
            if m["arquivo"] not in files:(OUT/m["arquivo"]).unlink(missing_ok=True)
        print("Conferidas 27 UFs, tamanho comprimido:",total,flush=True)

if __name__=="__main__":main()
