#!/usr/bin/env python3
"""Cópia de segurança do RAL da ANM (Producao/Empreendimentos: minas, usinas, pilhas).

Em 23/12/2026 a ANM fechou o serviço ao público ("Token Required"). Este robô tenta todo dia:
se o serviço responder, baixa as três camadas inteiras (pontos, todos os campos) e guarda em
brasil/anm/ral/{camada}.json.gz, com a data. Se continuar fechado, não mexe em nada.
"""
import gzip, json, sys, time, urllib.parse, urllib.request
from pathlib import Path

BASE = "https://geo.anm.gov.br/arcgis/rest/services/Producao/Empreendimentos/MapServer"
CAMADAS = {0: "minas", 1: "usinas", 2: "pilhas"}
OUT = Path(__file__).resolve().parents[1] / "brasil" / "anm" / "ral"
UA = {"User-Agent": "IntegraGeo/1.0 (copia do RAL)"}


def pedir(url, **p):
    p.setdefault("f", "json")
    req = urllib.request.Request(url + "?" + urllib.parse.urlencode(p), headers=UA)
    j = json.load(urllib.request.urlopen(req, timeout=120))
    if "error" in j:
        raise RuntimeError(j["error"].get("message") or "erro")
    return j


def baixar(n):
    ids = sorted(pedir(f"{BASE}/{n}/query", where="1=1", returnIdsOnly="true").get("objectIds") or [])
    feats = []
    for i in range(0, len(ids), 500):
        lote = ids[i:i + 500]
        for t in range(3):
            try:
                j = pedir(f"{BASE}/{n}/query", objectIds=",".join(map(str, lote)), outFields="*", outSR=4326, returnGeometry="true")
                break
            except Exception:
                if t == 2:
                    raise
                time.sleep(5)
        for f in j.get("features", []):
            g = f.get("geometry") or {}
            feats.append({"type": "Feature", "properties": f.get("attributes", {}),
                          "geometry": {"type": "Point", "coordinates": [round(g["x"], 6), round(g["y"], 6)]} if "x" in g else None})
    if len(feats) < len(ids) * 0.98:
        raise RuntimeError(f"camada {n}: baixou {len(feats)} de {len(ids)}")
    return feats


def main():
    try:
        pedir(f"{BASE}/0")
    except Exception as e:
        print("Serviço do RAL continua fechado:", e)
        return 0
    OUT.mkdir(parents=True, exist_ok=True)
    meta = {"fonte": BASE, "baixado": time.strftime("%Y-%m-%d"), "camadas": {}}
    for n, nome in CAMADAS.items():
        feats = baixar(n)
        (OUT / f"{nome}.json.gz").write_bytes(gzip.compress(json.dumps({"type": "FeatureCollection", "features": feats},
                                                                      ensure_ascii=False, separators=(",", ":")).encode(), mtime=0))
        meta["camadas"][nome] = len(feats)
        print(nome, len(feats))
    (OUT / "manifest.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
