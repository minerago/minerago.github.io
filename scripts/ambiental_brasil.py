#!/usr/bin/env python3
"""Panorama ambiental nacional do IntegraGeo Brasil (roda toda semana no GitHub Actions).

Fontes oficiais, todas consultadas direto do órgão:
  * ANM/SIGMINE (camadas oficiais de UC/ICMBio-MMA, TI/FUNAI, quilombolas e assentamentos/INCRA)
  * INPE/TerraBrasilis DETER (alertas na Amazônia Legal e no Cerrado, inclusive a classe MINERAÇÃO)
  * INPE/Programa Queimadas (focos de calor do satélite de referência)
  * Processos minerários já publicados em brasil/dados/<UF>.json.gz

Grava em brasil/ambiental/:
  resumo.json             números por UF e Brasil para a tela Ambiente
  sobreposicoes.json.gz   para cada processo: áreas protegidas e alertas DETER de mineração que o tocam
Se uma fonte falhar, o bloco anterior válido é mantido e o status registra a falha.
"""
import hashlib, collections, csv, datetime as dt, gzip, io, json, math, re, sys, time, unicodedata, zipfile
from pathlib import Path

import requests
import shapely
from shapely.geometry import shape
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[1]
DADOS = ROOT / "brasil/dados"
OUT = ROOT / "brasil/ambiental"
ANM = "https://geo.anm.gov.br/arcgis/rest/services/SIGMINE/"
TB = "https://terrabrasilis.dpi.inpe.br/geoserver/ows"
QUEIMADAS = "https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/"
UFS = "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split()
TITULO = re.compile(r"^(CONCESSÃO DE LAVRA|LAVRA GARIMPEIRA|LICENCIAMENTO|REGISTRO DE EXTRAÇÃO|MANIFESTO DE MINA)$")
HOJE = dt.date.today()
ANO_INI = 2016

S = requests.Session()
S.headers["User-Agent"] = "IntegraGeo-Brasil/1.0 (+https://minerago.github.io/brasil/)"


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def sem_acento(s):
    return unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().upper().strip()


def get(url, tries=4, **kw):
    for i in range(tries):
        try:
            r = S.get(url, timeout=kw.pop("timeout", 180), **kw)
            if r.status_code >= 500:
                raise requests.HTTPError(f"HTTP {r.status_code}")
            r.raise_for_status()
            return r
        except Exception as e:
            if i == tries - 1:
                raise
            log("  nova tentativa", i + 1, url[:90], e)
            time.sleep(8 * (i + 1))


def ha(geom):
    """Área aproximada em hectares de uma geometria em graus (boa o bastante para estatística)."""
    if geom.is_empty:
        return 0.0
    lat = geom.centroid.y
    return geom.area * 110.574 * 111.320 * math.cos(math.radians(lat)) * 100


def valid(g):
    try:
        g = shapely.make_valid(g)
        if g.geom_type == "GeometryCollection":
            g = shapely.union_all([x for x in g.geoms if x.geom_type in ("Polygon", "MultiPolygon")])
        return g if not g.is_empty else None
    except Exception:
        return None


# ---------------------------------------------------------------- UFs e processos
def carregar_ufs():
    d = json.loads((DADOS / "ufs.json").read_text())
    return {f["properties"]["uf"]: valid(shape(f["geometry"])) for f in d["features"]}


def carregar_processos():
    vistos, procs = set(), []
    for uf in UFS:
        f = DADOS / f"{uf}.json.gz"
        if not f.exists():
            continue
        for feat in json.loads(gzip.decompress(f.read_bytes()))["features"]:
            p = feat["properties"]
            if p["p"] in vistos or not feat.get("geometry"):
                continue
            g = valid(shape(feat["geometry"]))
            if g is None or g.geom_type not in ("Polygon", "MultiPolygon") or g.area <= 0 or not shape(feat["geometry"]).is_valid:
                continue
            vistos.add(p["p"])
            procs.append({"p": p["p"], "uf": p.get("uf") or [uf], "fase": p.get("fase") or "", "subs": p.get("subs") or "", "g": g})
    log("processos com geometria:", len(procs))
    return procs


