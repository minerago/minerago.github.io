#!/usr/bin/env python3
"""
Minera GO - converte as camadas ambientais e de território para o site.

Uso:
    python scripts/camadas_ambiente.py --pasta PASTA_COM_OS_SHAPES_EXTRAIDOS

A pasta deve conter as subpastas do pacote "Shapes_Goias_19_Camadas_Adicionais"
(cada .zip extraído na sua própria pasta). Cores oficiais:
  solos            -> IBGE/BDiA, estilos das folhas SD22, SD23, SE22 e SE23 (scripts/cores_solos_ibge.json)
  biomas           -> IBGE, mapa de biomas 2025
  aquíferos, geomorfologia, UCs, RPPN, urbanas, nascentes, ferrovias, sítios -> SIGA/SEMAD-GO (geoserver)
  drenagem, cavernas -> IBGE, base cartográfica contínua (BC250)
  áreas prioritárias -> escala de importância biológica (MMA), sem arquivo de estilo oficial encontrado

Dependências: pip install shapely pyshp
"""
import argparse, collections, glob, json, math, os
import shapefile
from shapely.geometry import shape, mapping, LineString, MultiLineString, Point, box
from shapely.ops import unary_union
from shapely.validation import make_valid

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "data")


# ---------------------------------------------------------------- utilidades
def arred(c, n=4):
    if isinstance(c[0], (int, float)):
        return [round(c[0], n), round(c[1], n)]
    return [arred(x, n) for x in c]


def geo(g, n=4):
    m = mapping(g)
    return {"type": m["type"], "coordinates": arred(m["coordinates"], n)}


