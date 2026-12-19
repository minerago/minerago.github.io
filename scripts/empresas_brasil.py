#!/usr/bin/env python3
"""Perfil nacional de titulares (empresas e pessoas) para o IntegraGeo Brasil.

Lê os processos publicados em brasil/dados/<UF>.json.gz (um registro por processo,
mesmo quando ele aparece em mais de uma UF) e grava:
  brasil/dados/empresas.json.gz      índice para a busca (nome, total, área, UF e commodity principais)
  brasil/dados/empresas/NN.json.gz   detalhes em 64 fatias (fatia = md5(chave) % 64)
Roda depois de atualizar_brasil.py e commodities_brasil.py.
"""
import collections, gzip, hashlib, json, re, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from commodities_brasil import commodity, sem_acento, TITULO, DADOS  # noqa: E402

UFS = "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split()
FATIAS = 64
SAIDA = DADOS / "empresas"


def chave(nome):
    """Mesma empresa escrita de jeitos diferentes ('LTDA.' / 'Ltda') cai na mesma chave."""
    s = sem_acento(nome or "").upper()
    s = re.sub(r"[^A-Z0-9]+", " ", s).strip()
    return s


def fatia(k):
    return int(hashlib.md5(k.encode()).hexdigest(), 16) % FATIAS


def gravar(path, data):
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    path.write_bytes(gzip.compress(raw, 9, mtime=0))


def main():
    vistos = set()
    emp = {}
    for uf in UFS:
        f = DADOS / f"{uf}.json.gz"
        if not f.exists():
            continue
        for feat in json.loads(gzip.decompress(f.read_bytes()))["features"]:
            p = feat["properties"]
            if p["p"] in vistos:
                continue
            vistos.add(p["p"])
            nome = (p.get("tit") or "").strip()
            k = chave(nome)
            if not k or k == "DADO NAO CADASTRADO":
                continue
            e = emp.get(k)
            if e is None:
                e = emp[k] = {"nomes": collections.Counter(), "uf": collections.Counter(), "f": collections.Counter(),
                              "c": collections.Counter(), "s": collections.Counter(), "anos": collections.Counter(),
                              "m": collections.Counter(), "area": 0.0, "tt": 0, "p": []}
            e["nomes"][nome] += 1
            ufs = p.get("uf") or [uf]
            for u in ufs:
                e["uf"][u] += 1
            fase = p.get("fase") or "—"
            e["f"][fase] += 1
            subs = p.get("subs") or "—"
            e["s"][subs] += 1
            com = commodity(subs)
            e["c"][com[0] if isinstance(com, tuple) else com] += 1
            if p.get("ano"):
                e["anos"][str(p["ano"])] += 1
            for m in (p.get("mun") or [])[:3]:
                e["m"][m] += 1
            e["area"] += p.get("area") or 0
            if TITULO.match(fase):
                e["tt"] += 1
            e["p"].append([p["p"], ufs[0], fase, subs, p.get("area"), p.get("ano"), p.get("ev") or ""])

    SAIDA.mkdir(parents=True, exist_ok=True)
    indice, fatias = [], collections.defaultdict(dict)
    for k, e in emp.items():
        nome = e["nomes"].most_common(1)[0][0]
        top_uf = e["uf"].most_common(1)[0][0]
        top_c = e["c"].most_common(1)[0][0]
        indice.append([nome, fatia(k), len(e["p"]), round(e["area"]), top_uf, top_c, e["tt"], len(e["uf"])])
        e["p"].sort(key=lambda r: (-(r[5] or 0), r[0]))
        fatias[fatia(k)][nome] = {
            "n": nome, "outros": [n for n, _ in e["nomes"].most_common(6)[1:]], "t": len(e["p"]), "a": round(e["area"], 2),
            "tt": e["tt"], "uf": dict(e["uf"]), "f": dict(e["f"]), "c": dict(e["c"].most_common(20)),
            "s": dict(e["s"].most_common(20)), "anos": dict(sorted(e["anos"].items())), "m": e["m"].most_common(15),
            "p": e["p"],
        }
    indice.sort(key=lambda r: (-r[2], r[0]))
    for n in range(FATIAS):
        gravar(SAIDA / f"{n:02d}.json.gz", fatias.get(n, {}))
    base = json.loads((DADOS / "manifest.json").read_text())["base_anm"]
    gravar(DADOS / "empresas.json.gz", {"schema": 1, "base_anm": base, "fatias": FATIAS,
                                        "campos": ["nome", "fatia", "processos", "area_ha", "uf_principal", "commodity_principal", "titulos", "ufs"],
                                        "empresas": indice})
    print(f"Empresas: {len(indice)} titulares · {len(vistos)} processos")


if __name__ == "__main__":
    main()
