#!/usr/bin/env python3
"""
IntegraGeo Brasil · favorabilidade geológica (indicativa).

Para cada estado, cruza os processos com título de lavra (concessão, licenciamento, lavra garimpeira,
registro de extração) com as unidades geológicas do SGB (cópia local em brasil/geologia/UF.json.gz)
e mede, por substância, quantas lavras caem em cada unidade e a densidade em relação à média do estado.
Unidade com razão alta = geologia parecida com a das minas existentes. É indicativo, não prova.

Saída brasil/favorabilidade/UF.json.gz:
  {"unidades":{"id":[sigla,nome,area_km2]}, "subs":{"OURO":{"total":n,"area_total":km2,"u":{"id":[n,razao]}}}, "proc":{"861.336/2004":"id"}}
"""
import collections, datetime as dt, gzip, json, re, unicodedata
from pathlib import Path
from shapely.geometry import shape, Point
from shapely.strtree import STRtree
from shapely.ops import transform
import math

ROOT = Path(__file__).resolve().parents[1]
GEO, DADOS, OUT = ROOT / "brasil/geologia", ROOT / "brasil/dados", ROOT / "brasil/favorabilidade"
LAVRA = re.compile(r"CONCESS[AÃ]O DE LAVRA|^LICENCIAMENTO$|^LAVRA GARIMPEIRA$|REGISTRO DE EXTRA")


def sem_acento(s):
    return unicodedata.normalize("NFD", s or "").encode("ascii", "ignore").decode().upper()


def grupo(sub):
    """Agrupa nomes de substância parecidos (MINÉRIO DE OURO, OURO → OURO)."""
    s = sem_acento(sub)
    s = re.sub(r"^(MINERIO DE|MINERIO)\s+", "", s).strip()
    s = re.sub(r"\s+(PRIMARIO|SECUNDARIO|INDUSTRIAL|P/ ?BRITA|P/ ?REVESTIMENTO)$", "", s)
    return s or "NAO INFORMADA"


def area_km2(g):
    lat = g.centroid.y
    k = 111.32
    return g.area * k * k * math.cos(math.radians(lat))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    man = json.load(open(GEO / "manifest.json"))
    resumo = {}
    for uf in sorted(man["estados"]):
        gf = GEO / f"{uf}.json.gz"
        pf = DADOS / f"{uf}.json.gz"
        if not gf.exists() or not pf.exists():
            continue
        geo = json.load(gzip.open(gf))
        polis, ids, unidades = [], [], {}
        for f in geo["features"]:
            try:
                g = shape(f["geometry"])
                if not g.is_valid:
                    g = g.buffer(0)
            except Exception:
                continue
            if g.is_empty:
                continue
            pr = f["properties"]
            uid = str(pr[1] or pr[0])
            polis.append(g)
            ids.append(uid)
            u = unidades.setdefault(uid, [pr[1], pr[2], 0.0])
            u[2] += area_km2(g)
        if not polis:
            continue
        tree = STRtree(polis)
        dados = json.load(gzip.open(pf))
        proc, vistos = {}, set()
        lav = collections.defaultdict(collections.Counter)
        for f in dados["features"]:
            p = f["properties"]
            if p["p"] in vistos or not p.get("c"):
                continue
            vistos.add(p["p"])
            pt = Point(p["c"][0], p["c"][1])
            hit = None
            for i in tree.query(pt, predicate="intersects"):
                hit = ids[i]
                break
            if hit is None:
                continue
            proc[p["p"]] = hit
            if LAVRA.search((p.get("fase") or "").upper()):
                lav[grupo(p.get("subs"))][hit] += 1
        area_total = sum(u[2] for u in unidades.values()) or 1
        subs = {}
        for s, c in lav.items():
            tot = sum(c.values())
            if tot < 3 or s in ("NAO INFORMADA", "DADO NAO CADASTRADO"):
                continue
            dens_media = tot / area_total
            subs[s] = {"total": tot, "u": {uid: [n, round((n / max(unidades[uid][2], 1)) / dens_media, 2)] for uid, n in c.items()}}
        with gzip.open(OUT / f"{uf}.json.gz", "wt", encoding="utf-8") as fh:
            json.dump({"uf": uf, "gerado": dt.date.today().isoformat(),
                       "unidades": {k: [v[0], v[1], round(v[2], 1)] for k, v in unidades.items()},
                       "area_total_km2": round(area_total), "subs": subs, "proc": proc}, fh, ensure_ascii=False, separators=(",", ":"))
        resumo[uf] = {"unidades": len(unidades), "substancias": len(subs), "processos": len(proc)}
        print(uf, resumo[uf], flush=True)
    json.dump({"gerado": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
               "metodo": "densidade de títulos de lavra da substância na unidade geológica ÷ densidade média no estado",
               "fonte_geologia": man.get("fonte"), "ufs": resumo}, open(OUT / "manifest.json", "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