# ---------------------------------------------------------------- áreas protegidas (ANM)
PI = re.compile(r"^(ESEC|EE|REBIO|RB|PARNA|PN|PE|PM|PNM|MONA|MN|REVIS|RVS)$|^(PARQUE|ESTACAO ECOLOGICA|RESERVA BIOLOGICA|MONUMENTO NATURAL|REFUGIO DE VIDA)")
CAMADAS = [
    ("uc", "protecao_conservacao_natureza", 0, "NMUnidadeConservacao", "TPUnidadeConservacao", "DSDominio"),
    ("ti", "sociedade_cultura", 2, "NMTerraIndigena", "DSSituacao", None),
    ("quil", "sociedade_cultura", 3, "NMTerritorioQuilombola", "DSDominio", None),
    ("assent", "planejamento_cadastro", 0, "NMAssentamento", "DSSituacao", None),
]


def arcgis_todos(svc, lid, campos):
    url = f"{ANM}{svc}/MapServer/{lid}/query"
    out, off = [], 0
    while True:
        r = get(url, params={"where": "1=1", "outFields": ",".join(campos), "returnGeometry": "true", "outSR": 4326,
                             "maxAllowableOffset": 0.0004, "geometryPrecision": 5, "orderByFields": "OBJECTID",
                             "resultOffset": off, "resultRecordCount": 1000, "f": "geojson"}).json()
        feats = r.get("features", [])
        out += feats
        if len(feats) < 1000 and not r.get("exceededTransferLimit"):
            break
        off += len(feats)
    return out


def categoria_uc(tp, nome):
    t, n = sem_acento(tp), sem_acento(nome)
    return "Proteção integral" if PI.search(t) or PI.search(n) else "Uso sustentável"


def areas_protegidas(ufs_geo):
    areas = []
    for tipo, svc, lid, fn, fc, fd in CAMADAS:
        campos = [c for c in (fn, fc, fd, "QTAreaHA") if c]
        feats = arcgis_todos(svc, lid, campos)
        log(f"{tipo}: {len(feats)} feições")
        for f in feats:
            if not f.get("geometry"):
                continue
            g = valid(shape(f["geometry"]))
            if g is None:
                continue
            a = f["properties"]
            nome = (a.get(fn) or "").strip() or "Sem nome"
            cat = categoria_uc(a.get(fc), nome) if tipo == "uc" else (a.get(fc) or "").strip()
            sigla = (a.get(fc) or "").strip() if tipo == "uc" else ""
            dom = (a.get(fd) or "").strip().title() if fd else ""
            areas.append({"t": tipo, "n": nome, "c": cat, "s": sigla, "d": dom, "g": g})
    # UFs que cada área toca e a área dentro de cada UF
    tree = STRtree([a["g"] for a in areas])
    for a in areas:
        a["ufs"] = {}
    for uf, ug in ufs_geo.items():
        for i in tree.query(ug, predicate="intersects"):
            a = areas[i]
            try:
                a["ufs"][uf] = ha(a["g"].intersection(ug))
            except Exception:
                a["ufs"][uf] = 0.0
    return areas


def sobreposicoes(procs, areas):
    tree = STRtree([a["g"] for a in areas])
    sob = {}
    for k, pr in enumerate(procs):
        idx = tree.query(pr["g"], predicate="intersects")
        if len(idx) == 0:
            continue
        aproc = ha(pr["g"]) or 1e-9
        lst = []
        for i in idx:
            try:
                pct = min(100.0, ha(pr["g"].intersection(areas[i]["g"])) / aproc * 100)
            except Exception:
                pct = None
            if pct is not None and pct < 0.01:
                continue
            lst.append([int(i), None if pct is None else round(pct, 1)])
        if lst:
            sob[pr["p"]] = lst
        if k % 50000 == 0:
            log("  sobreposições:", k, "processos lidos")
    log("processos com sobreposição:", len(sob))
    return sob



