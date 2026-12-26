#!/usr/bin/env python3
"""Licenças ambientais de mineração e embargos ambientais, ligados aos processos da ANM (IntegraGeo Brasil).

Fontes (todas públicas, consultadas direto do órgão ou do espelho oficial):
  * MG  · Semad/IDE-Sisema: licenças emitidas pelo SLA (camada ide_2101_mg_empreendimentos_licenciados_pto),
          só a listagem A (atividades minerárias). Ponto da licença cruzado com as poligonais da ANM.
  * GO  · Semad-GO/dados abertos: licenças de mineração já tratadas em data/licencas.json (robô do Minera GO),
          ligadas pelo número do processo ANM citado na licença.
  * BR  · Embargos do IBAMA (lista pública, espelho no geoportal da Sedam-RO): números por UF e ano; os embargos
          ligados a mineração/garimpo vêm com a geometria e são cruzados com os processos.
Grava brasil/ambiental/licencas.json.gz. Fonte que falhar mantém o bloco anterior.
"""
import hashlib, collections, datetime as dt, gzip, json, re, sys, time, unicodedata
from pathlib import Path

import requests
import shapely
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[1]
DADOS = ROOT / "brasil/dados"
OUT = ROOT / "brasil/ambiental/licencas.json.gz"
MG_WFS = "https://geoserver.meioambiente.mg.gov.br/ows"
MG_LAYER = "ide_2101_mg_empreendimentos_licenciados_pto"
EMB_WFS = "https://geoportal.sedam.ro.gov.br/geoserver/ows"
EMB_LAYER = "ibama:vw_ibama_embargos_publico"
UFS = "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split()
MINER = re.compile(r"MINERA[CÇ]|MINERIO|MINERAR|GARIMP|\bLAVRA\b|\bDRAGA|\bBALSAS?\b|EXTRA[CÇ][AÃ]O (DE |MINERAL)(AREIA|CASCALHO|ARGILA|OURO|CASSITERITA|MINERIO|SEIXO|PEDRA|DIAMANTE|MINERA)|EXTRAIR (AREIA|OURO|MINERIO)|PEDREIRA|CASSITERITA", re.I)
HOJE = dt.date.today()
S = requests.Session()
S.headers["User-Agent"] = "IntegraGeo-Brasil/1.0 (+https://minerago.github.io/brasil/)"


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def sem_acento(s):
    return unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().upper()


def get(url, tries=5, **kw):
    for i in range(tries):
        try:
            r = S.get(url, timeout=kw.pop("timeout", 240), **kw)
            if r.status_code >= 500:
                raise requests.HTTPError(f"HTTP {r.status_code}")
            r.raise_for_status()
            return r
        except Exception as e:
            if i == tries - 1:
                raise
            log("  nova tentativa", i + 1, url[:80], repr(e)[:120])
            time.sleep(15 * (i + 1))


def wfs(base, layer, filtro=None, props=None, page=5000, sort=None):
    off = 0
    while True:
        p = {"service": "WFS", "version": "2.0.0", "request": "GetFeature", "typeNames": layer, "outputFormat": "application/json",
             "count": page, "startIndex": off}
        if sort:
            p["sortBy"] = sort
        if filtro:
            p["CQL_FILTER"] = filtro
        if props:
            p["propertyName"] = ",".join(props)
        feats = get(base, params=p).json().get("features", [])
        yield from feats
        if len(feats) < page:
            break
        off += page


DOC = re.compile(r"\s*[-–,(]?\s*(CPF|CNPJ)\s*(N[ºo°.]*)?\s*:?\s*[\d.\-/*xX]+\)?|(?<!\d)\d{3}\.\d{3}\.\d{3}-\d{2}(?!\d)|(?<!\d)\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}(?!\d)", re.I)


def limpo(t):
    """Tira CPF/CNPJ que às vezes vêm colados no nome ou na descrição e corrige caracteres do Windows-1252."""
    t = str(t or "").replace("\x92", "’").replace("\x93", "“").replace("\x94", "”").replace("\x96", "–")
    t = re.sub(r"(?<=\w)\?(?=[a-zà-ú])", "’", t, flags=re.I)
    return re.sub(r"\s{2,}", " ", DOC.sub("", t)).strip(" -–,")


def iso(d):
    d = (d or "").strip()
    m = re.match(r"(\d{2})/(\d{2})/(\d{4})", d)
    if m:
        return f"{m[3]}-{m[2]}-{m[1]}"
    return d[:10] if re.match(r"\d{4}-\d{2}-\d{2}", d) else ""


def processos(ufs=None):
    vistos, out = set(), []
    for uf in ufs or UFS:
        f = DADOS / f"{uf}.json.gz"
        if not f.exists():
            continue
        for feat in json.loads(gzip.decompress(f.read_bytes()))["features"]:
            p = feat["properties"]
            if p["p"] in vistos or not feat.get("geometry"):
                continue
            try:
                g = shapely.make_valid(shape(feat["geometry"]))
            except Exception:
                continue
            if not shape(feat["geometry"]).is_valid or g.is_empty or g.area <= 0 or g.geom_type not in ("Polygon","MultiPolygon"):
                continue
            vistos.add(p["p"])
            out.append((p["p"], g))
    return out


