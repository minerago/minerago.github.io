#!/usr/bin/env python3
"""Copia o catálogo de camadas da Plataforma P3M (SGB) para brasil/camadas/catalogo.json.

O site mostra essas camadas como WMS do servidor aberto do SGB (opendata.sgb.gov.br), sem passar por nós.
Guarda só o índice (grupo, título, nome da camada, endereço do serviço). Se a P3M estiver fora do ar,
mantém o arquivo anterior.
"""
import re, json, sys, urllib.request, datetime as dt
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "brasil" / "camadas" / "catalogo.json"
API = "https://p3mgeo.sgb.gov.br/api/"
UA = {"User-Agent": "IntegraGeo-catalogo/1.0 (+https://minerago.github.io/brasil/)"}


TRAD = {"Active Volcanoes": "Vulcões ativos", "Eclogites": "Eclogitos", "Impact Crater": "Cratera de impacto", "Impact Craters": "Crateras de impacto",
        "Kimberlites": "Kimberlitos", "Kimberlite": "Kimberlitos", "Kimberlite Clusters": "Agrupamentos de kimberlitos", "Volcanoes Andes Inset": "Vulcões dos Andes (detalhe)",
        "Volcanoes": "Vulcões", "COB": "Limite continente-oceano", "Continent Ocean Boundary": "Limite continente-oceano", "Continent Structure": "Estruturas continentais",
        "Continent Structure Inset": "Estruturas continentais (detalhe)", "Craton Terranes Limits Inset": "Limites de crátons e terrenos (detalhe)",
        "Craton Terranes Limits": "Limites de crátons e terrenos", "Dykes": "Diques", "Dikes": "Diques", "Isopachs": "Isópacas (espessura de sedimentos)",
        "Ocean Struct": "Estruturas oceânicas", "Ocean Struct Inset": "Estruturas oceânicas (detalhe)", "Oceanic Structures": "Estruturas oceânicas",
        "Paleoz Erosional Border": "Borda erosiva paleozoica", "Plate Bounduary Inset": "Limites de placas (detalhe)", "Plate Bounduary": "Limites de placas",
        "Plate Bounduaries": "Limites de placas", "Plate": "Placas tectônicas", "Suture Zones": "Zonas de sutura", "Andean Belt Inset": "Cinturão Andino (detalhe)",
        "Andrran belt": "Cinturão Andino", "Cenozoic Inset": "Cenozoico (detalhe)", "Ocean Crust Age": "Idade da crosta oceânica", "Oceanic Crust Ages": "Idade da crosta oceânica",
        "Ocean Features": "Feições oceânicas", "Oceanic Features": "Feições oceânicas", "Tec Units": "Unidades tectônicas", "Tectonic Units Inset": "Unidades tectônicas (detalhe)",
        "Alkaline Vulcanic": "Vulcanismo alcalino", "High Pressure Metamorphic Rocks": "Rochas metamórficas de alta pressão", "Fauts": "Falhas", "Faults": "Falhas",
        "Folds": "Dobras", "Geology": "Geologia", "Grid": "Grade", "Area Potencial": "Área potencial"}


def titulo(t):
    t = re.sub(r"\s+SIG$", "", (t or "").strip())
    return TRAD.get(t, t)

def get(p):
    return json.load(urllib.request.urlopen(urllib.request.Request(API + p, headers=UA), timeout=90))


def main():
    try:
        cats, cams = get("categorias/?lang=pt-BR"), get("camadas/?lang=pt-BR")
    except Exception as e:
        print("P3M indisponível, mantendo o catálogo anterior:", e)
        return 0
    por_id = {c["id"]: c for c in cams}
    vistos, grupos = set(), {}
    for c in cats:
        for t in c.get("temas") or []:
            itens = [(x, "") for x in (t.get("layers") or [])]
            for s in t.get("subtema") or []:
                itens += [(x, s.get("nm_subtema") or "") for x in (s.get("layers") or [])]
            for x, sub in itens:
                l = por_id.get(x.get("id"), x)
                nome, host = l.get("layername"), l.get("host_url")
                if not nome or not host or (nome, host) in vistos:
                    continue
                vistos.add((nome, host))
                grupos.setdefault((c.get("nm_categoria", ""), t.get("nm_tema", ""), sub), []).append([titulo(l.get("layertitle") or nome), nome, host])
    caps = {}
    for host in sorted({h for _, h in vistos}):
        caps[host] = capacidades(host)
    removidas = 0
    for k in list(grupos):
        novos = []
        for it in grupos[k]:
            cp = caps.get(it[2])
            if cp is not None:
                nm = it[1]
                bb = cp.get(nm) if nm in cp else cp.get(nm.split(":")[-1], "falta") if nm.split(":")[-1] in cp else "falta"
                if bb == "falta":
                    removidas += 1  # não está no GetCapabilities: mantém, mas conta (o XML do SGB às vezes vem incompleto)
                    bb = None
                if bb:
                    it = it + [None, bb]
            novos.append(it)
        grupos[k] = novos
    grupos = {k: v for k, v in grupos.items() if v}
    print("camadas sem caixa no GetCapabilities:", removidas)
    if len(vistos) < 100:
        print("Catálogo muito pequeno (", len(vistos), "), mantendo o anterior")
        return 0
    atual = json.loads(OUT.read_text()) if OUT.exists() else {"grupos": []}
    extra = [g for g in atual.get("grupos", []) if g.get("c", "").startswith("ANM")]
    novo = {"gerado": dt.date.today().isoformat(), "fontes": atual.get("fontes", {}),
            "grupos": extra + [{"c": k[0], "t": k[1], "s": k[2], "l": v} for k, v in grupos.items()]}
    OUT.write_text(json.dumps(novo, ensure_ascii=False, separators=(",", ":")))
    print(len(vistos), "camadas em", len(grupos), "grupos")
    return 0


def capacidades(host):
    """Nome → caixa [oeste, sul, leste, norte] das camadas publicadas no GetCapabilities do WMS (None se falhar)."""
    import xml.etree.ElementTree as ET
    try:
        url = host + ("&" if "?" in host else "?") + "service=WMS&version=1.1.1&request=GetCapabilities"
        txt = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "IntegraGeo"}), timeout=180).read().decode("utf-8", "replace")
    except Exception as e:
        print("  sem GetCapabilities de", host, e)
        return None
    try:
        x = ET.fromstring(txt.strip())
    except Exception:
        # XML do GeoServer às vezes vem com caracteres inválidos: lê por expressão regular
        out = {}
        for bloco in re.split(r"<Layer[\s>]", txt)[1:]:
            n = re.search(r"<Name>([^<]+)</Name>", bloco)
            b = re.search(r'<LatLonBoundingBox minx="([-\d.]+)" miny="([-\d.]+)" maxx="([-\d.]+)" maxy="([-\d.]+)"', bloco)
            if n:
                out[n.group(1)] = [round(float(v), 3) for v in b.groups()] if b else None
        print("  ", host, "lido por expressão regular:", len(out), "camadas")
        return out if len(out) > 50 else None
    out = {}
    for lay in x.iter("Layer"):
        n = lay.find("Name")
        b = lay.find("LatLonBoundingBox")
        if n is not None and n.text:
            out[n.text] = [round(float(b.get(k)), 3) for k in ("minx", "miny", "maxx", "maxy")] if b is not None else None
    return out


if __name__ == "__main__":
    sys.exit(main())
