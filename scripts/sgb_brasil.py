#!/usr/bin/env python3
"""
IntegraGeo Brasil - cópia própria dos mapas geológicos estaduais do SGB.

Baixa, uma vez por semana, a camada "litoestratigrafia_estados" do geoportal do Serviço Geológico do
Brasil, simplifica as geometrias (para caber no site) e grava:
  brasil/geologia/UF.json.gz    GeoJSON compacto: propriedades [id, sigla, nome, litotipos, era]
  brasil/geologia/cores.json    cor oficial de cada unidade (renderer do SGB)
  brasil/geologia/manifest.json data, contagem e tamanho por estado

Assim o mapa geológico continua disponível no site quando o servidor do SGB está fora do ar.
Se um estado falhar, mantém o arquivo anterior. Só termina com erro se nenhum estado for gravado.
"""
import datetime as dt, gzip, json, os, sys, time
from pathlib import Path

import requests

RAIZ = Path(__file__).resolve().parent.parent
OUT = RAIZ / "brasil" / "geologia"
SERV = "https://geoportal.sgb.gov.br/server/rest/services/geologia/litoestratigrafia_estados/MapServer/"
UA = {"User-Agent": "IntegraGeoBrasil/1.0 (+https://minerago.github.io/brasil/)"}
UF_GEO = {"AC": 29, "AL": 30, "AP": 0, "AM": 1, "CE": 2, "ES": 3, "GO": 4, "MA": 5, "MT": 6, "MS": 7, "MG": 8, "PA": 9,
          "PR": 10, "PE": 28, "PI": 11, "RJ": 12, "RN": 13, "RS": 14, "RO": 26, "RR": 27, "SC": 16, "SP": 17, "SE": 18, "TO": 19}
# estados sem mapa estadual no serviço: recorte do mapa nacional 1:1.000.000 pelo limite do IBGE
NACIONAL = "https://geoportal.sgb.gov.br/server/rest/services/geologia/litoestratigrafia_1000000/MapServer/0"
UF_NACIONAL = {"BA": 29, "DF": 53, "PB": 25}
LIMITE = 7 * 1024 * 1024  # bytes comprimidos por estado
CAMPOS = "ID_UNIDADE_ESTRATIGRAFICA,SIGLA,NOME,LITOTIPOS,ERA_MAX"


def get(url, params, tries=4):
    for i in range(tries):
        try:
            r = requests.get(url, params=params, headers=UA, timeout=180)
            r.raise_for_status()
            j = r.json()
            if "error" in j:
                raise RuntimeError(j["error"].get("message", "erro do serviço"))
            return j
        except Exception as e:
            if i == tries - 1:
                raise
            print("  tentativa", i + 1, "falhou:", e, flush=True)
            time.sleep(10 * (i + 1))


def cores(layer):
    meta = get(layer if str(layer).startswith("http") else SERV + str(layer), {"f": "json"})
    r = (meta.get("drawingInfo") or {}).get("renderer") or {}
    infos = list(r.get("uniqueValueInfos") or [])
    for g in r.get("uniqueValueGroups") or []:
        for c in g.get("classes") or []:
            for vs in c.get("values") or []:
                for v in vs:
                    infos.append({"value": v, "symbol": c.get("symbol"), "label": c.get("label")})
    out = {}
    for i in infos:
        col = ((i.get("symbol") or {}).get("color")) or None
        if col and len(col) >= 3:
            out[str(i["value"])] = "#%02x%02x%02x" % tuple(col[:3])
    return out


def no_brasil(g):
    def tudo(c):
        return all(tudo(x) for x in c) if c and isinstance(c[0], list) else (-75 < c[0] < -28 and -35 < c[1] < 6)
    return bool(g and g.get("coordinates")) and tudo(g["coordinates"])


def arred(coords, nd):
    if isinstance(coords[0], (int, float)):
        return [round(coords[0], nd), round(coords[1], nd)]
    return [arred(c, nd) for c in coords]


def baixar(uf, layer, tol):
    """O serviço não aceita paginação: pega a lista de IDs e baixa em lotes por objectIds."""
    ids = get(SERV + f"{layer}/query", {"where": "1=1", "returnIdsOnly": "true", "f": "json"}).get("objectIds") or []
    ids.sort()
    feats = []
    for k in range(0, len(ids), 250):
        lote_ids = ",".join(map(str, ids[k:k + 250]))
        j = post(SERV + f"{layer}/query", {"objectIds": lote_ids, "outFields": CAMPOS, "returnGeometry": "true", "outSR": "4326",
                                          "maxAllowableOffset": str(tol), "geometryPrecision": "4", "f": "geojson"})
        for f in j.get("features") or []:
            g, p = f.get("geometry"), f.get("properties") or {}
            if not g or not g.get("coordinates"):
                continue
            lit = " ".join(str(p.get("LITOTIPOS") or "").split())
            feats.append({"type": "Feature", "geometry": {"type": g["type"], "coordinates": arred(g["coordinates"], 4)},
                          "properties": [p.get("ID_UNIDADE_ESTRATIGRAFICA"), p.get("SIGLA"), p.get("NOME"), lit[:220], p.get("ERA_MAX")]})
    return feats


