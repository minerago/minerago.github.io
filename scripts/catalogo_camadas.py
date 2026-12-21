#!/usr/bin/env python3
"""Copia o catálogo de camadas da Plataforma P3M (SGB) para brasil/camadas/catalogo.json.

O site mostra essas camadas como WMS do servidor aberto do SGB (opendata.sgb.gov.br), sem passar por nós.
Guarda só o índice (grupo, título, nome da camada, endereço do serviço). Se a P3M estiver fora do ar,
mantém o arquivo anterior.
"""
import json, sys, urllib.request, datetime as dt
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "brasil" / "camadas" / "catalogo.json"
API = "https://p3mgeo.sgb.gov.br/api/"
UA = {"User-Agent": "IntegraGeo-catalogo/1.0 (+https://minerago.github.io/brasil/)"}


def get(p):
    return json.load(urllib.request.urlopen(urllib.request.Request(API + p, headers=UA), timeout=90))


def main():
    try:
        cats, cams = get("categorias/?lang=pt-BR"), get("camadas/?lang=pt-BR")
    except Exception as e:
        print("P3M indisponível, mantendo o catálogo anterior:", e)
        return 0
    por_id = {c["id"]: c for c in cams}
    vistos, grupos = set(), {}
    for c in cats:
        for t in c.get("temas") or []:
            itens = [(x, "") for x in (t.get("layers") or [])]
            for s in t.get("subtema") or []:
                itens += [(x, s.get("nm_subtema") or "") for x in (s.get("layers") or [])]
            for x, sub in itens:
                l = por_id.get(x.get("id"), x)
                nome, host = l.get("layername"), l.get("host_url")
                if not nome or not host or (nome, host) in vistos:
                    continue
                vistos.add((nome, host))
                grupos.setdefault((c.get("nm_categoria", ""), t.get("nm_tema", ""), sub), []).append([l.get("layertitle") or nome, nome, host])
    if len(vistos) < 100:
        print("Catálogo muito pequeno (", len(vistos), "), mantendo o anterior")
        return 0
    atual = json.loads(OUT.read_text()) if OUT.exists() else {"grupos": []}
    extra = [g for g in atual.get("grupos", []) if g.get("c", "").startswith("ANM")]
    novo = {"gerado": dt.date.today().isoformat(), "fontes": atual.get("fontes", {}),
            "grupos": extra + [{"c": k[0], "t": k[1], "s": k[2], "l": v} for k, v in grupos.items()]}
    OUT.write_text(json.dumps(novo, ensure_ascii=False, separators=(",", ":")))
    print(len(vistos), "camadas em", len(grupos), "grupos")
    return 0


if __name__ == "__main__":
    sys.exit(main())
