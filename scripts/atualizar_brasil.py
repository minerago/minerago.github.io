#!/usr/bin/env python3
"""SIGMINE nacional. Publica somente um conjunto completo, validado e versionado."""
import argparse, collections, contextlib, datetime as dt, gzip, hashlib, json, math, os, re, shutil, tempfile, time, zipfile
from pathlib import Path
from zoneinfo import ZoneInfo

import requests
import shapefile
from shapely.geometry import shape, mapping, Polygon
from shapely import prepare
from shapely.strtree import STRtree
from shapely.validation import make_valid
from geometria import serializar
from processos import consolidar
from seguranca import BaseInsegura, numero_canonico, verificar_data, verificar_quantidade

ROOT = Path(__file__).resolve().parents[1]
UFS = dict(zip("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(),
 "Acre|Alagoas|Amapá|Amazonas|Bahia|Ceará|Distrito Federal|Espírito Santo|Goiás|Maranhão|Mato Grosso|Mato Grosso do Sul|Minas Gerais|Pará|Paraíba|Paraná|Pernambuco|Piauí|Rio de Janeiro|Rio Grande do Norte|Rio Grande do Sul|Rondônia|Roraima|Santa Catarina|São Paulo|Sergipe|Tocantins".split("|")))
UF_CODES = dict(zip("11 12 13 14 15 16 17 21 22 23 24 25 26 27 28 29 31 32 33 35 41 42 43 50 51 52 53".split(),
 "RO AC AM RR PA AP TO MA PI CE RN PB PE AL SE BA MG ES RJ SP PR SC RS MS MT GO DF".split()))
ANM = ["https://dadosabertos.anm.gov.br/SIGMINE/PROCESSOS_MINERARIOS/BRASIL.zip",
       "https://app.anm.gov.br/dadosabertos/SIGMINE/PROCESSOS_MINERARIOS/BRASIL.zip"]
IBGE = "https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_municipais/municipio_2024/Brasil/"
TOL = .0003
LIMIT = 750 * 1024**2

def download(url, target, maxbytes=700*1024**2):
    print("Baixando", url, flush=True)
    with requests.get(url, stream=True, timeout=(35,180), headers={"User-Agent":"MineraBR/dados-publicos"}) as r:
        r.raise_for_status()
        size=0
        with open(target,"wb") as f:
            for block in r.iter_content(1024**2):
                size+=len(block)
                if size>maxbytes: raise BaseInsegura("Download acima do limite de segurança.")
                f.write(block)
    if not zipfile.is_zipfile(target): raise BaseInsegura("Resposta não é ZIP.")
    return target

@contextlib.contextmanager
def shp_reader(path, tmp):
    """Extrai apenas os componentes necessários; limita tamanho descompactado."""
    with zipfile.ZipFile(path) as z:
        if sum(x.file_size for x in z.infolist()) > 3*1024**3: raise BaseInsegura("ZIP descompactado excessivo")
        names={}
        for x in z.infolist():
            ext=Path(x.filename).suffix.lower()
            if ext in (".shp",".shx",".dbf",".cpg"):
                if ext in names: raise BaseInsegura("Componentes duplicados no ZIP")
                names[ext]=x
        if not {".shp",".shx",".dbf"}<=names.keys(): raise BaseInsegura("ZIP sem SHP/SHX/DBF")
        if len({Path(names[x].filename).stem.lower() for x in (".shp",".shx",".dbf")})!=1: raise BaseInsegura("Componentes incompatíveis")
        date=dt.date(*max(names[e].date_time for e in (".shp",".dbf"))[:3]).isoformat()
        enc=z.read(names[".cpg"]).decode("utf-8-sig").strip() if ".cpg" in names else "latin1"
        enc={"65001":"utf-8","1252":"cp1252","UTF8":"utf-8"}.get(enc,enc)
        with tempfile.TemporaryDirectory(dir=tmp) as d:
            for ext in (".shp",".shx",".dbf"):
                with z.open(names[ext]) as src, open(Path(d)/("mapa"+ext),"wb") as dst: shutil.copyfileobj(src,dst,1024**2)
            with shapefile.Reader(str(Path(d)/"mapa.shp"),encoding=enc) as r:
                if not r.numRecords or r.numRecords!=r.numShapes: raise BaseInsegura("Contagem SHP/DBF incompatível")
                if r.shapeType not in (5,15,25): raise BaseInsegura("Geometria não poligonal")
                yield r,date