def salvar(nome, obj):
    caminho = os.path.join(DADOS, nome)
    os.makedirs(os.path.dirname(caminho), exist_ok=True)
    json.dump(obj, open(caminho, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    return os.path.getsize(caminho)


def ler(pasta, nome):
    shp = glob.glob(os.path.join(pasta, "**", nome + ".shp"), recursive=True)
    if not shp:
        raise SystemExit(f"Não achei {nome}.shp em {pasta}")
    base = shp[0][:-4]
    enc = open(base + ".cpg").read().strip() if os.path.exists(base + ".cpg") else "latin1"
    r = shapefile.Reader(shp[0], encoding=enc, encodingErrors="replace")
    campos = [f[0] for f in r.fields[1:]]
    for sr in r.iterShapeRecords():
        p = {k: (str(v).strip() if v is not None else "") for k, v in zip(campos, sr.record)}
        gi = sr.shape.__geo_interface__
        if not gi.get("coordinates"):
            continue
        yield p, gi


def poligono(gi):
    g = shape(gi)
    if not g.is_valid:
        g = make_valid(g)
        g = unary_union([x for x in getattr(g, "geoms", [g]) if x.geom_type in ("Polygon", "MultiPolygon")])
    return g


def agrupar(registros, chave, tol):
    """Une os polígonos de mesma chave e simplifica."""
    grupos, info = collections.defaultdict(list), {}
    for p, gi in registros:
        k = chave(p)
        grupos[k].append(poligono(gi))
        info.setdefault(k, p)
    out = []
    for k, gs in grupos.items():
        u = unary_union(gs).simplify(tol, preserve_topology=True)
        if not u.is_empty:
            out.append((k, info[k], u))
    return out


def limpa(v):
    v = (v or "").replace("\n", " ").strip()
    return "" if v in ("None", "nan") else " ".join(v.split())


# ---------------------------------------------------------------- camadas
def solos(pasta):
    cores = json.load(open(os.path.join(RAIZ, "scripts", "cores_solos_ibge.json"), encoding="utf-8"))
    alias = {"Corpo d'água continental": "Corpos d`água continental", "Área Urbana": "Área urbana"}

    def cor(leg):
        c = cores.get(alias.get(leg, leg), {})
        if not c:
            return "#cccccc"
        return collections.Counter(c.values()).most_common(1)[0][0]  # cor que se repete entre as folhas

    regs = list(ler(pasta, "Pedologia_GO_IBGE_2026_250mil"))
    unid, feats = {}, []
    for k, p, g in agrupar(regs, lambda p: p["nom_unidad"] or p["legenda"], 0.0012):
        leg = alias.get(p["legenda"], p["legenda"])
        unid[k] = {"leg": leg, "cor": cor(p["legenda"]), "ordem": limpa(p["ordem"]),
                   "comp": limpa(p["componente"]), "textura": limpa(p["textura"]), "relevo": limpa(p["relevo"]),
                   "horiz": limpa(p["horizonte"]), "pedreg": limpa(p["pedregosid"]), "rochos": limpa(p["rochosidad"]),
                   "incl": "; ".join(x for x in (limpa(p["inclu_p1"]), limpa(p["inclu_p2"]), limpa(p["inclu_p3"])) if x)}
        feats.append({"type": "Feature", "properties": {"s": k}, "geometry": geo(g)})
    return salvar("solos.json", {"type": "FeatureCollection", "titulo": "Solos (IBGE)", "escala": "1:250.000",
                                 "fonte": "IBGE / BDiA - Pedologia 1:250.000, 2026", "unidades": unid, "features": feats})


AQUIF = {"Agua": "#3786e8", "AqAB": "#3d8dea", "AqSF": "#4394ec", "SAAG": "#4a9ced", "SAAQ": "#51a3ee", "SAAR": "#59a9ef",
         "SAAX": "#62b0ef", "SABAU": "#6bb7ee", "SABc": "#75bded", "SABf": "#80c3ec", "SABfc": "#8cc8eb", "SACA": "#98cde9",
         "SACcf": "#a5d2e7", "SACf": "#b3d6e6", "SACH": "#c1dae4", "SACNE": "#d0dde1", "SACNW": "#dfdfdf", "SACSE": "#e1dfd0",
         "SACW": "#e2ddc1", "SAF": "#e3dbb2", "SAG": "#e3d7a3", "SAGB": "#e2d394", "SAOC": "#e0ce85", "SAPa": "#dec877",
         "SAPG": "#dbc269", "SAPppc": "#d7bb5c", "SAPr1q1": "#d3b350", "SAPr3q3": "#ceab44", "SAPr4": "#c8a23a",
         "SAPsa": "#c29930", "SASG": "#bc9027", "SASM": "#b4871f", "SAU": "#ad7d18"}


def aquiferos(pasta):
    regs = list(ler(pasta, "Aquiferos_GO_SIGASemad"))
    litos = collections.defaultdict(collections.Counter)
    for p, _ in regs:
        litos[p["SIMBOL"] or "Agua"][limpa(p["LITOLOGIA"])] += 1
    unid, feats = {}, []
    for k, p, g in agrupar(regs, lambda p: p["SIMBOL"] or "Agua", 0.0012):
        unid[k] = {"leg": limpa(p["SISTEMA_AQ"]) or "Massa d'água", "cor": AQUIF.get(k, "#cccccc"),
                   "prov": limpa(p["PROVINCIAS"]), "dom": limpa(p["DOMINIO"]),
                   "lito": ", ".join(x for x, _ in litos[k].most_common(3) if x)}
        feats.append({"type": "Feature", "properties": {"s": k}, "geometry": geo(g)})
    return salvar("aquiferos.json", {"type": "FeatureCollection", "titulo": "Sistemas aquíferos", "escala": "",
                                     "fonte": "SIGA / SEMAD-GO - Sistemas Aquíferos", "unidades": unid, "features": feats})


GEOMORF = {"Agradacao": "#ffed6f", "Estruturais": "#ccebc5", "Massa d'agua": "#bc80bd", "MC": "#fccde5", "SRAI": "#b3de69",
           "SRAII": "#fdb462", "SRAIII": "#80b1d3", "SRAIV": "#bebada", "ZER": "#ffffb3"}
GEOMORF_NOME = {"Agradacao": "Agradação", "Estruturais": "Estruturais", "Massa d'agua": "Massa d'água",
                "MC": "Morros e colinas (MC)", "SRAI": "Superfície Regional de Aplainamento I", "SRAII": "Superfície Regional de Aplainamento II",
                "SRAIII": "Superfície Regional de Aplainamento III", "SRAIV": "Superfície Regional de Aplainamento IV",
                "ZER": "Zona de erosão recuante (ZER)"}


def geomorfologia(pasta):
    regs = list(ler(pasta, "Geomorfologia_GO_SIGASemad"))
    unid, feats = {}, []
    for k, p, g in agrupar(regs, lambda p: p["UNIDADE"] or p["CATEGORIAS"], 0.0012):
        cat = p["CATEGORIAS"]
        unid[k] = {"leg": limpa(p["LEGENDA"]) or GEOMORF_NOME.get(cat, cat), "cor": GEOMORF.get(cat, "#cccccc"),
                   "cat": GEOMORF_NOME.get(cat, cat), "sist": limpa(p["SISTEMA"]), "dis": limpa(p["DISSECACAO"])}
        feats.append({"type": "Feature", "properties": {"s": k}, "geometry": geo(g)})
    return salvar("geomorfologia.json", {"type": "FeatureCollection", "titulo": "Geomorfologia", "escala": "",
                                         "fonte": "SIGA / SEMAD-GO - Unidades Geomorfológicas", "unidades": unid,
                                         "categorias": {GEOMORF_NOME[k]: v for k, v in GEOMORF.items()}, "features": feats})


def biomas(pasta):
    cor = {"Cerrado": "#ffc0a8", "Mata Atlântica": "#d6ffa8"}  # IBGE, mapa de biomas 2025
    unid, feats = {}, []
    for k, p, g in agrupar(ler(pasta, "Biomas_GO_IBGE_250mil"), lambda p: p["Bioma"], 0.002):
        unid[k] = {"leg": k, "cor": cor.get(k, "#ddd")}
        feats.append({"type": "Feature", "properties": {"s": k}, "geometry": geo(g)})
    return salvar("biomas.json", {"type": "FeatureCollection", "titulo": "Biomas (IBGE)", "escala": "1:250.000",
                                  "fonte": "IBGE 1:250.000", "unidades": unid, "features": feats})


def ucs(pasta):
    """Parques federais/estaduais + UCs de uso sustentável + RPPNs + Parque Serra da Areia, sem repetir."""
    vistos, feats, unid = set(), [], {}

    def add(chave, props, g):
        g = g.simplify(0.0004, preserve_topology=True)
        unid[chave] = props
        feats.append({"type": "Feature", "properties": {"s": chave}, "geometry": geo(g, 5)})

    n = 0
    arquivos = ["Parques_Federais_Estaduais_GO", "UCs_Uso_Sustentavel_GO"]
    if glob.glob(os.path.join(pasta, "**", "APAs_GO.shp"), recursive=True):
        arquivos.append("APAs_GO")  # complementa com APAs que não vieram no pacote principal
    for arq in arquivos:
        for p, gi in ler(pasta, arq):
            cod = p["COD_FONTE"] or p["NOME_UC"]
            if cod in vistos:
                continue
            vistos.add(cod)
            grupo = "PI" if p["GRUPO"].upper().startswith(("PI", "PROTE")) else "US"
            n += 1
            add(f"uc{n}", {"leg": limpa(p["NOME_UC"]), "cat": limpa(p["CATEGORIA"]), "esf": limpa(p["ESFERA"]),
                           "grp": grupo, "mun": limpa(p["MUNICIPIO"]), "ato": limpa(p["ATO_LEGAL"]),
                           "cor": "#2b9c25" if grupo == "PI" else "#b2e466"}, poligono(gi))
    for p, gi in ler(pasta, "RPPNs_Estaduais_GO_CEUC"):
        n += 1
        add(f"uc{n}", {"leg": limpa(p["nomeunidad"]).title(), "cat": "Reserva Particular do Patrimônio Natural (RPPN)",
                       "esf": "Estadual", "grp": "RPPN", "mun": "", "ato": f"Registro {limpa(p['dataregist'])}",
                       "cor": "#207401"}, poligono(gi))
    g = unary_union([poligono(gi) for _, gi in ler(pasta, "Parque_Serra_da_Areia_SIEG")])
    n += 1
    add(f"uc{n}", {"leg": "Parque Municipal Serra da Areia", "cat": "Parque municipal", "esf": "Municipal", "grp": "PI",
                   "mun": "Aparecida de Goiânia", "ato": "", "cor": "#417505"}, g)
    return salvar("ucs.json", {"type": "FeatureCollection", "titulo": "Unidades de conservação", "escala": "",
                               "fonte": "SIGA / SEMAD-GO (CEUC, CNUC, ICMBio) e IMB/SIEG", "unidades": unid, "features": feats})


PRIOR = {"Extremamente Alta": "#d7301f", "Muito Alta": "#fc8d59", "Alta": "#fdcc8a"}


def prioritarias(pasta):
    feats, unid, n = [], {}, 0
    for p, gi in ler(pasta, "Areas_Prioritarias_Cerrado_GO"):
        n += 1
        imp = p["Import_bio"]
        acoes = ", ".join(x for x in (p["Acao1"], p["Acao2"], p["Acao3"], p["Acao4"]) if x)
        unid[f"p{n}"] = {"leg": limpa(p["NOME"]), "cod": p["COD_area"], "imp": imp, "pri": p["Prior_acao"].replace("Muita", "Muito"),
                         "acoes": acoes, "bioma": "Cerrado", "cor": PRIOR.get(imp, "#fee8c8")}
        feats.append({"type": "Feature", "properties": {"s": f"p{n}"}, "geometry": geo(poligono(gi).simplify(0.001, preserve_topology=True))})
    for p, gi in ler(pasta, "Areas_Prioritarias_Mata_Atlantica_GO"):
        n += 1
        imp = p["ImportBio_"]
        unid[f"p{n}"] = {"leg": f"Área {p['COD_area']}", "cod": p["COD_area"], "imp": imp, "pri": p["Prioridade"],
                         "acoes": "", "bioma": "Mata Atlântica", "cor": PRIOR.get(imp, "#fee8c8")}
        feats.append({"type": "Feature", "properties": {"s": f"p{n}"}, "geometry": geo(poligono(gi).simplify(0.001, preserve_topology=True))})
    return salvar("prioritarias.json", {"type": "FeatureCollection", "titulo": "Áreas prioritárias para a biodiversidade (MMA)",
                                        "escala": "", "fonte": "MMA - Áreas Prioritárias, 2ª atualização", "unidades": unid,
                                        "categorias": PRIOR, "features": feats})


def urbanas(pasta):
    g = unary_union([poligono(gi) for _, gi in ler(pasta, "Areas_Urbanas_GO_2025")]).simplify(0.0002, preserve_topology=True)
    return salvar("urbanas.json", {"type": "Feature", "properties": {}, "geometry": geo(g, 5)})


def ferrovias(pasta):
    feats = []
    for p, gi in ler(pasta, "Ferrovias_GO_SIGASemad"):
        g = shape(gi).simplify(0.0003)
        feats.append({"type": "Feature", "properties": {"nome": limpa(p["Nome"]) or "Ferrovia", "conc": limpa(p["Concession"])},
                      "geometry": geo(g, 5)})
    return salvar("ferrovias.json", {"type": "FeatureCollection", "features": feats})


def pontos(pasta, arq, saida, props):
    feats = []
    for p, gi in ler(pasta, arq):
        g = shape(gi)
        pt = g if g.geom_type == "Point" else g.representative_point() if not g.is_empty else None
        if pt is None:
            continue
        feats.append([round(pt.y, 5), round(pt.x, 5), props(p)])
    return salvar(saida, feats)


def estruturas(pasta):
    """Símbolos estruturais: traço na direção (azimute), tique no sentido do mergulho."""
    out = []
    for p, gi in ler(pasta, "Estruturas_Geologicas_GO_SIEG_2009"):
        x, y = gi["coordinates"][:2] if gi["type"] == "Point" else gi["coordinates"][0][:2]
        try:
            az = float(p["AZIMUTE"] or 0)
        except ValueError:
            az = 0
        try:
            mg = int(float(p["MERGULHO"] or 0))
        except ValueError:
            mg = 0
        out.append([round(y, 5), round(x, 5), round(az), mg, p["GRUPO"], p["TIPO"], p["SENTIDO"]])
    return salvar("estruturas.json", out)


def drenagem(pasta, passo=1.0):
    """Rios e ribeirões para a visão geral + todos os cursos em blocos de 1 grau para o zoom de detalhe."""
    principais = collections.defaultdict(list)
    blocos = collections.defaultdict(list)
    for p, gi in ler(pasta, "Drenagem_GO_IBGE_2022_100mil"):
        nome = limpa(p["nome"])
        g = shape(gi)
        if nome.startswith(("Rio ", "Ribeirão ")):
            principais[nome].append(g)
        s = g.simplify(0.00025)
        c = s.centroid
        k = (math.floor(c.x / passo), math.floor(c.y / passo))
        blocos[k].append([nome, arred(list(map(list, s.coords)) if s.geom_type == "LineString"
                                      else [list(map(list, ls.coords)) for ls in s.geoms], 4)])
    feats = []
    for nome, gs in principais.items():
        u = unary_union(gs).simplify(0.002)
        feats.append({"type": "Feature", "properties": {"n": nome, "rio": nome.startswith("Rio ")}, "geometry": geo(u)})
    tam = salvar("drenagem_principal.json", {"type": "FeatureCollection", "features": feats})
    indice = []
    for (bx, by), linhas in blocos.items():
        nome = f"drenagem/{bx}_{by}.json"
        tam += salvar(nome, linhas)
        indice.append([bx, by])
    salvar("drenagem/indice.json", {"passo": passo, "blocos": indice})
    return tam


def nascentes(pasta, passo=1.0):
    blocos = collections.defaultdict(list)
    for p, gi in ler(pasta, "Nascentes_GO_FBDS_SIGASemad"):
        x, y = gi["coordinates"][:2]
        blocos[(math.floor(x / passo), math.floor(y / passo))].append([round(y, 5), round(x, 5)])
    tam, indice = 0, []
    for (bx, by), pts in blocos.items():
        tam += salvar(f"nascentes/{bx}_{by}.json", pts)
        indice.append([bx, by, len(pts)])
    salvar("nascentes/indice.json", {"passo": passo, "blocos": indice, "total": sum(i[2] for i in indice)})
    return tam


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--pasta", required=True)
    ap.add_argument("--so", help="lista de camadas separadas por vírgula (padrão: todas)")
    a = ap.parse_args()
    tarefas = {
        "solos": solos, "aquiferos": aquiferos, "geomorfologia": geomorfologia, "biomas": biomas, "ucs": ucs,
        "prioritarias": prioritarias, "urbanas": urbanas, "ferrovias": ferrovias, "estruturas": estruturas,
        "cavernas": lambda d: pontos(d, "Cavernas_GO_ICMBio_2026", "cavernas.json",
                                     lambda p: [limpa(p["nome"]), limpa(p["municipio"]), p["num_canie"], p["nvl_valida"]]),
        "sitios": lambda d: pontos(d, "Sitios_Arqueologicos_GO_IPHAN", "sitios.json",
                                   lambda p: [limpa(p["identifica"]), limpa(p["ds_classif"]), limpa(p["ds_tipo_be"]),
                                              p["co_iphan"], limpa(p["sintese_be"])[:300]]),
        "drenagem": drenagem, "nascentes": nascentes,
    }
    escolha = a.so.split(",") if a.so else list(tarefas)
    for k in escolha:
        print(f"{k:14s} {tarefas[k](a.pasta) // 1024:>8} KB")
