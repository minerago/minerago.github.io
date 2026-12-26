#!/usr/bin/env python3
"""
Minera GO - cruza cada processo com as camadas de restrição e grava data/restricoes.json.

Roda sozinho no fim de scripts/atualizar.py (todo dia, no GitHub) e também pode ser rodado à mão:
    python scripts/restricoes.py

O que é verificado para cada processo:
  - sobreposição (% da área do processo): unidades de conservação, terras indígenas, quilombolas,
    áreas de bloqueio e reservas garimpeiras da ANM, assentamentos do INCRA, massas d'água;
  - proximidade: terras indígenas e quilombolas até 10 km; unidades de conservação até 3 km;
  - cavernas a até 250 m do polígono e sítios arqueológicos dentro dele.
É um cruzamento simplificado (contornos de ~30 m), para triagem; não substitui análise oficial.
Cada item: [camada, índice do nome, % do processo sobreposto, distância em km (vizinhança), hectares sobrepostos].

Formato: {"base": data, "n": {camada: [nomes]}, "r": {processo: [[camada, índice do nome, %, km], ...]}}
  % = null quando é só proximidade; km = null quando sobrepõe. Para cavernas e sítios, % = quantidade.
"""
import json, math, os
import numpy as np
import shapely
from shapely.geometry import shape, Point
from shapely.ops import unary_union
from shapely.strtree import STRtree
from shapely.validation import make_valid

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "data")
KX, KY = 111.32 * math.cos(math.radians(-16)), 110.57  # km por grau no centro de Goiás


def km(g):
    return shapely.transform(g, lambda c: c * np.array([KX, KY]))


def valido(gi):
    g = shape(gi)
    if g.is_valid:
        return g
    try:
        g = make_valid(g)
    except Exception:
        g = g.buffer(0)
    partes = [x for x in getattr(g, "geoms", [g]) if x.geom_type in ("Polygon", "MultiPolygon")]
    return unary_union(partes) if partes else g.buffer(0)


def abrir(nome):
    caminho = os.path.join(DADOS, nome)
    return json.load(open(caminho, encoding="utf-8")) if os.path.exists(caminho) else None


# camada do site (chave GEO), arquivo, distância máxima em km (0 = só sobreposição), filtro de nome
POLIGONOS = [
    ("ucs", "ucs.json", 3),
    ("ti", "terras_indigenas.json", 10),
    ("quil", "quilombolas.json", 10),
    ("bloq", "bloqueios.json", 0),
    ("garimp", "garimpeiras.json", 0),
    ("assent", "assentamentos.json", 0),
    ("agua", "massas_agua.json", 0),
]


def gerar():
    procs = abrir("processos.json")
    nomes, saida = {}, {}
    camadas = []
    for k, arq, dist in POLIGONOS:
        d = abrir(arq)
        if not d or "features" not in d or "unidades" not in d:
            raise ValueError(f"Camada de restrição ausente/inválida: {arq}")
        lista, geoms, idx = [], [], []
        for f in d["features"]:
            s = f["properties"]["s"]
            u = d["unidades"].get(s, {})
            nome = u.get("leg") or s
            if k == "agua" and s == "sem":
                nome = "Massa d'água sem nome"
            if nome not in lista:
                lista.append(nome)
            g = km(valido(f["geometry"]))
            geoms.append(g)
            idx.append(lista.index(nome))
        nomes[k] = lista
        camadas.append((k, dist, STRtree(geoms), geoms, idx))

    cav = abrir("cavernas.json")
    sit = abrir("sitios.json")
    if not isinstance(cav, list) or not isinstance(sit, list):
        raise ValueError("Camadas de cavernas ou sítios ausentes/inválidas.")
    nomes["cav"] = ["Cavernas a até 250 m"]
    nomes["sit"] = ["Sítios arqueológicos no polígono"]
    cav_g = [km(Point(lo, la)) for la, lo, _ in cav]
    sit_g = [km(Point(lo, la)) for la, lo, _ in sit]
    cav_t, sit_t = STRtree(cav_g), STRtree(sit_g)

    verificados, nao_avaliados = [], []
    for f in procs["features"]:
        p = f["properties"]["p"]
        g = shape(f["geometry"])
        if not g.is_valid or g.is_empty or g.area <= 0 or g.geom_type not in ("Polygon", "MultiPolygon"):
            nao_avaliados.append(p)
            continue
        g = km(g)
        itens = {}
        for k, dist, arvore, geoms, idx in camadas:
            for i in arvore.query(g.buffer(dist) if dist else g):
                o = geoms[i]
                chave = (k, idx[i])
                if g.intersects(o):
                    inter = g.intersection(o).area  # km²
                    pct = inter / g.area * 100
                    if pct >= 0.05 or o.contains(g.representative_point()):
                        ant = itens.get(chave)
                        ha = inter * 100 + ((ant[4] if ant and len(ant) > 4 else 0) if ant else 0)
                        pct = round(pct + ((ant[2] or 0) if ant else 0), 1)
                        # [camada, nome, % do processo, distância km, hectares sobrepostos]
                        itens[chave] = [k, idx[i], min(pct, 100.0), None, round(ha, 2)]
                        continue
                if dist:
                    dkm = g.distance(o)
                    if dkm <= dist:
                        ant = itens.get(chave)
                        if not ant or (ant[2] is None and ant[3] > dkm):
                            itens[chave] = [k, idx[i], None, round(max(dkm, 0.1), 1)]
        ncav = sum(1 for i in cav_t.query(g.buffer(0.25)) if g.distance(cav_g[i]) <= 0.25)
        nsit = sum(1 for i in sit_t.query(g) if g.intersects(sit_g[i]))
        lst = sorted(itens.values(), key=lambda x: (x[3] is not None, -(x[2] or 0), x[3] or 0))
        if ncav:
            lst.append(["cav", 0, ncav, None])
        if nsit:
            lst.append(["sit", 0, nsit, None])
        verificados.append(p)
        if lst:
            saida[p] = lst
    out = {"base": procs.get("meta", {}).get("atualizado", ""),
           "metodologia": procs.get("meta", {}).get("metodologia"),
           "assinatura": procs.get("meta", {}).get("assinatura"),
           "verificados": sorted(verificados), "nao_avaliados": sorted(nao_avaliados), "n": nomes, "r": dict(sorted(saida.items()))}
    caminho = os.path.join(DADOS, "restricoes.json")
    json.dump(out, open(caminho, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"restricoes: {len(saida)} de {len(procs['features'])} processos com alguma sobreposição ou vizinhança")


if __name__ == "__main__":
    gerar()

