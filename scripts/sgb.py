#!/usr/bin/env python3
"""
Minera GO - camadas do servidor aberto do Serviço Geológico do Brasil (o mesmo que alimenta a
Plataforma P3M): https://opendata.sgb.gov.br/geoserver/p3m (WFS)

Gera, só para Goiás:
  data/barragens.json     barragens de mineração cadastradas na ANM (SIGBM)
  data/grupamentos.json   grupamentos mineiros da ANM (processo -> processo líder do grupamento)
  data/ocorrencias.json   ocorrências, depósitos, garimpos e minas do cadastro de recursos minerais do SGB
  data/distritos_au.json  distritos auríferos (SGB)

Roda no fim de scripts/atualizar.py. Se o servidor do SGB não responder, mantém os arquivos que já
existem (essas bases mudam pouco) e só registra erro quando não há arquivo nenhum.
"""
import json, os, re, sys

import requests

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "data")
WFS = "https://opendata.sgb.gov.br/geoserver/p3m/wfs"
UA = {"User-Agent": "MineraGO/1.0 (+https://minerago.github.io)"}
BBOX_GO = "-53.3,-19.6,-45.8,-12.3"


def wfs(tipo, **extra):
    p = {"service": "WFS", "version": "1.0.0", "request": "GetFeature", "outputFormat": "application/json",
         "srsName": "EPSG:4326", "typeName": tipo}
    p.update(extra)
    r = requests.get(WFS, params=p, headers=UA, timeout=120)
    r.raise_for_status()
    return r.json().get("features", [])


def limpo(v):
    if v is None:
        return None
    s = " ".join(str(v).split())
    if not s or s in ("-", "null", "None") or s.lower().startswith("não se aplica"):
        return None
    return s


def r5(x):
    return round(float(x), 5)


def salvar(nome, obj):
    json.dump(obj, open(os.path.join(DADOS, nome), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


def barragens():
    itens = []
    for f in wfs("p3m:vw_anm_barg_min", CQL_FILTER="uf='GO'"):
        p, g = f["properties"], f.get("geometry")
        if not g or g.get("type") != "Point":
            continue
        lo, la = g["coordinates"][:2]
        procs = sorted(set(re.findall(r"\d{3}\.?\d{3}/\d{4}", str(p.get("processos") or ""))))
        procs = [x if "." in x else x[:3] + "." + x[3:] for x in procs]
        itens.append({
            "c": [r5(lo), r5(la)], "nome": limpo(p.get("nome")), "emp": limpo(p.get("empreended")),
            "mun": limpo(p.get("município")), "tipo": limpo(p.get("tipo_de ba")),
            "min": limpo(p.get("minério_p")), "cri": limpo(p.get("categoria-")),
            "dpa": limpo(p.get("dano_poten")), "cls": limpo(p.get("classe")),
            "emg": limpo(p.get("nível_de")), "pnsb": limpo(p.get("inserido_n")),
            "alt": limpo(p.get("altura_má")), "vol": limpo(p.get("volume_atu")),
            "met": limpo(p.get("método_co")), "procs": procs,
        })
    if not itens:
        raise RuntimeError("nenhuma barragem retornada")
    salvar("barragens.json", {"fonte": "ANM/SIGBM via SGB (P3M)", "itens": itens})
    return len(itens)


def grupamentos():
    grp, minas = {}, 0
    for f in wfs("p3m:mvw_minas_ativas_grp", CQL_FILTER="sigla_uf='GO'",
                 propertyName="ds_processo,ds_processo_grp_min,nm_pessoa"):
        p = f["properties"]
        minas += 1
        a, b = limpo(p.get("ds_processo")), limpo(p.get("ds_processo_grp_min"))
        if a and b and a != b:
            grp[a] = b
    if not minas:
        raise RuntimeError("nenhuma mina ativa retornada")
    salvar("grupamentos.json", {"fonte": "ANM via SGB (P3M): minas ativas por título e grupamento mineiro",
                                "minas_ativas": minas, "grp": grp})
    return len(grp)


def ocorrencias():
    itens = []
    for f in wfs("p3m:vw_cprm_go_rec_min"):
        p, g = f["properties"], f.get("geometry")
        if not g:
            continue
        c = g["coordinates"]
        while isinstance(c[0], list):  # MultiPoint -> primeiro ponto
            c = c[0]
        itens.append([r5(c[0]), r5(c[1]), limpo(p.get("toponimia")), limpo(p.get("subst_prin")),
                      limpo(p.get("subst_sec")), limpo(p.get("status_eco")), limpo(p.get("grau_de_im")),
                      limpo(p.get("classe_uti")), limpo(p.get("tipologia"))])
    if not itens:
        raise RuntimeError("nenhuma ocorrência retornada")
    salvar("ocorrencias.json", {"fonte": "SGB - Ocorrências Minerais de Goiás (GeoSGB/P3M)",
                                "campos": ["lon", "lat", "nome", "subst", "subst_sec", "status", "grau", "classe", "tipologia"],
                                "itens": itens})
    return len(itens)


def distritos():
    from shapely.geometry import shape, mapping
    feats = []
    for f in wfs("p3m:vw_cprm_au_dist_br", BBOX=BBOX_GO):
        p = f["properties"]
        if (p.get("estado") or "").upper() != "GO" or not f.get("geometry"):
            continue
        g = shape(f["geometry"]).simplify(0.002, preserve_topology=True)
        gj = mapping(g)
        gj = json.loads(json.dumps(gj), parse_float=lambda x: round(float(x), 4))
        feats.append({"type": "Feature", "geometry": gj, "properties": {
            "nome": limpo(p.get("distrit_au")), "prov": limpo(p.get("prov_aurif")),
            "subst": limpo(p.get("substancia")), "unid": limpo(p.get("unid_geot"))}})
    if not feats:
        raise RuntimeError("nenhum distrito aurífero retornado")
    salvar("distritos_au.json", {"type": "FeatureCollection", "features": feats})
    return len(feats)


def gerar():
    """Erros só contam quando o arquivo ainda não existe; senão o arquivo anterior é mantido."""
    falhas, msgs = [], []
    for nome, arq, fn in (("barragens", "barragens.json", barragens), ("grupamentos", "grupamentos.json", grupamentos),
                          ("ocorrências", "ocorrencias.json", ocorrencias), ("distritos auríferos", "distritos_au.json", distritos)):
        try:
            msgs.append(f"{nome}: {fn()}")
        except Exception as erro:
            if os.path.exists(os.path.join(DADOS, arq)):
                msgs.append(f"{nome}: mantido ({type(erro).__name__})")
            else:
                falhas.append(f"{nome}: {erro}")
    print("SGB/P3M ->", "; ".join(msgs + falhas))
    if falhas:
        raise RuntimeError("; ".join(falhas))


if __name__ == "__main__":
    try:
        gerar()
    except Exception as e:
        print(e)
        sys.exit(1)