def lic_mg():
    procs = processos(["MG"])
    tree = STRtree([g for _, g in procs])
    out = []
    for f in wfs(MG_WFS, MG_LAYER, "listagem LIKE 'A%'", sort="fid"):
        a = f["properties"]
        lon, lat = a.get("longitude"), a.get("latitude")
        anm = []
        if lon and lat:
            pt = Point(float(lon), float(lat))
            anm = [procs[i][0] for i in tree.query(pt, predicate="intersects")]
        out.append({"uf": "MG", "n": a.get("n_processo") or a.get("n_solicit") or "", "emp": limpo(a.get("nome_pf_pj")),
                    "at": limpo(f'{a.get("cod_atvpri") or ""} {a.get("des_atvpri") or ""}'), "tipo": a.get("modl_licen") or "",
                    "fase": a.get("fase_licen") or "", "classe": a.get("classe"), "mun": a.get("mun_solic") or "",
                    "em": iso(a.get("data_emiss")), "val": iso(a.get("data_val")), "st": a.get("status_pro") or "",
                    "link": a.get("link") or "", "lat": lat, "lon": lon, "anm": anm})
    log("MG licenças de mineração:", len(out), "ligadas a processo:", sum(1 for x in out if x["anm"]))
    return out


def lic_go():
    d = json.loads((ROOT / "data/licencas.json").read_text())
    at = d.get("at", {})
    out = []
    for x in d["itens"]:
        out.append({"uf": "GO", "n": x.get("n") or "", "emp": limpo(x.get("tit") or x.get("emp")), "at": "; ".join(f"{c} {at.get(c, '')}".strip() for c in x.get("at", [])),
                    "tipo": x.get("tipo") or "", "fase": "", "classe": None, "mun": (x.get("mun") or "").title(), "em": x.get("em") or "", "val": x.get("val") or "",
                    "st": (x.get("st") or "").replace("_", " ").capitalize(), "link": "https://dadosabertos.go.gov.br/dataset/licencas-ambientais-ipe",
                    "lat": None, "lon": None, "anm": x.get("anm") or []})
    log("GO licenças de mineração:", len(out))
    return out, d.get("meta", {}).get("atualizado")


def embargos():
    stats = {u: {"n": 0, "n_min": 0, "ha": 0.0, "ha_min": 0.0, "anos": collections.Counter(), "anos_min": collections.Counter(),
                 "tipo": collections.Counter(), "mun_min": collections.Counter()} for u in UFS + ["BR"]}
    n = 0
    for f in wfs(EMB_WFS, EMB_LAYER, props=["seq_tad", "uf", "municipio", "tipo_area", "des_infrac", "des_tad", "dat_embarg", "qtd_area_e"], sort="seq_tad", page=20000):
        a = f["properties"]
        uf = (a.get("uf") or "").upper()
        mine = bool(MINER.search(sem_acento(f'{a.get("des_tad") or ""} {a.get("des_infrac") or ""}')))
        ano = (a.get("dat_embarg") or "")[:4]
        ha = float(a.get("qtd_area_e") or 0)
        for u in (uf, "BR"):
            if u not in stats:
                continue
            s = stats[u]
            s["n"] += 1; s["ha"] += ha; s["anos"][ano] += 1; s["tipo"][a.get("tipo_area") or "Não informado"] += 1
            if mine:
                s["n_min"] += 1; s["ha_min"] += ha; s["anos_min"][ano] += 1
                s["mun_min"][f'{(a.get("municipio") or "").strip()} ({uf})'] += 1
        n += 1
    log("embargos IBAMA:", n, "ligados a mineração:", stats["BR"]["n_min"])
    # geometrias dos embargos de mineração
    filtro = " OR ".join(f"strToUpperCase(des_tad) LIKE '%{k}%'" for k in ("MINERA", "MINÉRIO", "MINERIO", "GARIMP", "LAVRA", "DRAGA", "BALSA", "EXTRA", "CASSITERITA", "PEDREIRA"))
    procs = processos()
    tree = STRtree([g for _, g in procs])
    regs = []
    for f in wfs(EMB_WFS, EMB_LAYER, filtro=filtro, sort="seq_tad", page=5000):
        a = f["properties"]
        if not MINER.search(sem_acento(f'{a.get("des_tad") or ""} {a.get("des_infrac") or ""}')):
            continue
        g = None
        try:
            g = shapely.make_valid(shape(f["geometry"])) if f.get("geometry") else None
        except Exception:
            pass
        if g is None and a.get("num_long_1") and a.get("num_lati_1"):
            g = Point(float(a["num_long_1"]), float(a["num_lati_1"]))
        anm = [procs[i][0] for i in tree.query(g, predicate="intersects")] if g is not None else []
        c = g.centroid if g is not None else None
        regs.append({"tad": a.get("num_tad") or "", "uf": (a.get("uf") or "").upper(), "mun": (a.get("municipio") or "").strip(), "d": (a.get("dat_embarg") or "")[:10],
                     "ha": round(float(a.get("qtd_area_e") or 0), 2), "tipo": a.get("tipo_area") or "", "inf": a.get("des_infrac") or "",
                     "desc": limpo(a.get("des_tad"))[:260], "lat": round(c.y, 5) if c else None, "lon": round(c.x, 5) if c else None, "anm": anm})
    log("embargos de mineração com geometria:", len(regs), "sobre processo ANM:", sum(1 for r in regs if r["anm"]))
    out = {}
    for u, s in stats.items():
        out[u] = {"n": s["n"], "n_min": s["n_min"], "ha": round(s["ha"]), "ha_min": round(s["ha_min"]), "anos": dict(sorted(s["anos"].items())),
                  "anos_min": dict(sorted(s["anos_min"].items())), "tipo": dict(s["tipo"].most_common(8)), "mun_min": s["mun_min"].most_common(10)}
    return out, regs


