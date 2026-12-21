#!/usr/bin/env python3
"""Mineração detectada por inteligência artificial (Amazon Mining Watch) cruzada com os processos da ANM.

Fonte: Earth Genome / Amazon Mining Watch, detecções de cicatrizes de mineração em imagens Sentinel-2
por um conjunto de redes neurais convolucionais treinado com cerca de 20 mil locais rotulados
(licença CC BY 4.0). Cada detecção é um quadrado de cerca de 480 m.

O robô confere todo dia se a fonte mudou (ETag); quando muda, baixa, cruza cada detecção no Brasil
com as poligonais da ANM e grava brasil/ia/UF.json.gz:
  det: [lat, lon, ano_inicio, confianca, situacao (c=confirmada, p=provisória), processo onde cai ou "", processo mais próximo até 1 km ou ""]
  proc: {processo: [deteccoes_dentro, primeiro_ano, confianca_max]}
  viz:  {processo: deteccoes_fora_ate_1km}
"""
import datetime as dt, gzip, json, sys, urllib.request
from pathlib import Path
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

RAIZ = Path(__file__).resolve().parents[1] / "brasil"
OUT = RAIZ / "ia"
URL = "https://data.source.coop/earthgenome/amazon-mining-watch/amazon_basin_detections.geojson"
UA = {"User-Agent": "IntegraGeo-ia/1.0 (+https://minerago.github.io/brasil/)"}


def main():
    OUT.mkdir(exist_ok=True)
    man_p = OUT / "manifest.json"
    man = json.loads(man_p.read_text()) if man_p.exists() else {}
    req = urllib.request.Request(URL, method="HEAD", headers=UA)
    etag = urllib.request.urlopen(req, timeout=60).headers.get("ETag", "")
    if etag and etag == man.get("etag") and "--forcar" not in sys.argv:
        print("Fonte sem mudança desde", man.get("baixado"), "· nada a fazer")
        man["conferido"] = dt.date.today().isoformat()
        man_p.write_text(json.dumps(man, ensure_ascii=False, indent=1))
        return
    print("Baixando detecções…", flush=True)
    dados = json.load(urllib.request.urlopen(urllib.request.Request(URL, headers=UA), timeout=600))
    nome_modelo = dados.get("name", "")
    ufs = json.load(open(RAIZ / "dados" / "ufs.json"))["features"]
    est = [(f["properties"]["uf"], shape(f["geometry"]).buffer(0)) for f in ufs]
    est_tree = STRtree([g for _, g in est])
    por_uf = {}
    for f in dados["features"]:
        g = f.get("geometry")
        if not g:
            continue
        c = shape(g).centroid
        if not (-74.5 < c.x < -34 and -34 < c.y < 6):
            continue
        hit = [est[i][0] for i in est_tree.query(c) if est[i][1].contains(c)]
        if not hit:
            continue
        pr = f["properties"]
        por_uf.setdefault(hit[0], []).append([round(c.y, 5), round(c.x, 5), int(pr.get("onset_year") or 0), round(float(pr.get("confidence") or 0), 2),
                                              "c" if pr.get("status") == "confirmed" else "p"])
    print({u: len(v) for u, v in sorted(por_uf.items())}, flush=True)
    resumo = {}
    hoje = dt.date.today().isoformat()
    nov_p = OUT / "novos.json"
    novos = json.loads(nov_p.read_text()) if nov_p.exists() else {"eventos": []}
    for uf, dets in por_uf.items():
        antes = {}
        try:
            antes = json.loads(gzip.decompress((OUT / f"{uf}.json.gz").read_bytes())).get("proc", {})
        except Exception:
            antes = None
        arq = RAIZ / "dados" / f"{uf}.json.gz"
        procs = []
        if arq.exists():
            for pf in json.loads(gzip.decompress(arq.read_bytes()))["features"]:
                try:
                    pg = shape(pf["geometry"])
                    if not pg.is_valid:
                        pg = pg.buffer(0)
                    procs.append((pf["properties"]["p"], pf["properties"].get("fase", ""), pg))
                except Exception:
                    pass
        tree = STRtree([g for _, _, g in procs]) if procs else None
        proc, viz = {}, {}
        for d in dets:
            pt = Point(d[1], d[0])
            dentro, perto = "", ""
            if tree is not None:
                for i in tree.query(pt):
                    if procs[i][2].contains(pt):
                        dentro = procs[i][0]
                        break
                if not dentro:
                    melhor = None
                    for i in tree.query(pt.buffer(0.01)):
                        dist = procs[i][2].distance(pt) * 111
                        if dist <= 1 and (melhor is None or dist < melhor[0]):
                            melhor = (dist, procs[i][0])
                    if melhor:
                        perto = melhor[1]
            d += [dentro, perto]
            if dentro:
                x = proc.setdefault(dentro, [0, 9999, 0])
                x[0] += 1
                x[1] = min(x[1], d[2] or 9999)
                x[2] = max(x[2], d[3])
            elif perto:
                viz[perto] = viz.get(perto, 0) + 1
        if antes is not None:
            for p_, x in proc.items():
                n0 = (antes.get(p_) or [0])[0]
                if x[0] > n0:
                    novos["eventos"].append({"data": hoje, "uf": uf, "p": p_, "antes": n0, "agora": x[0]})
        fora = sum(1 for d in dets if not d[5])
        resumo[uf] = {"deteccoes": len(dets), "em_processo": len(dets) - fora, "fora_de_processo": fora, "processos_com_deteccao": len(proc)}
        (OUT / f"{uf}.json.gz").write_bytes(gzip.compress(json.dumps(
            {"uf": uf, "campos": ["lat", "lon", "inicio", "confianca", "situacao", "processo", "processo_ate_1km"], "det": dets, "proc": proc, "viz": viz},
            ensure_ascii=False, separators=(",", ":")).encode(), 6, mtime=0))
        print(uf, resumo[uf], flush=True)
    lim = (dt.date.today() - dt.timedelta(days=400)).isoformat()
    novos["eventos"] = [e for e in novos["eventos"] if e["data"] >= lim][-5000:]
    novos["atualizado"] = hoje
    nov_p.write_text(json.dumps(novos, ensure_ascii=False, separators=(",", ":")))
    man = {"fonte": "Earth Genome · Amazon Mining Watch (CC BY 4.0)", "url": URL, "modelo": nome_modelo, "etag": etag,
           "baixado": dt.date.today().isoformat(), "conferido": dt.date.today().isoformat(), "ufs": resumo,
           "metodo": "Rede neural convolucional (ensemble) sobre imagens Sentinel-2, quadrados de ~480 m; detecção confirmada quando aparece em dois períodos anuais."}
    man_p.write_text(json.dumps(man, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