def baixar_nacional(uf, cod, tol):
    """Baixa as unidades do mapa 1:1.000.000 que tocam o estado e recorta pelo limite do IBGE."""
    from shapely.geometry import shape, mapping
    lim = requests.get(f"https://servicodados.ibge.gov.br/api/v3/malhas/estados/{cod}",
                       params={"formato": "application/vnd.geo+json", "qualidade": "intermediaria"}, headers=UA, timeout=120).json()
    estado = shape(lim["features"][0]["geometry"] if "features" in lim else lim["geometry"]).buffer(0)
    x0, y0, x1, y1 = estado.bounds
    ids = post(NACIONAL + "/query", {"where": "1=1", "geometry": f"{x0},{y0},{x1},{y1}", "geometryType": "esriGeometryEnvelope",
                                      "inSR": "4326", "spatialRel": "esriSpatialRelIntersects", "returnIdsOnly": "true", "f": "json"}).get("objectIds") or []
    ids.sort()
    feats = []
    def pedir(lote):
        # Unidades do mapa nacional são enormes: lotes pequenos e, se falhar, divide ao meio.
        try:
            return post(NACIONAL + "/query", {"objectIds": ",".join(map(str, lote)), "outFields": CAMPOS, "returnGeometry": "true",
                                               "outSR": "4326", "maxAllowableOffset": str(tol), "geometryPrecision": "4",
                                               "f": "geojson"}, tries=4 if len(lote) > 25 else 2).get("features") or []
        except Exception as e:
            if len(lote) == 1:
                print("  unidade", lote[0], "ignorada:", e, flush=True)
                return []
            m = len(lote) // 2
            return pedir(lote[:m]) + pedir(lote[m:])
    todas = []
    for k in range(0, len(ids), 200):
        todas += pedir(ids[k:k + 200])
    print("  ", len(ids), "unidades no retângulo,", len(todas), "baixadas", flush=True)
    for f in todas:
            g, p = f.get("geometry"), f.get("properties") or {}
            if not g or not g.get("coordinates"):
                continue
            try:
                rec = shape(g).buffer(0).intersection(estado)
            except Exception:
                continue
            if rec.is_empty or rec.geom_type not in ("Polygon", "MultiPolygon"):
                if rec.geom_type == "GeometryCollection":
                    pols = [x for x in rec.geoms if x.geom_type in ("Polygon", "MultiPolygon")]
                    if not pols:
                        continue
                    from shapely.ops import unary_union
                    rec = unary_union(pols)
                else:
                    continue
            gm = mapping(rec)
            lit = " ".join(str(p.get("LITOTIPOS") or "").split())
            feats.append({"type": "Feature", "geometry": {"type": gm["type"], "coordinates": arred(json.loads(json.dumps(gm["coordinates"])), 4)},
                          "properties": [p.get("ID_UNIDADE_ESTRATIGRAFICA"), p.get("SIGLA"), p.get("NOME"), lit[:220], p.get("ERA_MAX")]})
    return feats


def post(url, data, tries=4):
    for i in range(tries):
        try:
            r = requests.post(url, data=data, headers=UA, timeout=240)
            r.raise_for_status()
            j = r.json()
            if "error" in j:
                raise RuntimeError(j["error"].get("message", "erro do serviço"))
            return j
        except Exception as e:
            if i == tries - 1:
                raise
            print("  tentativa", i + 1, "falhou:", e, flush=True)
            time.sleep(10 * (i + 1))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    man_path = OUT / "manifest.json"
    man = json.loads(man_path.read_text()) if man_path.exists() else {"estados": {}}
    todas_cores = json.loads((OUT / "cores.json").read_text()) if (OUT / "cores.json").exists() else {}
    ok, falhas = 0, []
    for uf, layer in list(UF_GEO.items()) + [(u, "N") for u in UF_NACIONAL]:
        try:
            print(uf, "camada", layer, flush=True)
            if True:
                try:
                    todas_cores.update(cores(layer if layer != "N" else NACIONAL))
                except Exception as e:
                    print("  sem cores:", e, flush=True)
            for tol in (0.0015, 0.003, 0.006):
                feats = baixar(uf, layer, tol) if layer != "N" else baixar_nacional(uf, UF_NACIONAL[uf], tol)
                feats = [f for f in feats if no_brasil(f["geometry"])]  # o SGB às vezes devolve vértices fora do lugar
                if len(feats) < 5:
                    raise RuntimeError("poucas feições (%d)" % len(feats))
                dados = gzip.compress(json.dumps({"type": "FeatureCollection", "campos": ["id", "sigla", "nome", "litotipos", "era"],
                                                  "features": feats}, ensure_ascii=False, separators=(",", ":")).encode(), 6, mtime=0)
                if len(dados) <= LIMITE:
                    break
                print("  grande demais (%d bytes), simplificando mais" % len(dados), flush=True)
            (OUT / f"{uf}.json.gz").write_bytes(dados)
            man["estados"][uf] = {"arquivo": f"{uf}.json.gz", "feicoes": len(feats), "bytes": len(dados), "tolerancia_graus": tol,
                                  "data": dt.date.today().isoformat()}
            ok += 1
            print("  OK", len(feats), "feições", len(dados), "bytes", flush=True)
        except Exception as e:
            falhas.append(uf)
            print("  FALHOU:", e, flush=True)
    (OUT / "cores.json").write_text(json.dumps(todas_cores, separators=(",", ":")))
    man.update({"fonte": "SGB · litoestratigrafia_estados", "url": SERV, "execucao": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
                "falhas": falhas})
    man_path.write_text(json.dumps(man, ensure_ascii=False, indent=1))
    print("SGB copiado:", ok, "estados; falhas:", falhas, flush=True)
    if not ok and not any((OUT / f"{u}.json.gz").exists() for u in UF_GEO):
        sys.exit(1)


if __name__ == "__main__":
    main()
