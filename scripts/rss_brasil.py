#!/usr/bin/env python3
"""Feeds RSS das novidades do SIGMINE para o IntegraGeo Brasil.

Lê brasil/dados/novidades.json.gz (gerado por atualizar_brasil.py) e grava em brasil/rss/:
  brasil.xml        tudo o que mudou no Brasil
  <UF>.xml          um feed por estado
  c-<slug>.xml      um feed por commodity
  feeds.json        lista dos feeds, usada pela tela "Alertas"
Sem novidades ainda, os feeds são criados vazios (válidos) para já poderem ser assinados.
"""
import collections, datetime as dt, gzip, json, re, sys
from email.utils import format_datetime
from pathlib import Path
from xml.sax.saxutils import escape

sys.path.insert(0, str(Path(__file__).resolve().parent))
from commodities_brasil import commodity, sem_acento, DADOS  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "brasil/rss"
SITE = "https://minerago.github.io/brasil/"
UFS = "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split()
NOMES_UF = dict(zip(UFS, ["Acre", "Alagoas", "Amazonas", "Amapá", "Bahia", "Ceará", "Distrito Federal", "Espírito Santo", "Goiás",
                          "Maranhão", "Minas Gerais", "Mato Grosso do Sul", "Mato Grosso", "Pará", "Paraíba", "Pernambuco", "Piauí",
                          "Paraná", "Rio de Janeiro", "Rio Grande do Norte", "Rondônia", "Roraima", "Rio Grande do Sul",
                          "Santa Catarina", "Sergipe", "São Paulo", "Tocantins"]))
MAX_ITENS = 300
PREP = {"AC": "no", "AL": "em", "AM": "no", "AP": "no", "BA": "na", "CE": "no", "DF": "no", "ES": "no", "GO": "em", "MA": "no", "MG": "em", "MS": "em", "MT": "em", "PA": "no", "PB": "na", "PE": "em", "PI": "no", "PR": "no", "RJ": "no", "RN": "no", "RO": "em", "RR": "em", "RS": "no", "SC": "em", "SE": "em", "SP": "em", "TO": "no"}
TIPOS = {"novo": "Novo processo", "fase": "Mudança de fase", "titular": "Mudança de titular", "evento": "Novo evento", "saiu": "Saiu da base"}


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", sem_acento(s).lower()).strip("-")


def data_rss(d):
    return format_datetime(dt.datetime.fromisoformat(d).replace(hour=8, tzinfo=dt.timezone(dt.timedelta(hours=-3))))


def item(i, dia):
    uf = (i.get("uf") or ["—"])[0]
    mun = ", ".join(i.get("m") or []) or NOMES_UF.get(uf, uf)
    titulo = f'{TIPOS.get(i["t"], i["t"])} · {i["p"]} · {(i.get("s") or "").title()} · {mun}'
    linhas = [f'Titular: {i.get("ti") or "—"}', f'Fase: {i.get("f") or "—"}']
    if i["t"] == "fase":
        linhas.insert(0, f'Fase anterior: {i.get("fa") or "—"}')
    if i["t"] == "titular":
        linhas.insert(0, f'Titular anterior: {i.get("ta") or "—"}')
    if i.get("e"):
        linhas.append(f'Último evento: {i["e"]}')
    link = f'{SITE}?uf={uf}&processo={i["p"]}' if i["t"] != "saiu" else f'{SITE}?view=news'
    guid = f'{dia["data"]}:{i["t"]}:{i["p"]}'
    return (f"<item><title>{escape(titulo)}</title><link>{escape(link)}</link>"
            f'<guid isPermaLink="false">{escape(guid)}</guid><pubDate>{data_rss(dia["data"])}</pubDate>'
            f"<description>{escape('<br>'.join(escape(x) for x in linhas))}</description></item>")


def feed(nome, desc, arquivo, itens, ultima):
    agora = format_datetime(dt.datetime.now(dt.timezone.utc))
    xml = ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>'
           f"<title>{escape(nome)}</title><link>{SITE}</link><description>{escape(desc)}</description><language>pt-BR</language>"
           f'<atom:link href="{SITE}rss/{arquivo}" rel="self" type="application/rss+xml"/>'
           f"<lastBuildDate>{agora}</lastBuildDate><ttl>720</ttl>" + "".join(itens[:MAX_ITENS]) + "</channel></rss>\n")
    (OUT / arquivo).write_text(xml, encoding="utf-8")
    return {"arquivo": arquivo, "nome": nome, "itens": min(len(itens), MAX_ITENS), "ultima": ultima}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    f = DADOS / "novidades.json.gz"
    dias = json.loads(gzip.decompress(f.read_bytes()))["dias"] if f.exists() else []
    por_uf, por_com, todos = collections.defaultdict(list), collections.defaultdict(list), []
    for dia in dias:  # do mais recente para o mais antigo
        for i in dia["itens"]:
            x = item(i, dia)
            todos.append(x)
            for u in i.get("uf") or []:
                por_uf[u].append(x)
            nome, _ = commodity(i.get("s"))
            if nome:
                por_com[nome].append(x)
    ultima = dias[0]["data"] if dias else None
    lista = [feed("IntegraGeo Brasil · Novidades do SIGMINE", "Processos novos, mudanças de fase e de titular e novos eventos na ANM, em todo o Brasil.", "brasil.xml", todos, ultima)]
    for u in UFS:
        lista.append(feed(f"IntegraGeo · Novidades {PREP[u]} {NOMES_UF[u]}", f"O que mudou nos processos minerários da ANM {PREP[u]} {NOMES_UF[u]}.", f"{u}.xml", por_uf.get(u, []), ultima) | {"uf": u})
    coms = json.loads((DADOS / "commodities.json").read_text())["commodities"] if (DADOS / "commodities.json").exists() else {}
    for nome in sorted(set(coms) | set(por_com)):
        lista.append(feed(f"IntegraGeo · Novidades de {nome}", f"O que mudou nos processos de {nome.lower()} da ANM em todo o Brasil.", f"c-{slug(nome)}.xml", por_com.get(nome, []), ultima) | {"commodity": nome})
    (OUT / "feeds.json").write_text(json.dumps({"schema": 1, "ultima": ultima, "feeds": lista}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"RSS: {len(lista)} feeds · {len(todos)} itens · última base {ultima}")


if __name__ == "__main__":
    main()
