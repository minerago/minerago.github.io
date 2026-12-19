#!/usr/bin/env python3
"""
IntegraGeo Brasil - histórico mensal de processos.

Roda depois da atualização diária do SIGMINE e guarda, para o mês corrente, quantos processos
cada estado, município e titular tem. O último dia do mês fica como a "foto" do mês.
Assim o site mostra a evolução mês a mês de municípios e empresas (o histórico começa em dez/2026).

Grava em brasil/historico/:
  UF.json.gz      {"meses":{"2026-12":{"data","total","mun":{"Nome (UF)":n}}}}
  tit-NN.json.gz  titulares com 3+ processos, divididos em 32 fatias pelo hash do nome
  brasil.json.gz  totais do Brasil e por estado
"""
import gzip, json
from collections import Counter
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
DADOS = RAIZ / "brasil" / "dados"
OUT = RAIZ / "brasil" / "historico"
MESES = 120
MIN_TIT = 3


def h32(nome, n=32):
    h = 0
    for c in nome:
        h = (h * 31 + ord(c)) & 0xFFFFFFFF
    return h % n


def ler(arq):
    return json.loads(gzip.decompress(arq.read_bytes())) if arq.exists() else {"schema": 1, "meses": {}}


def gravar(arq, d, chave, valor):
    d["meses"][chave] = valor
    d["meses"] = dict(sorted(d["meses"].items())[-MESES:])
    arq.write_bytes(gzip.compress(json.dumps(d, ensure_ascii=False, separators=(",", ":")).encode(), 6, mtime=0))


def main():
    man = json.loads((DADOS / "manifest.json").read_text())
    data = man["base_anm"]
    ym = data[:7]
    OUT.mkdir(parents=True, exist_ok=True)
    uf_n, tit, vistos = {}, Counter(), set()
    for uf in man["ufs"]:
        fs = json.loads(gzip.decompress((DADOS / f"{uf}.json.gz").read_bytes()))["features"]
        uf_n[uf] = len(fs)
        mun = Counter()
        for f in fs:
            p = f["properties"]
            for m in p.get("mun") or []:
                if m.endswith(f"({uf})"):
                    mun[m] += 1
            if p["p"] not in vistos:
                vistos.add(p["p"])
                if p.get("tit"):
                    tit[p["tit"]] += 1
        arq = OUT / f"{uf}.json.gz"
        gravar(arq, ler(arq), ym, {"data": data, "total": len(fs), "mun": dict(sorted(mun.items()))})
    fatias = {}
    for nome, n in tit.items():
        if n >= MIN_TIT:
            fatias.setdefault(h32(nome), {})[nome] = n
    for k in range(32):
        arq = OUT / f"tit-{k:02d}.json.gz"
        gravar(arq, ler(arq), ym, dict(sorted(fatias.get(k, {}).items())))
    arq = OUT / "brasil.json.gz"
    gravar(arq, ler(arq), ym, {"data": data, "total": len(vistos), "uf": uf_n})
    print("Histórico mensal:", ym, len(vistos), "processos,", len(tit), "titulares", flush=True)
    transferencias()


def _n(s):
    import unicodedata, re
    s = unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().upper()
    return re.sub(r"[^A-Z0-9]+", " ", s).strip()


def transferencias():
    """Acumula as mudanças de titular que o robô diário detecta (quem passou direitos para quem)."""
    nov = DADOS / "novidades.json.gz"
    if not nov.exists():
        return
    d = json.loads(gzip.decompress(nov.read_bytes()))
    arq = OUT / "transferencias.json.gz"
    hist = json.loads(gzip.decompress(arq.read_bytes())) if arq.exists() else {"schema": 1, "campos": ["data", "processo", "ufs", "de", "para", "substancia", "fase"], "itens": []}
    vistos = {(x[0], x[1]) for x in hist["itens"]}
    novos = 0
    for dia in d.get("dias", []):
        for i in dia.get("itens", []):
            if i.get("t") != "titular" or not i.get("ta") or not i.get("ti"):
                continue
            if _n(i["ta"]) == _n(i["ti"]):
                continue  # só mudou a grafia do nome
            k = (dia["data"], i["p"])
            if k in vistos:
                continue
            hist["itens"].append([dia["data"], i["p"], i.get("uf") or [], i["ta"], i["ti"], i.get("s"), i.get("f")])
            vistos.add(k)
            novos += 1
    hist["itens"].sort(key=lambda x: (x[0], x[1]))
    arq.write_bytes(gzip.compress(json.dumps(hist, ensure_ascii=False, separators=(",", ":")).encode(), 6, mtime=0))
    print("Transferências de titular:", novos, "novas,", len(hist["itens"]), "no total", flush=True)


if __name__ == "__main__":
    main()