# ---------------------------------------------------------------- área urbana e patrimônio (ANM)
KM_GRAU = 111.32


def urbanas(procs):
    feats = arcgis_todos("sociedade_cultura", 0, ["NMAreaUrbana"])
    geoms = [g for g in (valid(shape(f["geometry"])) for f in feats if f.get("geometry")) if g is not None]
    if not geoms: raise ValueError("Fonte urbana vazia")
    log("áreas urbanas:", len(geoms))
    tree, out = STRtree(geoms), {}
    for pr in procs:
        idx = tree.query(pr["g"], predicate="intersects")
        if len(idx) == 0:
            continue
        aproc = ha(pr["g"]) or 1e-9
        tot = 0.0
        for i in idx:
            try:
                tot += ha(pr["g"].intersection(geoms[i]))
            except Exception:
                raise
        pct = min(100.0, tot / aproc * 100)
        if pct >= 0.01:
            out[pr["p"]] = round(pct, 1)
    log("processos sobre área urbana:", len(out))
    return out


def distancias(procs, raio_km=10):
    """Distância aproximada (km) do processo até a caverna e o sítio arqueológico mais próximos, até 10 km, e quantos há nesse raio."""
    camadas = [("geociencias", 0, "NMCaverna"), ("sociedade_cultura", 1, "NMSitioArqueologico")]
    pontos = []
    for svc, lid, campo in camadas:
        feats = arcgis_todos(svc, lid, [campo])
        gs = [g for g in (valid(shape(f["geometry"])) for f in feats if f.get("geometry")) if g is not None]
        if not gs: raise ValueError(f"Fonte de patrimônio vazia: {svc}/{lid}")
        log(f"{svc}/{lid}:", len(gs))
        pontos.append((gs, STRtree(gs) if gs else None))
    raio = raio_km / KM_GRAU
    out = {}
    for pr in procs:
        linha, achou = [], False
        for gs, tree in pontos:
            if tree is None:
                linha += [None, 0]
                continue
            idx = tree.query(pr["g"], predicate="dwithin", distance=raio)
            if len(idx) == 0:
                linha += [None, 0]
                continue
            d = min(pr["g"].distance(gs[i]) for i in idx) * KM_GRAU
            linha += [round(d, 2), int(len(idx))]
            achou = True
        if achou:
            out[pr["p"]] = linha
    log("processos com caverna ou sítio arqueológico a até 10 km:", len(out))
    return out


def resumo_protegidas(procs, areas, sob):
    res = {u: {} for u in UFS + ["BR"]}
    for tipo in ("uc", "ti", "quil", "assent"):
        for u in UFS + ["BR"]:
            res[u][tipo] = {"n": 0, "ha": 0.0, "cat": collections.Counter(), "cat_ha": collections.Counter(), "proc": 0, "titulos": 0,
                            "fases": collections.Counter(), "top": collections.Counter()}
    for a in areas:
        for u, h in a["ufs"].items():
            r = res[u][a["t"]]
            r["n"] += 1; r["ha"] += h; r["cat"][a["c"] or "Não informada"] += 1; r["cat_ha"][a["c"] or "Não informada"] += h
        r = res["BR"][a["t"]]
        r["n"] += 1; r["ha"] += sum(a["ufs"].values()); r["cat"][a["c"] or "Não informada"] += 1; r["cat_ha"][a["c"] or "Não informada"] += sum(a["ufs"].values())
    por_p = {pr["p"]: pr for pr in procs}
    for p, lst in sob.items():
        pr = por_p[p]
        tipos = {}
        for i, pct in lst:
            # conta o processo só quando ao menos 1% da área dele está dentro (bordas de desenho não entram)
            if pct is not None and pct < 1:
                continue
            tipos.setdefault(areas[i]["t"], set()).add(i)
        for tipo, ids in tipos.items():
            for u in set(pr["uf"]) | {"BR"}:
                if u not in res:
                    continue
                r = res[u][tipo]
                r["proc"] += 1
                r["fases"][pr["fase"]] += 1
                if TITULO.match(pr["fase"]):
                    r["titulos"] += 1
                for i in ids:
                    if u == "BR" or u in areas[i]["ufs"]:
                        r["top"][i] += 1
    out = {}
    for u, tipos in res.items():
        out[u] = {}
        for tipo, r in tipos.items():
            out[u][tipo] = {"n": r["n"], "ha": round(r["ha"]), "cat": dict(r["cat"].most_common()), "cat_ha": {k: round(v) for k, v in r["cat_ha"].most_common()},
                            "proc": r["proc"], "titulos": r["titulos"], "fases": dict(r["fases"].most_common()),
                            "top": [[areas[i]["n"], areas[i]["c"], areas[i]["d"], n] for i, n in r["top"].most_common(12)]}
    return out


