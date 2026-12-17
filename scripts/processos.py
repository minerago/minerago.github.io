"""Consolidação conservadora dos registros espaciais do SIGMINE.

Um número de processo pode identificar registros de fases diferentes. Isso
não prova que a fase administrativa mudou nem que suas áreas sejam aditivas.
"""
import datetime as dt
import math
import re

from shapely.ops import unary_union

DISPONIBILIDADE = {"DISPONIBILIDADE", "APTO PARA DISPONIBILIDADE"}
FASE_DIVERGENTE = "FASES DIVERGENTES - CONFERIR ANM"
METODOLOGIA = 2


def texto(v):
    return "" if v is None else str(v).strip()


def fase_registro(props):
    return " ".join(texto(props.get("FASE")).upper().split()) or "DADO NÃO CADASTRADO"


def numero_area(v):
    try:
        n = float(v)
        return n if math.isfinite(n) and n > 0 else None
    except (TypeError, ValueError):
        return None


def preparar_geometria(g):
    return g if g.is_valid else g.buffer(0)


def consolidar_area(partes):
    """Soma AREA_HA apenas de geometrias disjuntas, sem duplicatas exatas.

    Quando a soma não é defensável, devolve None, não zero nem uma área
    geométrica apresentada como se fosse a área declarada pela ANM.
    """
    unicas = []
    alertas = []
    for props, g in partes:
        area = numero_area(props.get("AREA_HA"))
        if g.is_empty or g.area <= 0:
            alertas.append("geometria_vazia")
            continue
        iguais = [(a, x) for a, x in unicas if g.equals(x)]
        if iguais:
            if area != iguais[0][0]:
                alertas.append("duplicata_area_divergente")
            if area is None:
                alertas.append("area_nao_informada")
            continue
        unicas.append((area, g))
        if area is None:
            alertas.append("area_nao_informada")

    geometria = unary_union([g for _, g in unicas])
    soma_geo = sum(g.area for _, g in unicas)
    # Ignora apenas diferenças numéricas da união; não soma áreas sobrepostas.
    if soma_geo - geometria.area > max(1e-10, soma_geo * 1e-6):
        alertas.append("poligonais_sobrepostas")
    alertas = sorted(set(alertas))
    area = None if alertas or not unicas else round(sum(a for a, _ in unicas), 2)
    return geometria, area, len(unicas), alertas


def ultimo_evento(partes):
    eventos = sorted({texto(p.get("ULT_EVENTO")) for p, _ in partes} - {""})
    if len(eventos) <= 1:
        return eventos[0] if eventos else "", False

    def data(e):
        datas = re.findall(r"\b\d{2}/\d{2}/\d{4}\b", e)
        if not datas:
            return None
        try:
            return dt.datetime.strptime(datas[-1], "%d/%m/%Y").date()
        except ValueError:
            return None

    datas = [(data(e), e) for e in eventos]
    if all(d is not None for d, _ in datas):
        maxima = max(d for d, _ in datas)
        recentes = [e for d, e in datas if d == maxima]
        if len(recentes) == 1:
            return recentes[0], False
    return "EVENTOS DIVERGENTES - CONFERIR ANM", True


def atributo(partes, chave):
    valores = sorted({texto(p.get(chave)) for p, _ in partes} - {""})
    return (valores[0], False) if len(valores) == 1 else (
        ("DADO DIVERGENTE - CONFERIR ANM", True) if valores else ("", False)
    )


def consolidar(partes):
    """Mantém o número de processo único, com área e fase rastreáveis.

    Só separa registros de disponibilidade se todos os demais registros
    compartilham uma única fase conhecida. Nos outros conflitos conserva as
    geometrias para triagem, mas não afirma fase ou área administrativa.
    """
    partes = [(p, preparar_geometria(g)) for p, g in partes]
    fases = sorted({fase_registro(p) for p, _ in partes})
    outras = set(fases) - DISPONIBILIDADE
    disp = []
    alertas = []
    if len(fases) == 1:
        fase = fases[0]
        principais = partes
    elif (set(fases) & DISPONIBILIDADE and len(outras) == 1
          and "DADO NÃO CADASTRADO" not in outras):
        fase = next(iter(outras))
        principais = [(p, g) for p, g in partes if fase_registro(p) == fase]
        disp = [(p, g) for p, g in partes if fase_registro(p) in DISPONIBILIDADE]
        alertas.append("disponibilidade_associada")
    else:
        fase = FASE_DIVERGENTE
        principais = partes
        alertas.append("fases_divergentes")

    geom, area, n, avisos = consolidar_area(principais)
    alertas.extend(avisos)
    if fase == FASE_DIVERGENTE:
        area = None

    campos = {}
    for origem, destino in (("NOME", "tit"), ("SUBS", "subs"), ("USO", "uso")):
        campos[destino], conflito = atributo(principais, origem)
        if conflito:
            alertas.append("divergencia_" + destino)
    campos["ev"], conflito = ultimo_evento(principais)
    if conflito:
        alertas.append("eventos_divergentes")

    disponibilidade = None
    if disp:
        g, a, nd, ad = consolidar_area(disp)
        disponibilidade = {"geometry": g, "area": a, "n": nd,
                           "fases": sorted({fase_registro(p) for p, _ in disp}),
                           "alertas": ad}

    auditoria = None
    if len(partes) > 1 or alertas:
        auditoria = {
            "fases": fases, "fase_exibida": fase, "area_exibida": area,
            "alertas": sorted(set(alertas)), "registros": [
                {"fase": fase_registro(p), "area_ha": numero_area(p.get("AREA_HA")),
                 "titular": texto(p.get("NOME")), "substancia": texto(p.get("SUBS")),
                 "uso": texto(p.get("USO")), "evento": texto(p.get("ULT_EVENTO")),
                 "id": texto(p.get("ID"))}
                for p, _ in partes
            ],
        }

    return {"fase": fase, "fases": fases, "area": area, "n": n,
            "geometry": geom, "campos": campos, "disponibilidade": disponibilidade,
            "alertas": sorted(set(alertas)), "auditoria": auditoria}


def mudanca_metodologica(anterior, atual, metodologia_anterior):
    """Evita notificar uma mudança de fase causada somente pela migração."""
    if metodologia_anterior == METODOLOGIA:
        return False
    fases = atual.get("fases_sigmine") or []
    if len(fases) < 2:
        return False
    antigas = sorted(x.strip().upper() for x in texto(anterior.get("fase")).split(" / "))
    return antigas == fases