def geo(g,tol=TOL):
    return serializar(g,tol)

def geom(rec):
    # GeoInterface respeita os anéis interiores do formato SHP.
    g=shape(rec.__geo_interface__)
    if g.is_empty or g.geom_type not in ("Polygon","MultiPolygon"): raise BaseInsegura("Polígono vazio/incompatível")
    if not all(math.isfinite(x) for x in g.bounds): raise BaseInsegura("Coordenadas inválidas")
    return g

def validar_poligonal_anm(g, p):
    # Anomalias isoladas na fonte não devem virar polígonos falsos no mapa.
    if g.is_empty or g.geom_type not in ("Polygon","MultiPolygon"):
        p["_geo_alerta"]="geometria_vazia_ou_incompativel"
        return Polygon()
    x1,y1,x2,y2=g.bounds
    if not all(math.isfinite(x) for x in g.bounds) or not (-81<=x1<=x2<=-25 and -40<=y1<=y2<=9):
        p["_geo_alerta"]="geometria_fora_envelope_brasileiro"
        p["_geo_bounds"]=[x if math.isfinite(x) else None for x in g.bounds]
        return Polygon()
    return g

def uf_value(value):
    return set(re.findall(r"(?<![A-Z])[A-Z]{2}(?![A-Z])",str(value or "").upper())) & UFS.keys()

def load_anm(path,tmp,previous,expected=set(UFS)):
    groups=collections.defaultdict(list)
    info={}; anomalias=0
    with shp_reader(path,tmp) as (r,date):
        verificar_data(date, {"meta":{"atualizado":previous["base_anm"]}} if previous else None)
        fields={x[0].upper() for x in r.fields[1:]}
        if not {"ANO","FASE","AREA_HA","NOME","SUBS","USO","ULT_EVENTO","UF"}<=fields or not {"PROCESSO","DSPROCESSO"}&fields: raise BaseInsegura("Campos essenciais ANM ausentes")
        n=r.numRecords
        verificar_quantidade("registros espaciais",n,previous.get("poligonos") if previous else None)
        for rec in r.iterShapeRecords():
            p={k.upper():v for k,v in rec.record.as_dict().items()}
            ids={numero_canonico(p[k]) for k in ("PROCESSO","DSPROCESSO") if p.get(k)}
            if len(ids)!=1: raise BaseInsegura("Número do processo ausente ou divergente")
            pid=ids.pop()
            if int(p["ANO"] or 0)!=int(pid[-4:]): raise BaseInsegura("Ano divergente "+pid)
            if rec.shape.shapeType==0:
                g=Polygon()
            else:
                g=shape(rec.shape.__geo_interface__)
            g=validar_poligonal_anm(g,p)
            if "_geo_alerta" in p:
                anomalias+=1
                if anomalias<=20:print("Geometria isolada:",pid,p["_geo_alerta"],p.get("_geo_bounds"),flush=True)
            groups[pid].append((p,g))
            info.setdefault(pid,set()).update(uf_value(p["UF"]))
    print("Registros espaciais:",n,"; anomalias geométricas:",anomalias,flush=True)
    if anomalias>max(3,min(1000,n*.005)):raise BaseInsegura("Volume anormal de geometrias suspeitas; conferir fonte")
    if sum(map(len,groups.values()))!=n: raise BaseInsegura("Leitura parcial")
    if not expected<=set().union(*info.values()): raise BaseInsegura("UFs ausentes na fonte nacional")
    verificar_quantidade("processos únicos",len(groups),previous.get("total") if previous else None)
    return groups,info,date,n

