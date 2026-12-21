#!/usr/bin/env python3
"""Cópia das rodovias estaduais (malha estadual informada ao DNIT, base CIDE) por estado.
Lê o WFS público do DNIT e grava brasil/rodovias/UF.json.gz com linhas simplificadas:
  {"uf":..., "fonte":..., "gerado":..., "f": [[codigo, superficie, [[lon,lat],...]], ...]}
Assim o mapa não depende do servidor do DNIT estar no ar."""
import datetime as dt, gzip, json, sys, time, urllib.parse, urllib.request
from pathlib import Path
from shapely.geometry import shape, mapping

RAIZ = Path(__file__).resolve().parents[1] / "brasil"
OUT = RAIZ / "rodovias"
WFS = "https://servicos.dnit.gov.br/dnitgeo/geoserver/vgeo/ows"
CAMADA = "vgeo:vw_cide_rod_2021"
UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split()


def baixa(uf):
    q = {"service": "WFS", "version": "1.0.0", "request": "GetFeature", "typeName": CAMADA, "outputFormat": "application/json",
         "srsName": "EPSG:4326", "CQL_FILTER": f"Jurisdicao='Estadual' AND Unidade_Federacao='{uf}'"}
    for t in range(2):
        try:
            r = urllib.request.urlopen(urllib.request.Request(WFS + "?" + urllib.parse.urlencode(q), headers={"User-Agent": "IntegraGeo"}), timeout=60)
            return json.load(r)
        except Exception as e:
            print(" ", uf, "tentativa", t + 1, e, flush=True)
            time.sleep(10 * (t + 1))
    return None


def main():
    OUT.mkdir(exist_ok=True)
    ok = 0
    for uf in UFS:
        d = baixa(uf)
        if not d:
            continue
        linhas = []
        for f in d.get("features", []):
            if not f.get("geometry"):
                continue
            g = shape(f["geometry"]).simplify(0.0008, preserve_topology=False)
            p = f.get("properties", {})
            cod = f"{uf}-{p.get('Codigo_Rodovia') or ''}".strip("-")
            sup = p.get("Superficie_Estadual") or ""
            parts = [g] if g.geom_type == "LineString" else list(getattr(g, "geoms", []))
            for part in parts:
                cs = [[round(x, 4), round(y, 4)] for x, y in part.coords]
                if len(cs) > 1:
                    linhas.append([cod, sup, cs])
        if not linhas:
            print(uf, "sem rodovias estaduais na base", flush=True)
            continue
        (OUT / f"{uf}.json.gz").write_bytes(gzip.compress(json.dumps(
            {"uf": uf, "fonte": "DNIT · malha estadual informada para a CIDE (" + CAMADA + ")", "gerado": dt.date.today().isoformat(),
             "campos": ["rodovia", "superficie", "coordenadas"], "f": linhas}, separators=(",", ":")).encode(), 6, mtime=0))
        ok += 1
        print(uf, len(linhas), "trechos", flush=True)
    if not ok:
        print("DNIT não respondeu a nenhum estado: o mapa usa o serviço do DNIT direto (funciona no navegador de quem acessa).")


if __name__ == "__main__":
    main()
