#!/usr/bin/env python3
"""Espelho estadual de fontes públicas. Publica apenas recortes conferidos por IDs e contagem."""
import datetime as dt
import gzip
import hashlib
import json
import math
import os
import time
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "brasil/camadas_base"
B = "https://geoportal.sgb.gov.br/server/rest/services/"
LAYERS = {
    "lito": ("geologia/litoestratigrafia_1000000", "1:1.000.000", "polygon"),
    "lito250": ("geologia/litoestratigrafia_250000", "1:250.000", "polygon"),
    "solos": ("pronasolos/IBGE_solos_250k", "1:250.000", "polygon"),
    "ocor": ("geologia/ocorrencias", "", "point"),
    "furos": ("geologia/furos_sondagem", "", "point"),
    "geocron": ("geologia/geocronologia", "", "point"),
    "hidromin": ("hidrologia/fontes_hidrominerais", "", "point"),
}
HEADERS = {"User-Agent": "UnificaGeo/1.0 (+https://minerago.github.io/brasil/)"}
DAY = dt.date.today().isoformat()
def require(ok, msg):
    if not ok:
        raise ValueError(msg)

def request(url, params, deadline, query=False):
    import requests
    for attempt in range(2):
        require(time.monotonic() < deadline, "prazo de consulta esgotado")
        try:
            r = (requests.post(url, data=params, headers=HEADERS, timeout=(8, 35)) if query
                 else requests.get(url, params=params, headers=HEADERS, timeout=(8, 25)))
            r.raise_for_status()
            d = r.json()
            require(isinstance(d, dict) and not d.get("error"), str(d.get("error", "resposta inválida"))[:220])
            return d
        except (requests.RequestException, ValueError):
            if attempt:
                raise
            time.sleep(2)

def ids_response(ids, count):
    require(isinstance(ids, list) and all(type(i) is int for i in ids), "IDs ausentes ou inválidos")
    require(type(count) is int and count == len(ids) == len(set(ids)), "contagem/IDs divergentes")
    return sorted(ids)

def validate_batch(d, ids, oid):
    require(not d.get("exceededTransferLimit"), "lote truncado")
    fs = d.get("features")
    require(isinstance(fs, list), "lote sem feições")
    got = [f.get("properties", {}).get(oid, f.get("id")) for f in fs]
    require(len(got) == len(ids) and set(got) == set(ids), "lote incompleto ou duplicado")
    return fs

def text(v):
    return " ".join(str(v or "").split())[:240]

def color(v):
    return "#%02x%02x%02x" % tuple(v[:3]) if isinstance(v, list) and len(v) >= 3 and all(type(x) is int and 0 <= x <= 255 for x in v[:3]) else None

def derived_color(label):
    h = hashlib.sha256(label.encode()).digest()
    return "#%02x%02x%02x" % tuple(75 + n % 150 for n in h[:3])

def classify(p, renderer, names, kind):
    get = lambda n: text(p.get(names.get(n, "")))
    fields = [renderer.get("field"+str(i)) for i in (1,2,3) if renderer.get("field"+str(i))]
    value = (renderer.get("fieldDelimiter") or ", ").join(str(p.get(f, "")) for f in fields)
    info = next((x for x in renderer.get("uniqueValueInfos", []) if str(x.get("value")) == value), {})
    name = text(info.get("label")) or " — ".join(x for x in (get("SIGLA"), get("NOME")) if x)
    name = name or value or next((get(k) for k in ("CLASSE","ORDEM","TOPONIMIA","PROJETO","CIDADE","SUBSTANCIA") if get(k)), "Sem classe informada")
    official = color((info.get("symbol") or renderer.get("symbol") or {}).get("color"))
    props = {"classe": name, "cor": official or derived_color(name), "cor_oficial": bool(official)}
    for k in ("SIGLA","NOME","LITOTIPOS","ERA_MAX","ERA_MIN","CLASSE","ORDEM","SUBORDEM","TOPONIMIA","SUBSTANCIA","SUBSTANCIAS","PROJETO","CIDADE","METODO","IDADE","PROFUNDIDADE"):
        v = get(k)
        if v:
            props[k] = v
    return props