def load_municipios(path,tmp):
    geometries=[]; attrs=[]
    with shp_reader(path,tmp) as (r,_):
        for rec in r.iterShapeRecords():
            p={k.upper():v for k,v in rec.record.as_dict().items()}
            code=str(p["CD_MUN"]); uf=UF_CODES.get(code[:2])
            if uf not in UFS: raise BaseInsegura("Código IBGE inválido")
            g=geom(rec.shape)
            # Reparo somente quando necessário; sem simplificar para cruzamento.
            if not g.is_valid:g=make_valid(g)
            if not g.is_empty: geometries.append(g);attrs.append((str(p["NM_MUN"]),uf,code))
    if len(attrs)<5500 or {x[1] for x in attrs}!=set(UFS):raise BaseInsegura("Malha municipal incompleta")
    return geometries,attrs

def load_uf(path,tmp):
    features=[]
    with shp_reader(path,tmp) as (r,_):
        for rec in r.iterShapeRecords():
            p={k.upper():v for k,v in rec.record.as_dict().items()}
            uf=p.get("SIGLA_UF") or UF_CODES.get(str(p.get("CD_UF")))
            if uf not in UFS:raise BaseInsegura("UF inválida na malha")
            g=geom(rec.shape)
            features.append({"type":"Feature","properties":{"uf":uf,"nome":UFS[uf]},"geometry":geo(g,.008)})
    if len(features)!=27 or {f["properties"]["uf"] for f in features}!=set(UFS):raise BaseInsegura("Malha UF incompleta")
    return {"type":"FeatureCollection","features":features}

def build(groups,info,mgeos,mattrs,uf_features,expected=set(UFS)):
    for mg in mgeos:prepare(mg)
    tree=STRtree(mgeos); buckets={uf:[] for uf in expected}; idx=[]; missing=0; ambiguous=0
    for count,pid in enumerate(sorted(groups),1):
        if count%25000==0:print("Consolidação nacional:",count,"/",len(groups),flush=True)
        parts=groups[pid]; cns=consolidar(parts); g=cns["geometry"]
        if not g.is_empty and g.geom_type not in ("Polygon","MultiPolygon"):raise BaseInsegura("Consolidação sem polígono "+pid)
        found=[]
        for i in tree.query(g):
            mg=mgeos[i]
            a=g.area if mg.covers(g) else (mg.intersection(g).area if mg.intersects(g) else 0)
            if a>0:found.append((a,mattrs[i]))
        found.sort(key=lambda x:-x[0])
        reported=info[pid]&expected
        # Acrescenta UF espacial somente em sobreposição material; UF declarada é mantida.
        spatial={m[1] for a,m in found if a>=max(1e-10,g.area*.001)}&expected
        ufs=sorted(reported|spatial)
        # Sem UF: mantém no índice nacional, nunca atribui um estado arbitrário.
        mun=[f"{m[0]} ({m[1]})" for _,m in found if m[1] in ufs]
        mun=list(dict.fromkeys(mun))
        if not mun:missing+=1
        alerts=list(cns["alertas"])
        anomalies=[{"motivo":p["_geo_alerta"],"limites":p.get("_geo_bounds")} for p,_ in parts if "_geo_alerta" in p]
        if anomalies:alerts.extend(a["motivo"] for a in anomalies)
        if not ufs:alerts.append("uf_nao_identificada")
        if not reported or spatial-reported:alerts.append("uf_cruzamento_geografico")
        if not mun:alerts.append("municipio_nao_identificado")
        if cns["area"] is None:ambiguous+=1
        pt=g.representative_point()
        props={"p":pid,"ano":int(pid[-4:]),"fase":cns["fase"],**cns["campos"],"area":cns["area"],"uf":ufs,"uf_sigmine":sorted(reported),"mun":mun,"c":None if pt.is_empty else [round(pt.x,5),round(pt.y,5)],"n":cns["n"]}
        if anomalies:props["anomalias_geometria"]=anomalies
        if len(cns["fases"])>1:props["fases_sigmine"]=cns["fases"]
        if alerts:props["alertas_dados"]=sorted(set(alerts))
        disp=cns["disponibilidade"]
        if disp is not None:props["disponibilidade"]={**{k:v for k,v in disp.items() if k!="geometry"},"geometry":None if disp["geometry"].is_empty else geo(disp["geometry"])}
        f={"type":"Feature","properties":props,"geometry":None if g.is_empty else geo(g)}
        idx.append([pid,ufs] if ufs else [pid,ufs,f])
        for uf in ufs:buckets[uf].append(f)
    if len(idx)!=len(groups) or any(not b for b in buckets.values()) or sum(not row[1] for row in idx)>max(3,min(1000,len(idx)*.005)):raise BaseInsegura("Cobertura incompleta")
    return buckets,idx,missing,ambiguous