# ---------------------------------------------------------------- DETER (INPE)
DETER = [("deter-amz:deter_amz", "Amazônia Legal"), ("deter-cerrado-nb:deter_cerrado", "Cerrado")]


def wfs_paginas(tipo, filtro, props=None, geom=False, page=50000):
    off = 0
    while True:
        params = {"service": "WFS", "version": "2.0.0", "request": "GetFeature", "typeNames": tipo, "outputFormat": "application/json",
                  "count": page, "startIndex": off, "sortBy": "gid", "CQL_FILTER": filtro}
        if props:
            params["propertyName"] = ",".join(props + (["geom"] if geom else []))
        feats = get(TB, params=params, timeout=300).json().get("features", [])
        yield from feats
        if len(feats) < page:
            break
        off += page


def deter(procs, areas):
    ini = f"{ANO_INI}-01-01"
    stats = {u: {"anos": collections.defaultdict(lambda: collections.defaultdict(float)), "classes": collections.Counter(), "mun": collections.Counter(),
                 "mun_min": collections.Counter(), "n": 0} for u in UFS + ["BR"]}
    biomas = {}
    minas = []
    for tipo, bioma in DETER:
        n = 0
        for f in wfs_paginas(tipo, f"view_date>='{ini}'", ["classname", "view_date", "areamunkm", "uf", "municipality"]):
            p = f["properties"]
            uf = (p.get("uf") or "").upper()
            ano = (p.get("view_date") or "")[:4]
            cl = p.get("classname") or "?"
            km = float(p.get("areamunkm") or 0)
            for u in (uf, "BR"):
                if u not in stats:
                    continue
                s = stats[u]
                s["anos"][ano][cl] += km
                s["classes"][cl] += km
                s["n"] += 1
                if ano >= str(HOJE.year - 1):
                    s["mun"][f'{(p.get("municipality") or "").title()} ({uf})'] += km
                if "MINER" in cl.upper():
                    s["mun_min"][f'{(p.get("municipality") or "").title()} ({uf})'] += km
            n += 1
        biomas[bioma] = n
        log(f"DETER {bioma}: {n} alertas desde {ini}")
        # geometrias só da classe mineração
        classes_min = [c for c in stats["BR"]["classes"] if "MINER" in c.upper()]
        if not classes_min:
            log(f"DETER {bioma}: sem classe de mineração")
            continue
        filtro = " OR ".join(f"classname='{c}'" for c in classes_min)
        try:
            for f in wfs_paginas(tipo, f"view_date>='{ini}' AND ({filtro})", ["classname", "view_date", "areamunkm", "uf", "municipality"], geom=True, page=20000):
                if not f.get("geometry"):
                    continue
                g = valid(shape(f["geometry"]))
                if g is not None:
                    p = f["properties"]
                    minas.append({"d": p.get("view_date") or "", "km": float(p.get("areamunkm") or 0), "uf": (p.get("uf") or "").upper(), "g": g,
                                  "mun": (p.get("municipality") or "").title(), "b": bioma})
        except Exception as e:
            log(f"DETER {bioma}: geometrias de mineração indisponíveis:", repr(e)[:200])
    log("alertas DETER de mineração com geometria:", len(minas))
    # mineração dentro e fora de processos e de áreas protegidas
    tp = STRtree([pr["g"] for pr in procs])
    ta = STRtree([a["g"] for a in areas])
    por_proc = collections.defaultdict(lambda: [0, 0.0, ""])
    fora = []
    mine = {u: {"n": 0, "km": 0.0, "em_proc": 0, "km_em_proc": 0.0, "em_ti": 0, "em_uc": 0, "anos": collections.Counter()} for u in UFS + ["BR"]}
    for m in minas:
        ip = tp.query(m["g"], predicate="intersects")
        ia = ta.query(m["g"], predicate="intersects")
        tipos = {areas[i]["t"] for i in ia}
        for u in (m["uf"], "BR"):
            if u not in mine:
                continue
            x = mine[u]
            x["n"] += 1; x["km"] += m["km"]; x["anos"][m["d"][:4]] += m["km"]
            if len(ip):
                x["em_proc"] += 1; x["km_em_proc"] += m["km"]
            if "ti" in tipos:
                x["em_ti"] += 1
            if "uc" in tipos:
                x["em_uc"] += 1
        if not len(ip) and m["d"] >= f"{HOJE.year - 2}-01-01":
            c = m["g"].representative_point()
            fora.append([round(c.y, 5), round(c.x, 5), m["d"][:10], round(m["km"], 4), m["uf"], m["mun"], m["b"],
                         "ti" if "ti" in tipos else ("uc" if "uc" in tipos else "")])
        for i in ip:
            r = por_proc[procs[i]["p"]]
            r[0] += 1; r[1] += m["km"]; r[2] = max(r[2], m["d"])
    out = {}
    for u, s in stats.items():
        out[u] = {"n": s["n"], "anos": {a: {k: round(v, 2) for k, v in c.items()} for a, c in sorted(s["anos"].items())},
                  "classes": {k: round(v, 2) for k, v in s["classes"].most_common()},
                  "mun": [[k, round(v, 2)] for k, v in s["mun"].most_common(10)],
                  "mun_min": [[k, round(v, 2)] for k, v in s["mun_min"].most_common(10)],
                  "mineracao": {k: (round(v, 2) if isinstance(v, float) else v) for k, v in mine[u].items() if k != "anos"} | {"anos": {k: round(v, 2) for k, v in sorted(mine[u]["anos"].items())}}}
    fora.sort(key=lambda x: x[2], reverse=True)
    try:
        with gzip.open(OUT / "garimpo-sem-titulo.json.gz", "wt", encoding="utf-8") as fh:
            json.dump({"gerado": HOJE.isoformat(), "desde": f"{HOJE.year - 2}-01-01",
                       "campos": ["lat", "lng", "data", "km2", "uf", "municipio", "bioma", "area_protegida"],
                       "nota": "Alertas DETER da classe mineração que não tocam nenhum processo minerário ativo no SIGMINE. Indício para fiscalização, não prova de ilegalidade.",
                       "alertas": fora}, fh, ensure_ascii=False, separators=(",", ":"))
        log("alertas de mineração fora de processos:", len(fora))
    except Exception as e:
        log("falha ao gravar garimpo-sem-titulo:", repr(e))
    return out, biomas, {p: [v[0], round(v[1], 3), v[2]] for p, v in por_proc.items()}