def polygon_part(g):
    from shapely.ops import unary_union
    if g.geom_type in ("Polygon", "MultiPolygon"):
        return g
    if g.geom_type == "GeometryCollection":
        return unary_union([x for x in g.geoms if x.geom_type in ("Polygon","MultiPolygon")])
    return None

def download(key, uf, boundary, deadline):
    import requests
    from shapely.geometry import shape, mapping
    svc, scale, kind = LAYERS[key]
    url = B + svc + "/MapServer/0"
    m = request(url, {"f":"json"}, deadline)
    require(m.get("geometryType") == ("esriGeometryPolygon" if kind=="polygon" else "esriGeometryPoint"), "tipo de geometria inesperado")
    fields = m.get("fields", [])
    names = {f["name"].upper(): f["name"] for f in fields}
    oid = m.get("objectIdField") or next((f["name"] for f in fields if f.get("type")=="esriFieldTypeOID"), None)
    require(oid in names.values(), "campo identificador ausente")
    renderer = (m.get("drawingInfo") or {}).get("renderer") or {}
    selected = {oid} | {n for u,n in names.items() if u in ("SIGLA","NOME","LITOTIPOS","ERA_MAX","ERA_MIN","CLASSE","ORDEM","SUBORDEM","TOPONIMIA","SUBSTANCIA","SUBSTANCIAS","PROJETO","CIDADE","METODO","IDADE","PROFUNDIDADE")}
    selected |= {renderer.get("field"+str(i)) for i in (1,2,3) if renderer.get("field"+str(i)) in names.values()}
    q = {"where":"1=1","geometry":",".join(map(str,boundary.bounds)),"geometryType":"esriGeometryEnvelope","inSR":"4326","spatialRel":"esriSpatialRelIntersects","f":"json"}
    endpoint = url+"/query"
    ids = ids_response(request(endpoint,{**q,"returnIdsOnly":"true"},deadline,True).get("objectIds"),
                       request(endpoint,{**q,"returnCountOnly":"true"},deadline,True).get("count"))
    def batch(block):
        try:
            p = {"objectIds":",".join(map(str,block)),"outFields":",".join(sorted(selected)),"returnGeometry":"true","outSR":"4326","f":"geojson"}
            if kind=="polygon":
                p.update(maxAllowableOffset="0.0005",geometryPrecision="5")
            return validate_batch(request(endpoint,p,deadline,True),block,oid)
        except (ValueError,requests.RequestException):
            if len(block)<=1 or time.monotonic()>=deadline:
                raise
            mid=len(block)//2
            return batch(block[:mid])+batch(block[mid:])
    features=[]
    step=min(100 if kind=="polygon" else 500, int(m.get("maxRecordCount") or 100))
    for i in range(0,len(ids),step):
        for f in batch(ids[i:i+step]):
            require(bool(f.get("geometry")), "feição sem geometria")
            g=shape(f["geometry"])
            require(not g.is_empty and all(math.isfinite(v) for v in g.bounds) and -76 <= g.bounds[0] <= g.bounds[2] <= -26 and -36 <= g.bounds[1] <= g.bounds[3] <= 7, "geometria fora do Brasil")
            require(g.geom_type in (("Polygon","MultiPolygon") if kind=="polygon" else ("Point",)), "geometria inválida")
            if kind=="polygon":
                if not g.is_valid: g=g.buffer(0)
                require(not g.is_empty,"polígono inválido")
                g=polygon_part(g.intersection(boundary))
                if g is None or g.is_empty: continue
                g=g.simplify(.0003,preserve_topology=True)
                require(not g.is_empty and g.is_valid,"recorte inválido")
            elif not boundary.covers(g): continue
            p=f.get("properties") or {}
            features.append({"type":"Feature","geometry":mapping(g),"properties":classify(p,renderer,names,kind)})
    # A contagem inicial valida a recuperação do retângulo; o recorte pode ter menos feições.
    # Uma cópia vazia confirmada NÃO substitui uma cópia anterior não vazia automaticamente.
    data={"type":"FeatureCollection","features":features}
    raw=json.dumps(data,ensure_ascii=False,separators=(",",":"),allow_nan=False).encode()
    zipped=gzip.compress(raw,6,mtime=0)
    require(len(zipped)<=12*1024*1024,"recorte excede 12 MiB; não publicado")
    sha=hashlib.sha256(raw).hexdigest()
    path=f"{key}/{uf}-{sha[:16]}.json.gz"
    meta={"arquivo":path,"sha256":sha,"feicoes":len(features),"ids_fonte":len(ids),"data":DAY,"fonte":url,"escala":scale,"tipo":kind,"simplificacao_graus":0.0005 if kind=="polygon" else 0,"cores_oficiais":all(f["properties"]["cor_oficial"] for f in features)}
    return meta,zipped