def dump(path,data,compress=False):
    contents=json.dumps(data,ensure_ascii=False,separators=(",",":"),allow_nan=False).encode()
    if compress:contents=gzip.compress(contents,compresslevel=6,mtime=0)
    path.write_bytes(contents)
    return {"sha256":hashlib.sha256(contents).hexdigest(),"bytes":len(contents)}

NOVIDADES_DIAS = 30
NOVIDADES_MAX_ITENS = 40000

def resumo_processos(buckets):
    """Mapa processo -> atributos usados nas novidades (um registro por processo, todas as UFs)."""
    out = {}
    for uf, items in buckets.items():
        for f in items:
            p = f["properties"]
            r = out.get(p["p"])
            if r is None:
                out[p["p"]] = {"uf": sorted(p.get("uf") or [uf]), "f": p.get("fase"), "s": p.get("subs"), "ti": p.get("tit"),
                               "m": (p.get("mun") or [])[:3], "e": p.get("ev"), "a": p.get("area")}
    return out

def comparar_processos(antes, depois):
    """Lista do que mudou entre duas bases: novo, saiu, fase, titular, evento."""
    itens = []
    for pid, d in depois.items():
        a = antes.get(pid)
        base = {"p": pid, "uf": d["uf"], "f": d["f"], "s": d["s"], "ti": d["ti"], "m": d["m"], "e": d["e"]}
        if a is None:
            itens.append({"t": "novo", **base})
            continue
        if a["f"] != d["f"]:
            itens.append({"t": "fase", "fa": a["f"], **base})
        elif a["e"] != d["e"] and d["e"]:
            itens.append({"t": "evento", "ea": a["e"], **base})
        if (a["ti"] or "") != (d["ti"] or ""):
            itens.append({"t": "titular", "ta": a["ti"], **base})
    for pid, a in antes.items():
        if pid not in depois:
            itens.append({"t": "saiu", "p": pid, "uf": a["uf"], "f": a["f"], "s": a["s"], "ti": a["ti"], "m": a["m"], "e": a["e"]})
    ordem = {"novo": 0, "fase": 1, "titular": 2, "evento": 3, "saiu": 4}
    itens.sort(key=lambda x: (ordem[x["t"]], x["uf"][0] if x["uf"] else "ZZ", x["p"]))
    return itens