# ---------------------------------------------------------------- Queimadas (INPE)
def ler_csv(texto):
    rd = csv.DictReader(io.StringIO(texto))
    rd.fieldnames = [c.strip().lower() for c in rd.fieldnames]
    return rd


NOME_UF = {sem_acento(n): u for u, n in zip(UFS, ["Acre", "Alagoas", "Amazonas", "Amapá", "Bahia", "Ceará", "Distrito Federal", "Espírito Santo", "Goiás", "Maranhão",
                                                  "Minas Gerais", "Mato Grosso do Sul", "Mato Grosso", "Pará", "Paraíba", "Pernambuco", "Piauí", "Paraná", "Rio de Janeiro",
                                                  "Rio Grande do Norte", "Rondônia", "Roraima", "Rio Grande do Sul", "Santa Catarina", "Sergipe", "São Paulo", "Tocantins"])}


def contar_focos(rows, ano, st):
    for r in rows:
        uf = NOME_UF.get(sem_acento(r.get("estado")))
        if not uf:
            continue
        for u in (uf, "BR"):
            s = st[u]
            s["anos"][ano] += 1
            s["bioma"][ano][(r.get("bioma") or "Não informado").title()] += 1
            s["mun"][ano][f'{(r.get("municipio") or "").title()} ({uf})'] += 1