OGC = {
    "lito":"geologia/litoestratigrafia/1000000",
    "lito250":"geologia/litoestratigrafia/250000",
    "ocor":"geologia/recursos-minerais",
    "geocron":"geologia/geocronologia",
}

def ogc_pages(endpoint, bbox, deadline):
    """Exige o total do recorte e IDs distintos; nunca interpreta uma página como a coleção."""
    import urllib.parse
    params={"f":"json","bbox":",".join(map(str,bbox)),"limit":100,"offset":0}
    seen=set(); expected=None
    while True:
        d=request(endpoint,params,deadline)
        fs=d.get("features"); n=d.get("numberMatched")
        require(type(n) is int and n>=0 and isinstance(fs,list),"OGC sem contagem ou feições")
        if expected is None: expected=n
        require(n==expected and d.get("numberReturned",len(fs))==len(fs),"OGC contagem divergente")
        for f in fs:
            fid=f.get("id", (f.get("properties") or {}).get("id"))
            require(fid is not None and str(fid) not in seen,"OGC ID duplicado/ausente")
            seen.add(str(fid))
            yield f
        require(len(seen)<=expected,"OGC contagem excedida")
        if len(seen)==expected: break
        require(bool(fs),"OGC página vazia antes do final")
        params["offset"]=len(seen)

def download_ogc(key,uf,boundary,deadline):
    from shapely.geometry import shape,mapping
    svc,scale,kind=LAYERS[key]
    url="https://geoservicos.sgb.gov.br/ogcapi/collections/"+OGC[key]+"/items"
    features=[]; n=0
    for f in ogc_pages(url,boundary.bounds,deadline):
        n+=1
        p=f.get("properties") or {}
        names={k.upper():k for k in p}
        if kind=="polygon":
            require(str(p.get(names.get("ESCALA")))==scale,"OGC escala diferente ou ausente")
        require(bool(f.get("geometry")),"OGC geometria ausente")
        g=shape(f["geometry"])
        require(not g.is_empty and all(math.isfinite(v) for v in g.bounds) and -76<=g.bounds[0]<=g.bounds[2]<=-26 and -36<=g.bounds[1]<=g.bounds[3]<=7,"OGC coordenadas inválidas")
        require(g.geom_type in (("Polygon","MultiPolygon") if kind=="polygon" else ("Point",)),"OGC tipo de geometria inesperado")
        if kind=="polygon":
            if not g.is_valid:g=g.buffer(0)
            require(not g.is_empty,"OGC polígono inválido")
            g=polygon_part(g.intersection(boundary))
            if g is None or g.is_empty:continue
            g=g.simplify(.0005,preserve_topology=True)
            require(g.is_valid and not g.is_empty,"OGC recorte inválido")
        elif not boundary.covers(g):continue
        props=classify(p,{},names,kind)
        for k in ("MAPA","LEGENDA","MUNICIPIO","STATUS_ECONOMICO","IMPORTANCIA"):
            v=text(p.get(names.get(k)))
            if v:props[k]=v
        features.append({"type":"Feature","geometry":mapping(g),"properties":props})
    raw=json.dumps({"type":"FeatureCollection","features":features},ensure_ascii=False,separators=(",",":"),allow_nan=False).encode()
    zipped=gzip.compress(raw,6,mtime=0);require(len(zipped)<=12*1024*1024,"OGC recorte grande demais")
    sha=hashlib.sha256(raw).hexdigest()
    label="SGB · GeoServiços OGC"
    if key=="lito":label+=" (edição não declarada)"
    return {"arquivo":f"{key}/{uf}-{sha[:16]}.json.gz","sha256":sha,"feicoes":len(features),"ids_fonte":n,"data":DAY,"fonte":url,"fonte_nome":label,"escala":scale,"tipo":kind,"simplificacao_graus":.0005 if kind=="polygon" else 0,"cores_oficiais":False},zipped

