#!/usr/bin/env python3
"""Cópias do IntegraGeo das camadas de pontos do SGB que mais demoram ou caem
(ocorrências minerais, furos de sondagem, datações geocronológicas, fontes hidrominerais).
Grava brasil/sgb_pontos/<chave>/UF.json.gz = {"f": [[lon, lat, rótulo], ...]} para o mapa
não depender do servidor do SGB estar no ar. Roda toda semana."""
import datetime as dt, gzip, json, sys, time, urllib.parse, urllib.request
from pathlib import Path
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

RAIZ = Path(__file__).resolve().parents[1] / "brasil"
OUT = RAIZ / "sgb_pontos"
B = "https://geoportal.sgb.gov.br/server/rest/services/"
CAMADAS = {
    "ocor": (B + "geologia/ocorrencias/MapServer/0", "TOPONIMIA", "SUBSTANCIA"),
    "furos": (B + "geologia/furos_sondagem/MapServer/0", "PROJETO", None),
    "geocron": (B + "geologia/geocronologia/MapServer/0", "TOPONIMIA", None),
    "hidromin": (B + "hidrologia/fontes_hidrominerais/MapServer/0", "cidade", None),
}
UA = {"User-Agent": "IntegraGeo/1.0 (+https://minerago.github.io/brasil/)"}


def get(url, params, tentativas=4):
    for i in range(tentativas):
        try:
            u = url + "?" + urllib.parse.urlencode(params)
            return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=120))
        except Exception as e:
            print("  falhou:", e, flush=True)
            time.sleep(10 * (i + 1))
    raise RuntimeError("SGB não respondeu")


def baixar(url, campos):
    meta = get(url, {"f": "json"})
    nomes = {f["name"].upper(): f["name"] for f in meta.get("fields", [])}
    out = [nomes[c.upper()] for c in campos if c and c.upper() in nomes]
    passo = min(int(meta.get("maxRecordCount") or 1000), 2000)
    pts, off = [], 0
    while True:
        j = get(url + "/query", {"where": "1=1", "outFields": ",".join(out) or "OBJECTID", "returnGeometry": "true", "outSR": "4326",
                                 "resultOffset": off, "resultRecordCount": passo, "f": "json"})
        fs = j.get("features") or []
        for f in fs:
            g = f.get("geometry") or {}
            if "x" not in g:
                continue
            a = f.get("attributes") or {}
            rot = " · ".join(str(a[c]).strip() for c in out if a.get(c) not in (None, "", " "))
            pts.append([round(g["x"], 5), round(g["y"], 5), rot[:120]])
        print("  ", len(pts), flush=True)
        if not fs or not j.get("exceededTransferLimit") and len(fs) < passo:
            break
        off += len(fs)
    return pts


def main():
    ufs = json.load(open(RAIZ / "dados" / "ufs.json"))["features"]
    est = [(f["properties"]["uf"], shape(f["geometry"]).buffer(0)) for f in ufs]
    tree = STRtree([g for _, g in est])
    resumo, falhas = {}, 0
    for chave, (url, *campos) in CAMADAS.items():
        if len(sys.argv) > 1 and chave not in sys.argv[1:]:
            continue
        print(chave, flush=True)
        try:
            pts = baixar(url, campos)
        except Exception as e:
            print("  desisti de", chave, e)
            falhas += 1
            continue
        por = {}
        for p in pts:
            pt = Point(p[0], p[1])
            hit = [est[i][0] for i in tree.query(pt) if est[i][1].contains(pt)]
            if hit:
                por.setdefault(hit[0], []).append(p)
        (OUT / chave).mkdir(parents=True, exist_ok=True)
        for uf, lst in por.items():
            (OUT / chave / f"{uf}.json.gz").write_bytes(gzip.compress(json.dumps({"f": lst}, ensure_ascii=False, separators=(",", ":")).encode(), 6, mtime=0))
        resumo[chave] = {u: len(v) for u, v in sorted(por.items())}
    if resumo:
        man_p = OUT / "manifest.json"
        man = json.loads(man_p.read_text()) if man_p.exists() else {}
        man.update(resumo)
        man["gerado"] = dt.date.today().isoformat()
        man_p.write_text(json.dumps(man, ensure_ascii=False, indent=1))
    print("pronto", {k: sum(v.values()) for k, v in resumo.items()}, "falhas:", falhas)


if __name__ == "__main__":
    main()
