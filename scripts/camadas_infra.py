#!/usr/bin/env python3
"""
Minera GO - converte as camadas da ANM, ANA, INCRA e EPE para o site.

Uso:
    python scripts/camadas_infra.py --pasta PASTA_COM_OS_SHAPES_EXTRAIDOS [--so bloqueios,agua,...]

A pasta deve conter as subpastas do pacote "Shapes_Goias_ANM_ANA_INCRA_EPE" (cada .zip extraído na
sua própria pasta). Cores oficiais:
  bloqueios, reservas garimpeiras, assentamentos, massas d'água -> ANM / SIGMINE (geo.anm.gov.br, ArcGIS)
  linhas de transmissão e subestações                            -> EPE, Webmap EPE (gisepeprd2.epe.gov.br)
  regiões hidrográficas (ANA)                                    -> sem estilo oficial; tons claros por mesorregião

Dependências: pip install shapely pyshp
"""
import argparse, json, os, sys
from shapely.geometry import shape
from shapely.ops import unary_union

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from camadas_ambiente import DADOS, geo, salvar, ler, poligono, limpa  # noqa: E402


def goias():
    d = json.load(open(os.path.join(DADOS, "goias.json"), encoding="utf-8"))
    fs = d["features"] if "features" in d else [d]
    return unary_union([shape(f["geometry"]) for f in fs])


GO = None


def no_estado(g):
    return g.intersects(GO)


def _sem_acento(t):
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", t.upper()) if unicodedata.category(c) != "Mn").replace("'", " ")


_MUN = None


def municipio(t):
    """Nome do município com acentos, como está em data/municipios.json."""
    global _MUN
    if _MUN is None:
        d = json.load(open(os.path.join(DADOS, "municipios.json"), encoding="utf-8"))
        _MUN = {_sem_acento(f["properties"]["nome"]): f["properties"]["nome"] for f in d["features"]}
    t = limpa(t)
    return _MUN.get(_sem_acento(t), t.title())


def num(v, casas=0):
    try:
        return round(float(str(v).replace(",", ".")), casas)
    except ValueError:
        return None


def data_br(v):
    v = limpa(v)
    if len(v) == 10 and v[4] == "-":  # 2000-05-18
        return f"{v[8:10]}/{v[5:7]}/{v[:4]}"
    return v


def colecao(arquivo, titulo, fonte, unid, feats, **extra):
    return salvar(arquivo, {"type": "FeatureCollection", "titulo": titulo, "escala": "", "fonte": fonte,
                            "unidades": unid, **extra, "features": feats})


# ---------------------------------------------------------------- ANM
def bloqueios(pasta):
    unid, feats = {}, []
    for i, (p, gi) in enumerate(ler(pasta, "Bloqueios_ANM_GO"), 1):
        g = poligono(gi)
        if not no_estado(g):
            continue
        unid[f"b{i}"] = {"leg": limpa(p["NMBloqueio"]), "inst": limpa(p["NMInstitui"]), "data": data_br(p["DTBloqueio"]),
                         "area": num(p["QTAreaHA"], 2), "cat": limpa(p["CATEGORIA"]), "restr": limpa(p["RESTRICAO"]),
                         "cor": "#de9e66", "borda": "#000000"}
        feats.append({"type": "Feature", "properties": {"s": f"b{i}"},
                      "geometry": geo(g.simplify(0.0002, preserve_topology=True), 5)})
    return colecao("bloqueios.json", "Áreas de bloqueio (ANM)", "ANM / SIGMINE", unid, feats)


def garimpeiras(pasta):
    unid, feats = {}, []
    for i, (p, gi) in enumerate(ler(pasta, "Reservas_Garimpeiras_ANM_GO"), 1):
        g = poligono(gi)
        unid[f"r{i}"] = {"leg": "Reserva Garimpeira " + limpa(p["NMReservaG"]), "doc": limpa(p["DSDocument"]),
                         "area": num(p["QTAreaHA"], 2), "restr": limpa(p["RESTRICAO"]), "cor": "#4c0073", "borda": "#6e6e6e"}
        feats.append({"type": "Feature", "properties": {"s": f"r{i}"},
                      "geometry": geo(g.simplify(0.0002, preserve_topology=True), 5)})
    return colecao("garimpeiras.json", "Reservas garimpeiras (ANM)", "ANM / SIGMINE", unid, feats)


# ---------------------------------------------------------------- INCRA
FASE_PA = {"1": "Pré-projeto", "2": "Em obtenção", "3": "Criado", "4": "Em instalação", "5": "Em estruturação",
           "6": "Em consolidação", "7": "Consolidado"}