def main():
    from shapely.geometry import shape
    OUT.mkdir(parents=True,exist_ok=True)
    mp=OUT/"manifest.json"
    man=json.loads(mp.read_text()) if mp.exists() else {"schema":1,"camadas":{}}
    require(man.get("schema")==1,"manifesto inválido")
    states={f["properties"]["uf"]:shape(f["geometry"]).buffer(0) for f in json.loads((ROOT/"brasil/dados/ufs.json").read_text())["features"]}
    require("GO" in states and len(states)==27,"limites estaduais incompletos")
    # GO prioritário na primeira execução; os demais giram pelo registro da última tentativa.
    attempted=man.setdefault("tentativas",{})
    start=time.monotonic()
    ok=0
    for key in (sys.argv[1:] or list(LAYERS)):
        entries=man["camadas"].setdefault(key,{})
        attempts=attempted.setdefault(key,{})
        candidates=sorted(states,key=lambda u:(attempts.get(u,""),u!="GO",u))
        if os.environ.get("PRIORIDADE_GO")=="1" and "GO" not in entries:
            candidates=["GO"]+[u for u in candidates if u!="GO"]
        for uf in candidates[:3]:
            if time.monotonic()-start>32*60: break
            if uf in entries and (dt.date.today()-dt.date.fromisoformat(entries[uf]["data"])).days<7: continue
            attempts[uf]=DAY
            try:
                try:
                    meta,raw=download(key,uf,states[uf],time.monotonic()+180)
                except Exception as err:
                    if key not in OGC:raise
                    print(key,uf,"ArcGIS indisponível; tentando GeoServiços OGC:",str(err)[:140],flush=True)
                    meta,raw=download_ogc(key,uf,states[uf],time.monotonic()+180)
                old=entries.get(uf)
                require(not old or not old["feicoes"] or meta["feicoes"]>=old["feicoes"]*.75,"redução superior a 25%; revisão necessária")
                dest=OUT/meta["arquivo"]
                if meta["feicoes"]:
                    dest.parent.mkdir(parents=True,exist_ok=True)
                    dest.write_bytes(raw)
                else:
                    meta["arquivo"]=None
                entries[uf]=meta
                if old and old.get("arquivo") and old["arquivo"]!=meta["arquivo"]:
                    (OUT/old["arquivo"]).unlink(missing_ok=True)
                print(key,uf,"OK",meta["feicoes"],flush=True)
                ok+=1
            except Exception as e:
                print(key,uf,"SEM ATUALIZAÇÃO:",str(e)[:240],flush=True)
    man["execucao"]=DAY
    mp.write_text(json.dumps(man,ensure_ascii=False,indent=1))
    print("Recortes conferidos:",ok,flush=True)
    if not ok:
        print("::warning::Nenhum recorte novo conferido; cópias anteriores preservadas.")

if __name__=="__main__":
    main()