def historico_novidades(out, buckets, date, prev_date):
    """Compara com os arquivos ainda publicados e devolve o histórico dos últimos dias (ou None)."""
    antigo = {}
    for uf in UFS:
        f = out / f"{uf}.json.gz"
        if not f.exists():
            return None
        data = json.loads(gzip.decompress(f.read_bytes()))
        antigo.update({k: v for k, v in resumo_processos({uf: data["features"]}).items() if k not in antigo})
        del data
    itens = comparar_processos(antigo, resumo_processos(buckets))
    hist_file = out / "novidades.json.gz"
    dias = json.loads(gzip.decompress(hist_file.read_bytes()))["dias"] if hist_file.exists() else []
    # Arquivo de recuperação obtido do histórico público de 25/12; SHA do
    # original conferido contra o manifesto. Não substituir dia já existente.
    restauracao = ROOT / "scripts/recuperacao/novidades_2026-12-24.json.gz"
    if restauracao.exists():
        recuperado = json.loads(gzip.decompress(restauracao.read_bytes()))
        dr = recuperado["data"]
        if 0 <= (dt.date.fromisoformat(date)-dt.date.fromisoformat(dr)).days <= NOVIDADES_DIAS and not any(d["data"]==dr for d in dias):
            dias.append(recuperado)
            dias.sort(key=lambda d:d["data"],reverse=True)
    existente = next((d for d in dias if d["data"] == date), None)
    if existente is not None:
        # Repetir o mesmo arquivo não deve apagar o dia já registrado.
        if itens:
            chave = lambda i: json.dumps(i, sort_keys=True, ensure_ascii=False)
            vistos = {chave(i) for i in existente["itens"]}
            novos = []
            for i in itens:
                k = chave(i)
                if k not in vistos:
                    novos.append(i)
                    vistos.add(k)
            if novos:
                existente["itens"] = (existente["itens"] + novos)[:NOVIDADES_MAX_ITENS]
                # Se truncado, não se conhece a identidade das entradas omitidas.
                # Não fabricar uma contagem exata de mudanças.
                if existente.get("truncado"):
                    existente["total_minimo"] = True
                else:
                    cont = collections.Counter(existente["resumo"])
                    cont.update(i["t"] for i in novos)
                    existente["resumo"] = dict(cont)
                    existente["total"] += len(novos)
                existente["truncado"] = existente["total"] > NOVIDADES_MAX_ITENS or existente.get("truncado",False)
    elif prev_date != date or itens:
        contagem = collections.Counter(i["t"] for i in itens)
        dias.insert(0, {"data": date, "anterior": prev_date, "resumo": dict(contagem), "total": len(itens),
                       "truncado": len(itens) > NOVIDADES_MAX_ITENS, "itens": itens[:NOVIDADES_MAX_ITENS]})
    elif not dias:
        return None
    return {"schema": 1, "dias": dias[:NOVIDADES_DIAS]}

