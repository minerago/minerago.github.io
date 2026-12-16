#!/usr/bin/env python3
"""
Minera GO - converte as camadas extras para o site.

Entradas (pastas extraídas dos .zip):
  --remin   pasta com remineralizadores_goias.geojson  (MAPA/SIPEAGRO)
  --rodo    pasta com malha_rodoviaria_go.shp          (GOINFRA / SRE)
  --regioes pasta com regioes_planejamento_go.shp e municipios_por_regiao.csv (IMB)
  --minas   pasta com minas_RAL_2025.shp e minas_sem_poligono_RAL.csv (ANM, RAL 2025)
  --geo2008 / --geooeste  pastas dos SIGs de geologia do SGB/CPRM (litologia + estilo .qml)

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
    from shapely.validation import make_valid
    goias = unary_union([make_valid(shape(f["geometry"])) for f in
                         json.load(open(os.path.join(DADOS, "municipios.json"), encoding="utf-8"))["features"]]).buffer(0.02)
    out = []
    for rid, partes in grupos.items():
        p = partes[0][0]
        geom = unary_union([g for _, g in partes]).simplify(0.00008, preserve_topology=True)
        if not goias.intersects(geom):
            # polígono declarado fora de Goiás (erro de declaração): posiciona pelos processos citados
            ps = lista(p["PROCESSOS"], ",")
            gs = [shape(procs[x]["geometry"]) for x in ps if x in procs]
            c = unary_union(gs).representative_point() if gs else None
            subs = sorted({s for pp, _ in partes for s in lista(pp["SUBSTANCIA"], ";")})
            props = {"id": rid, "nome": p["MINA"], "mun": p["MUNICIPIO"], "tit": p["TITULAR"], "subs": subs,
                     "procs": ps, "evid": p["EVIDENCIA"], "n": 0, "ral": [pp["ID_RAL"] for pp, _ in partes],
                     "loc": "processo" if gs else "sem", "fora": True}
            if c is not None:
                props["c"] = [round(c.y, 5), round(c.x, 5)]
            print("polígono fora de Goiás:", p["MINA"], "->", props["loc"])
            out.append({"type": "Feature", "properties": props, "geometry": None})
            continue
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


def geologia(shp, qml, encoding, saida, tolerancia, titulo, escala, fonte):
    """Litologia (SGB/CPRM) com as cores do estilo oficial (.qml) que vem no SIG."""
    import xml.etree.ElementTree as ET
    from shapely.ops import unary_union
    rend = ET.parse(qml).getroot().find(".//renderer-v2")
    cor_sym = {}
    for sym in rend.findall("./symbols/symbol"):
        for lay in sym.findall("./layer"):
            if lay.get("class") == "SimpleFill":
                prop = {p.get("k"): p.get("v") for p in lay.findall("./prop")}
                if "color" not in prop:  # QGIS novo guarda em <Option>
                    prop = {o.get("name"): o.get("value") for o in lay.findall(".//Option[@name]")}
                r, g, b = [int(x) for x in prop["color"].split(",")[:3]]
                cor_sym[sym.get("name")] = f"#{r:02x}{g:02x}{b:02x}"
                break
    cor = {c.get("value"): cor_sym[c.get("symbol")] for c in rend.findall(".//categories/category")}
    sf = shapefile.Reader(shp, encoding=encoding, encodingErrors="replace")
    nomes = [f[0] for f in sf.fields[1:]]
    geoms, info = {}, {}
    t = lambda v: str(v or "").strip()
    for rec in sf.iterShapeRecords():
        p = dict(zip(nomes, rec.record))
        sg = t(p["SIGLA_UNID"])
        g = shape(rec.shape.__geo_interface__)
        geoms.setdefault(sg, []).append(g if g.is_valid else g.buffer(0))
        if sg not in info:
            idade = lambda a, b: " – ".join(x for x in dict.fromkeys([t(a), t(b)]) if x)
            info[sg] = {"nome": t(p["NOME_UNIDA"]), "hier": t(p["HIERARQUIA"]),
                        "era": idade(p["ERA_MAXIMA"], p["ERA_MINIMA"]),
                        "periodo": idade(p["PERIODO_MA"], p["PERIODO_MI"]),
                        "ma": [t(p["IDADE_MAX"]), t(p["IDADE_MIN"])],
                        "lito": ", ".join(x for x in [t(p["LITOTIPO1"]), t(p["LITOTIPO2"])] if x),
                        "classe": t(p["CLASSE_R_1"]) or t(p["CLASSE_ROC"]),
                        "sub": t(p["BB_SUBCL_1"]) or t(p["BB_SUBCLAS"]),
                        "cor": cor.get(sg, "#cccccc")}
    feats = []
    for sg, gs in geoms.items():
        u = unary_union(gs).simplify(tolerancia, preserve_topology=True)
        if u.is_empty:
            continue
        feats.append({"type": "Feature", "properties": {"s": sg},
                      "geometry": {"type": mapping(u)["type"], "coordinates": arred(mapping(u)["coordinates"])}})
    salvar(saida, {"type": "FeatureCollection", "titulo": titulo, "escala": escala, "fonte": fonte,
                   "unidades": info, "features": feats})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--remin"); ap.add_argument("--rodo"); ap.add_argument("--regioes"); ap.add_argument("--minas")
    ap.add_argument("--geo2008", help="pasta do SIG Geologia de Goiás 2008 (SGB/CPRM)")
    ap.add_argument("--geooeste", help="pasta do SIG Oeste de Goiás integrado (SGB/CPRM)")
    a = ap.parse_args()
    if a.remin: remineralizadores(a.remin)
    if a.rodo: rodovias(a.rodo)
    if a.regioes: regioes(a.regioes)
    if a.minas: minas(a.minas)
    if a.geo2008:
        b = achar(a.geo2008, "goias_lito.shp")[:-4]
        geologia(b + ".shp", b + ".qml", "latin1", "geo_goias2008.json", 0.0015,
                 "Geologia de Goiás (2008)", "1:500.000",
                 "SGB/CPRM - Mapa Geológico e de Recursos Minerais do Estado de Goiás, SIG 2008")
    if a.geooeste:
        b = achar(a.geooeste, "oeste_de_goias_lito.shp")[:-4]
        geologia(b + ".shp", b + ".qml", "utf-8", "geo_oeste.json", 0.0008,
                 "Geologia e Metalogenia do Oeste de Goiás", "1:250.000",
                 "SGB/CPRM - Projeto Geologia e Metalogenia do Oeste de Goiás, 2020")