def queimadas():
    st = {u: {"anos": collections.Counter(), "bioma": collections.defaultdict(collections.Counter), "mun": collections.defaultdict(collections.Counter)} for u in UFS + ["BR"]}
    idx = get(QUEIMADAS + "anual/Brasil_sat_ref/").text
    arquivos = sorted(set(re.findall(r'href="(focos_br_ref_(\d{4})\.zip)"', idx)))
    for nome, ano in arquivos:
        if int(ano) < ANO_INI:
            continue
        z = zipfile.ZipFile(io.BytesIO(get(QUEIMADAS + "anual/Brasil_sat_ref/" + nome, timeout=300).content))
        for n in z.namelist():
            if n.lower().endswith(".csv"):
                rows = ler_csv(z.read(n).decode("utf-8", "replace"))
                if ano == arquivos[-1][1]:
                    log("colunas queimadas:", rows.fieldnames)
                contar_focos(rows, ano, st)
        log("queimadas", ano, st["BR"]["anos"][ano])
    # ano corrente: arquivos mensais (todos os satélites são filtrados para o de referência quando houver a coluna)
    ult = max(int(a) for _, a in arquivos)
    for ano in range(ult + 1, HOJE.year + 1):
        idx = get(QUEIMADAS + "mensal/Brasil/").text
        for nome in sorted(set(re.findall(rf'href="(focos_mensal_br_{ano}\d\d\.csv)"', idx))):
            rows = list(ler_csv(get(QUEIMADAS + "mensal/Brasil/" + nome, timeout=300).content.decode("utf-8", "replace")))
            sats = {(r.get("satelite") or "").upper() for r in rows}
            ref = [s for s in sats if s.startswith("AQUA_M-T") or s == "AQUA_M-T"]
            if not ref:
                log("queimadas mensal sem satélite de referência, ignorado:", nome, sorted(sats)[:12])
                continue
            rows = [r for r in rows if (r.get("satelite") or "").upper() in ref]
            contar_focos(rows, str(ano), st)
            log("queimadas mensal", nome, len(rows), "satélite de referência:", ref)
    out = {}
    for u, s in st.items():
        anos = sorted(s["anos"])
        ult_ano = anos[-1] if anos else None
        out[u] = {"anos": dict(sorted(s["anos"].items())), "ano_atual": ult_ano,
                  "bioma": dict(s["bioma"][ult_ano].most_common()) if ult_ano else {},
                  "mun": [[k, v] for k, v in s["mun"][ult_ano].most_common(10)] if ult_ano else [],
                  "mun_ant": [[k, v] for k, v in s["mun"][str(int(ult_ano) - 1)].most_common(10)] if ult_ano else []}
    return out


# ---------------------------------------------------------------- principal
def gravar_gz(path, data):
    path.write_bytes(gzip.compress(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0))