def assentamentos(pasta):
    unid, feats = {}, []
    for i, (p, gi) in enumerate(ler(pasta, "Assentamentos_INCRA_GO"), 1):
        g = poligono(gi)
        if not no_estado(g):
            continue
        unid[f"a{i}"] = {"leg": limpa(p["nome_proje"]), "cod": limpa(p["cd_sipra"]), "mun": municipio(p["municipio"]),
                         "area": num(p["area_hecta"], 2), "cap": num(p["capacidade"]), "fam": num(p["num_famili"]),
                         "fase": FASE_PA.get(limpa(p["fase"]), limpa(p["fase"])), "criacao": limpa(p["data_de_cr"]),
                         "obt": limpa(p["forma_obte"]), "cor": "#ffdeaf", "borda": "#e69800"}
        feats.append({"type": "Feature", "properties": {"s": f"a{i}"},
                      "geometry": geo(g.simplify(0.0003, preserve_topology=True), 5)})
    return colecao("assentamentos.json", "Assentamentos (INCRA)", "INCRA, distribuição SIGA / SEMAD-GO", unid, feats)


# ---------------------------------------------------------------- ANA
def massas_agua(pasta):
    unid, feats = {"sem": {"leg": "Massas d'água sem nome", "cor": "#97dbf2", "borda": "#4065eb"}}, []
    for i, (p, gi) in enumerate(ler(pasta, "Massas_Dagua_ANA_GO"), 1):
        g = poligono(gi)
        if not no_estado(g):
            continue
        nome = limpa(p["NOORIGINAL"])
        k = f"m{i}" if nome else "sem"
        if nome:
            unid[k] = {"leg": nome, "area": round(g.area * 1.23e4, 2), "cor": "#97dbf2", "borda": "#4065eb"}
        feats.append({"type": "Feature", "properties": {"s": k},
                      "geometry": geo(g.simplify(0.0002, preserve_topology=True), 5)})
    return colecao("massas_agua.json", "Massas d'água (ANA)", "ANA / SNIRH", unid, feats)


MESO_COR = {}
TONS = ["#cfe3f3", "#d9efd2", "#f3e6c9", "#e5d8f0", "#f6d5d5", "#d5f0ee"]


def bacias(pasta):
    meso = {limpa(p["DME_CD"]): limpa(p["DME_NM"]) for p, _ in ler(pasta, "Meso_Regioes_Hidrograficas_ANA_GO")}
    cats = {}
    for j, (cd, nm) in enumerate(sorted(meso.items(), key=lambda x: x[1])):
        cats[nm] = TONS[j % len(TONS)]
    unid, feats = {}, []
    for i, (p, gi) in enumerate(ler(pasta, "Micro_Regioes_Hidrograficas_ANA_GO"), 1):
        g = poligono(gi).intersection(GO)
        if g.is_empty:
            continue
        m = meso.get(limpa(p["DMI_DME_CD"]), "")
        unid[f"h{i}"] = {"leg": limpa(p["DMI_NM"]), "cod": limpa(p["DMI_CD"]), "meso": m,
                         "area": num(p["DMI_AR_KM2"]), "cor": cats.get(m, "#e6eef5"), "borda": "#2b6aa3"}
        feats.append({"type": "Feature", "properties": {"s": f"h{i}"},
                      "geometry": geo(g.simplify(0.002, preserve_topology=True), 4)})
    return colecao("bacias.json", "Regiões hidrográficas (ANA)", "ANA / SNIRH · divisão hidrográfica nacional",
                   unid, feats, categorias=cats)


# ---------------------------------------------------------------- EPE
def linhas(pasta):
    feats = []
    for arq, sit in (("Linhas_Transmissao_Existentes_EPE_GO", "E"), ("Linhas_Transmissao_Planejadas_EPE_GO", "P")):
        for p, gi in ler(pasta, arq):
            g = shape(gi).simplify(0.0003)
            ano = limpa(p.get("Ano_Opera") or p.get("Ano_Planej") or "").split(".")[0]
            feats.append({"type": "Feature", "properties": {
                "nome": limpa(p["Nome"]), "kv": num(p["Tensao"]), "sit": sit, "ano": ano,
                "conc": limpa(p.get("Concession", "")), "km": num(p["Extensao"], 1)}, "geometry": geo(g, 5)})
    return salvar("linhas_transmissao.json", {"type": "FeatureCollection", "features": feats})


def subestacoes(pasta):
    out = []
    for arq, sit in (("Subestacoes_Existentes_EPE_GO", "E"), ("Subestacoes_Planejadas_EPE_GO", "P")):
        for p, gi in ler(pasta, arq):
            x, y = gi["coordinates"][:2]
            out.append([round(y, 5), round(x, 5), limpa(p["Nome"]), limpa(p["Tensao"]), sit,
                        limpa(p["Ano_Opera"]).split(".")[0], limpa(p["Concession"])])
    return salvar("subestacoes.json", out)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--pasta", required=True)
    ap.add_argument("--so", help="lista de camadas separadas por vírgula (padrão: todas)")
    a = ap.parse_args()
    GO = goias()
    tarefas = {"bloqueios": bloqueios, "garimpeiras": garimpeiras, "assentamentos": assentamentos,
               "agua": massas_agua, "bacias": bacias, "linhas": linhas, "subestacoes": subestacoes}
    for k in (a.so.split(",") if a.so else list(tarefas)):
        print(f"{k:14s} {tarefas[k](a.pasta) // 1024:>8} KB")