def publish(out,groups,info,date,n,mgeos,mattrs,uf_features,previous):
    buckets,idx,missing,ambiguous=build(groups,info,mgeos,mattrs,uf_features)
    if previous:
        old=json.loads(gzip.decompress((out/"indice.json.gz").read_bytes()))
        old_ids={row[0] for row in old};new_ids={row[0] for row in idx}
        if len(old_ids-new_ids)>.05*len(old_ids):raise BaseInsegura("Desaparecimento anormal de processos nacionais")
        for uf in UFS:verificar_quantidade("processos "+uf,len(buckets[uf]),previous["ufs"][uf]["total"])
    else:
        # Primeira base: Goiás já é validado pelo robô existente.
        go=json.loads((ROOT/"data/processos.json").read_text())["meta"]["total"]
        verificar_quantidade("processos de Goiás na primeira base nacional",len(buckets["GO"]),go)
        if len(idx)<100000:raise BaseInsegura("Volume nacional inesperado; revisão manual necessária")
    with tempfile.TemporaryDirectory(dir=out.parent) as d:
        d=Path(d)
        files={}
        for uf,items in buckets.items():
            name=f"{uf}.json.gz"
            files[uf]={"nome":UFS[uf],"total":len(items),"arquivo":name,**dump(d/name,{"type":"FeatureCollection","features":items},True)}
            print(uf,len(items),"processos",files[uf]["bytes"],"bytes",flush=True)
        index={**dump(d/"indice.json.gz",idx,True),"arquivo":"indice.json.gz"}
        mapa={**dump(d/"ufs.json",uf_features),"arquivo":"ufs.json"}
        novidades=None
        try:
            hist=historico_novidades(out,buckets,date,previous["base_anm"]) if previous else None
            if hist is None and (out/"novidades.json.gz").exists():
                hist=json.loads(gzip.decompress((out/"novidades.json.gz").read_bytes()))
            if hist:novidades={**dump(d/"novidades.json.gz",hist,True),"arquivo":"novidades.json.gz"}
        except Exception as e:
            print("Novidades não geradas:",e,flush=True)
        manifest={"schema":1,"fonte":"ANM/SIGMINE","base_anm":date,"execucao":dt.datetime.now(ZoneInfo("America/Sao_Paulo")).isoformat(timespec="seconds"),"total":len(idx),"poligonos":n,"areas_indeterminadas":ambiguous,"sem_municipio":missing,"sem_uf":sum(not row[1] for row in idx),"multiplas_ufs":sum(len(row[1])>1 for row in idx),"anomalias_geometria":sum(any("_geo_alerta" in p for p,_ in parts) for parts in groups.values()),"malha_ibge":2024,"ufs":files,"indice":index,"mapa":mapa,**({"novidades":novidades} if novidades else {})}
        try:
            from conferir_go_brasil import comparar
            go=json.loads((ROOT/"data/processos.json").read_text())
            comparacao=comparar(go,{"features":buckets["GO"]},manifest)
            manifest["comparacao_go_brasil"]={**dump(d/"comparacao_go_brasil.json",comparacao),"arquivo":"comparacao_go_brasil.json"}
        except Exception as e:
            print("Comparação GO x Brasil indisponível:", str(e), flush=True)
        dump(d/"manifest.json",manifest)
        if sum(x.stat().st_size for x in d.iterdir())>LIMIT:raise BaseInsegura("Dados excedem orçamento da hospedagem")
        out.mkdir(parents=True,exist_ok=True)
        # Manifesto por último; workflow só faz commit se todas as etapas terminarem.
        for f in d.iterdir():
            if f.name!="manifest.json":os.replace(f,out/f.name)
        os.replace(d/"manifest.json",out/"manifest.json")
    print("BRASIL OK:",len(idx),"processos únicos;",n,"registros;",missing,"sem município;",ambiguous,"áreas indeterminadas",flush=True)

def main():
    p=argparse.ArgumentParser();p.add_argument("--zip",type=Path);p.add_argument("--cache",type=Path,default=ROOT/".cache-brasil");p.add_argument("--out",type=Path,default=ROOT/"brasil/dados");a=p.parse_args()
    a.cache.mkdir(parents=True,exist_ok=True);a.out.parent.mkdir(parents=True,exist_ok=True)
    prev=json.loads((a.out/"manifest.json").read_text()) if (a.out/"manifest.json").exists() else None
    with tempfile.TemporaryDirectory() as d:
        if a.zip:groups,info,date,n=load_anm(a.zip,d,prev)
        else:
            errors=[]
            for attempt in range(2):
                for url in ANM:
                    try:
                        z=download(url,Path(d)/"BRASIL.zip");groups,info,date,n=load_anm(z,d,prev);break
                    except Exception as e:
                        print("Rejeitado:",str(e),flush=True);errors.append(str(e))
                else:
                    if not attempt:time.sleep(30)
                    continue
                break
            else:raise BaseInsegura("ANM não forneceu base nacional válida: "+" | ".join(errors[-2:]))
        for name in ("BR_Municipios_2024.zip","BR_UF_2024.zip"):
            file=a.cache/name
            if not zipfile.is_zipfile(file):
                pending=file.with_suffix(".tmp");download(IBGE+name,pending);os.replace(pending,file)
        mgeos,mattrs=load_municipios(a.cache/"BR_Municipios_2024.zip",d)
        uf_features=load_uf(a.cache/"BR_UF_2024.zip",d)
        publish(a.out,groups,info,date,n,mgeos,mattrs,uf_features,prev)

if __name__=="__main__":main()