def resumo_lic(lics):
    res = {}
    for u in UFS + ["BR"]:
        sel = [x for x in lics if u == "BR" or x["uf"] == u]
        if not sel:
            continue
        vig = sum(1 for x in sel if x["val"] and x["val"] >= HOJE.isoformat())
        res[u] = {"n": len(sel), "vigentes": vig, "com_anm": sum(1 for x in sel if x["anm"]),
                  "tipos": dict(collections.Counter(x["tipo"] or "Não informado" for x in sel).most_common(10)),
                  "anos": dict(sorted(collections.Counter(x["em"][:4] for x in sel if x["em"]).items())),
                  "mun": collections.Counter(x["mun"] for x in sel if x["mun"]).most_common(10),
                  "empresas": collections.Counter(x["emp"] for x in sel if x["emp"]).most_common(10)}
    return res


def verificar_snapshot(manifesto):
    if json.loads((DADOS / "manifest.json").read_text())["ufs"] != manifesto["ufs"]:
        raise RuntimeError("Manifesto SIGMINE alterado durante a análise")
    for uf, meta in manifesto["ufs"].items():
        if hashlib.sha256((DADOS / meta["arquivo"]).read_bytes()).hexdigest() != meta["sha256"]:
            raise RuntimeError(f"Arquivo de {uf} não corresponde ao manifesto")

def main():
    manifesto = json.loads((DADOS / "manifest.json").read_text())
    verificar_snapshot(manifesto)
    antigo = {}
    if OUT.exists():
        try:
            antigo = json.loads(gzip.decompress(OUT.read_bytes()))
        except Exception:
            pass
    status, fontes = {}, {
        "MG": "Semad-MG · IDE-Sisema, licenças do SLA (listagem A, atividades minerárias)",
        "GO": "Semad-GO · dados abertos, licenças de mineração (via Minera GO)",
        "embargos": "IBAMA · lista pública de áreas embargadas (espelho do geoportal Sedam-RO)"}
    lics = []
    try:
        lics += lic_mg(); status["MG"] = "ok"
    except Exception as e:
        log("FALHA MG:", repr(e)[:300]); status["MG"] = "falha"
        lics += [x for x in antigo.get("lic", []) if x.get("uf") == "MG"]
    go_at = None
    try:
        g, go_at = lic_go(); lics += g; status["GO"] = "ok"
    except Exception as e:
        log("FALHA GO:", repr(e)[:300]); status["GO"] = "falha"
        lics += [x for x in antigo.get("lic", []) if x.get("uf") == "GO"]
    try:
        emb_res, emb = embargos(); status["embargos"] = "ok"
    except Exception as e:
        log("FALHA embargos:", repr(e)[:300]); status["embargos"] = "falha"
        emb_res, emb = antigo.get("emb_resumo", {}), antigo.get("emb", [])
    lics.sort(key=lambda x: (x["uf"], x["em"] or ""), reverse=True)
    proc = collections.defaultdict(lambda: {"l": [], "e": []})
    for i, x in enumerate(lics):
        for p in x["anm"]:
            proc[p]["l"].append(i)
    for i, x in enumerate(emb):
        for p in x["anm"]:
            proc[p]["e"].append(i)
    # Licenças de GO são ligadas por número e não constituem cobertura espacial.
    out = {"base_anm": manifesto["base_anm"], "assinaturas_ufs": {uf:v["sha256"] for uf,v in manifesto["ufs"].items()}, "verificados": sorted(p for p,_ in processos()), "schema": 1, "gerado": dt.datetime.now(dt.timezone(dt.timedelta(hours=-3))).isoformat(timespec="seconds"), "status": status, "fontes": fontes,
           "go_atualizado": go_at, "lic_resumo": resumo_lic(lics), "emb_resumo": emb_res, "lic": lics, "emb": emb, "proc": proc}
    verificar_snapshot(manifesto)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(gzip.compress(json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0))
    log("status:", status, "· licenças:", len(lics), "· embargos de mineração:", len(emb), "· processos ligados:", len(proc))
    if all(v == "falha" for v in status.values()):
        sys.exit(1)


if __name__ == "__main__":
    main()