def verificar_snapshot(manifesto):
    if json.loads((DADOS / "manifest.json").read_text())["ufs"] != manifesto["ufs"]:
        raise RuntimeError("Manifesto SIGMINE alterado durante a análise")
    for uf, meta in manifesto["ufs"].items():
        if hashlib.sha256((DADOS / meta["arquivo"]).read_bytes()).hexdigest() != meta["sha256"]:
            raise RuntimeError(f"Arquivo de {uf} não corresponde ao manifesto")

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    antigo = json.loads((OUT / "resumo.json").read_text()) if (OUT / "resumo.json").exists() else {}
    manifesto = json.loads((DADOS / "manifest.json").read_text())
    verificar_snapshot(manifesto)
    resumo = {"schema": 1, "gerado": dt.datetime.now(dt.timezone(dt.timedelta(hours=-3))).isoformat(timespec="seconds"),
              "base_anm": manifesto["base_anm"], "status": {}, "fontes": {
                  "protegidas": "ANM/SIGMINE: UC (ICMBio/MMA/CNUC), TI (FUNAI), territórios quilombolas e assentamentos (INCRA)",
                  "deter": "INPE/TerraBrasilis · DETER Amazônia Legal e Cerrado (alertas, não taxa oficial)",
                  "queimadas": "INPE/Programa Queimadas · focos do satélite de referência"}}
    sob_out = {"schema": 1, "areas": [], "proc": {}, "deter": {}, "urb": {}, "dist": {}}
    ufs_geo = carregar_ufs()
    procs = carregar_processos()
    areas = []
    try:
        areas = areas_protegidas(ufs_geo)
        if not areas: raise ValueError("Fonte de áreas protegidas vazia")
        sob = sobreposicoes(procs, areas)
        resumo["protegidas"] = resumo_protegidas(procs, areas, sob)
        sob_out["areas"] = [[a["t"], a["n"], a["c"], a["s"], a["d"]] for a in areas]
        sob_out["proc"] = sob
        resumo["status"]["protegidas"] = "ok"
    except Exception as e:
        log("FALHA áreas protegidas:", repr(e))
        resumo["status"]["protegidas"] = "falha"
        if "protegidas" in antigo:
            resumo["protegidas"] = antigo["protegidas"]
    try:
        resumo["deter"], resumo["deter_biomas"], sob_out["deter"] = deter(procs, areas)
        resumo["status"]["deter"] = "ok"
    except Exception as e:
        log("FALHA DETER:", repr(e))
        resumo["status"]["deter"] = "falha"
        for k in ("deter", "deter_biomas"):
            if k in antigo:
                resumo[k] = antigo[k]
    antigo_sob = {}
    try:
        antigo_sob = json.loads(gzip.decompress((OUT / "sobreposicoes.json.gz").read_bytes()))
    except Exception:
        pass
    for chave, fn in (("urb", urbanas), ("dist", distancias)):
        try:
            sob_out[chave] = fn(procs)
            resumo["status"][chave] = "ok"
        except Exception as e:
            log(f"FALHA {chave}:", repr(e))
            resumo["status"][chave] = "falha"
            sob_out[chave] = {} # não misturar cruzamentos de diferentes versões
    try:
        resumo["queimadas"] = queimadas()
        resumo["status"]["queimadas"] = "ok"
    except Exception as e:
        log("FALHA queimadas:", repr(e))
        resumo["status"]["queimadas"] = "falha"
        if "queimadas" in antigo:
            resumo["queimadas"] = antigo["queimadas"]
    verificar_snapshot(manifesto)
    (OUT / "resumo.json").write_text(json.dumps(resumo, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    sob_out.update({"base_anm": manifesto["base_anm"], "assinaturas_ufs": {uf: v["sha256"] for uf,v in manifesto["ufs"].items()}, "verificados": sorted(p["p"] for p in procs), "status": resumo["status"], "gerado": resumo["gerado"]})
    gravar_gz(OUT / "sobreposicoes.json.gz", sob_out)
    log("status:", resumo["status"])
    if all(v == "falha" for v in resumo["status"].values()):
        sys.exit(1)


if __name__ == "__main__":
    main()

