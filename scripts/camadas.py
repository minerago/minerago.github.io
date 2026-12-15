#!/usr/bin/env python3
"""
Minera GO - converte as camadas extras para o site.

Entradas (pastas extraídas dos .zip):
  --remin   pasta com remineralizadores_goias.geojson  (MAPA/SIPEAGRO)
  --rodo    pasta com malha_rodoviaria_go.shp          (GOINFRA / SRE)
  --regioes pasta com regioes_planejamento_go.shp e municipios_por_regiao.csv (IMB)
  --minas   pasta com minas_RAL_2025.shp e minas_sem_poligono_RAL.csv (ANM, RAL 2025)

Saídas em data/: remineralizadores.json, rodovias.json, regioes.json, minas.json,
e o campo "reg" (região de planejamento) em municipios.json.

Dependências: pip install shapely pyshp
"""
import argparse, csv, glob, json, os, re
import shapefile
from shapely.geometry import shape, mapping

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "data")


def arred(c, n=4):
    if isinstance(c[0], (int, float)):
        return [round(c[0], n), round(c[1], n)]
    return [arred(x, n) for x in c]


def salvar(nome, obj):
    caminho = os.path.join(DADOS, nome)
    json.dump(obj, open(caminho, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(nome, os.path.getsize(caminho) // 1024, "KB")


def achar(pasta, padrao):
    r = glob.glob(os.path.join(pasta, "**", padrao), recursive=True)
    if not r:
        raise SystemExit(f"Não achei {padrao} em {pasta}")
    return r[0]


def remineralizadores(pasta):
    g = json.load(open(achar(pasta, "remineralizadores_goias.geojson"), encoding="utf-8"))
    campos = ["id", "empresa", "nome_curto", "municipio", "endereco", "reg_mapa", "sit_mapa", "ref_mapa",
              "tipo_ponto", "qualidade", "precisao", "observacao", "fonte", "ref_fonte", "titulo_fonte",
              "RG_PLAN", "bases_pct"]
    out = []
    for f in g["features"]:
        p = f["properties"]
        q = {k: p.get(k) for k in campos if p.get(k) not in (None, "")}
        m = re.search(r"processo\s+(\d{3}\.\d{3}/\d{4})", p.get("ref_fonte") or "") or \
            re.search(r"ANM\s+(\d{3}\.\d{3}/\d{4})", p.get("ref_fonte") or "")
        if m:
            q["proc_anm"] = m.group(1)
        out.append({"type": "Feature", "properties": q,
                    "geometry": {"type": "Point", "coordinates": arred(f["geometry"]["coordinates"], 6)}})
    salvar("remineralizadores.json", {"type": "FeatureCollection", "features": out})


def rodovias(pasta):
    sf = shapefile.Reader(achar(pasta, "malha_rodoviaria_go.shp"), encoding="utf-8")
    nomes = [f[0] for f in sf.fields[1:]]
    out = []
    for rec in sf.iterShapeRecords():
        p = dict(zip(nomes, rec.record))
        geo = rec.shape.__geo_interface__
        if not geo.get("coordinates"):
            continue
        g = shape(geo).simplify(0.0008)
        if g.is_empty:
            continue
        out.append({"type": "Feature",
                    "properties": {"sre": p["sre"], "go": p["go"], "classe": p["classe"], "sit": p["situacao"],
                                   "jur": p["jurisdicao"], "ini": p["inicio"], "fim": p["fim"],
                                   "km": [p["km_ini"], p["km_fim"]], "ext": p["ext"], "fed": p["federal"]},
                    "geometry": {"type": mapping(g)["type"], "coordinates": arred(mapping(g)["coordinates"])}})
    salvar("rodovias.json", {"type": "FeatureCollection", "features": out})


def regioes(pasta):
    sf = shapefile.Reader(achar(pasta, "regioes_planejamento_go.shp"), encoding="utf-8")
    nomes = [f[0] for f in sf.fields[1:]]
    out = []
    for rec in sf.iterShapeRecords():
        p = dict(zip(nomes, rec.record))
        g = shape(rec.shape.__geo_interface__).buffer(0).simplify(0.003)
        c = g.representative_point()
        out.append({"type": "Feature",
                    "properties": {"id": p["id_reg"], "nome": p["regiao"], "n_mun": p["n_mun"], "c": [round(c.y, 4), round(c.x, 4)]},
                    "geometry": {"type": mapping(g)["type"], "coordinates": arred(mapping(g)["coordinates"])}})
    salvar("regioes.json", {"type": "FeatureCollection", "features": out})

    # região de cada município (pelo código IBGE)
    reg = {r["CD_MUN"]: r["regiao"] for r in
           csv.DictReader(open(achar(pasta, "municipios_por_regiao.csv"), encoding="utf-8-sig"), delimiter=";")}
    mp = os.path.join(DADOS, "municipios.json")
    m = json.load(open(mp, encoding="utf-8"))
    for f in m["features"]:
        f["properties"]["reg"] = reg.get(f["properties"]["cod"], "")
    salvar("municipios.json", m)


def minas(pasta):
    """Minas declaradas no RAL 2025 (camada Mina da ANM), agrupadas por REG_ID."""
    from shapely.ops import unary_union
    sf = shapefile.Reader(achar(pasta, "minas_RAL_2025.shp"), encoding="utf-8")
    nomes = [f[0] for f in sf.fields[1:]]
    grupos = {}
    for rec in sf.iterShapeRecords():
        p = dict(zip(nomes, rec.record))
        g = shape(rec.shape.__geo_interface__)
        if not g.is_valid:
            g = g.buffer(0)
        grupos.setdefault(p["REG_ID"], []).append((p, g))
    procs = {f["properties"]["p"]: f for f in
             json.load(open(os.path.join(DADOS, "processos.json"), encoding="utf-8"))["features"]}
    lista = lambda t, sep: [x.strip() for x in (t or "").split(sep) if x.strip()]
    out = []
    for rid, partes in grupos.items():
        p = partes[0][0]
        geom = unary_union([g for _, g in partes]).simplify(0.00008, preserve_topology=True)
        c = geom.representative_point()
        subs = sorted({s for pp, _ in partes for s in lista(pp["SUBSTANCIA"], ";")})
        out.append({"type": "Feature",
                    "properties": {"id": rid, "nome": p["MINA"], "mun": p["MUNICIPIO"], "tit": p["TITULAR"],
                                   "subs": subs, "procs": lista(p["PROCESSOS"], ","), "evid": p["EVIDENCIA"],
                                   "n": len(partes), "ral": [pp["ID_RAL"] for pp, _ in partes],
                                   "c": [round(c.y, 5), round(c.x, 5)], "loc": "poligono",
                                   "trunc": len(p["PROCESSOS"] or "") >= 250},
                    "geometry": {"type": mapping(geom)["type"], "coordinates": arred(mapping(geom)["coordinates"], 5)}})
    # minas sem polígono no RAL: localiza pelo(s) processo(s) da ANM, quando estão na base
    for r in csv.DictReader(open(achar(pasta, "minas_sem_poligono_RAL.csv"), encoding="utf-8-sig"), delimiter=";"):
        ps = lista(r["PROCESSOS"], ",")
        gs = [shape(procs[x]["geometry"]) for x in ps if x in procs]
        props = {"id": int(r["REG_ID"]), "nome": r["MINA"], "mun": r["MUNICIPIO"], "tit": r["TITULAR"],
                 "subs": sorted({procs[x]["properties"]["subs"] for x in ps if x in procs}), "procs": ps,
                 "evid": r["EVIDENCIA"], "n": 0, "ral": [], "loc": "processo" if gs else "sem"}
        if gs:
            c = unary_union(gs).representative_point()
            props["c"] = [round(c.y, 5), round(c.x, 5)]
        out.append({"type": "Feature", "properties": props, "geometry": None})
    out.sort(key=lambda f: f["properties"]["nome"].lower())
    salvar("minas.json", {"type": "FeatureCollection", "features": out})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--remin"); ap.add_argument("--rodo"); ap.add_argument("--regioes"); ap.add_argument("--minas")
    a = ap.parse_args()
    if a.remin: remineralizadores(a.remin)
    if a.rodo: rodovias(a.rodo)
    if a.regioes: regioes(a.regioes)
    if a.minas: minas(a.minas)
