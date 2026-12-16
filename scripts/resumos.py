#!/usr/bin/env python3
"""
Minera GO - feeds de novidades (RSS) e histórico diário da base.

Roda sozinho no fim de scripts/atualizar.py (todo dia, no GitHub) e também à mão:
    python scripts/resumos.py

Gera:
  data/feeds/todos.xml              todas as novidades (processos novos, mudanças de fase, eventos, saídas)
  data/feeds/mun/<município>.xml    só as de um município
  data/feeds/sub/<substância>.xml   só as de uma substância
  data/feeds/indice.json            nomes -> arquivos
  data/historico.json               um resumo por data da base da ANM: total, por fase, substância e região

Os feeds podem ser assinados em qualquer leitor de RSS (Feedly, Inoreader, Outlook, Thunderbird)
ou virar e-mail com serviços gratuitos de "RSS para e-mail".
"""
import datetime as dt, email.utils, json, os, re, unicodedata
from collections import Counter
from xml.sax.saxutils import escape

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "data")
SITE = "https://minerago.github.io/"
MAX_ITENS = 100


def slug(t):
    t = unicodedata.normalize("NFD", t or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-") or "sem-nome"


def cap(t):
    t = (t or "").lower()
    return t[:1].upper() + t[1:]


def digitos(p):
    return re.sub(r"\D", "", p or "")


def titulo(e, sub):
    p, fase = e.get("p", ""), cap(e.get("fase"))
    tipo = e.get("t")
    if tipo == "novo":
        o = f"Novo processo {p} · {fase}"
    elif tipo == "fase":
        o = f"{p} mudou de fase: {cap(e.get('de'))} → {fase}"
    elif tipo == "saiu":
        o = f"{p} saiu da base ativa do SIGMINE"
    else:
        o = f"{p}: {e.get('ev', 'novo evento')}"
    extra = " · ".join(x for x in [cap(sub) if sub else "", ", ".join(e.get("mun") or [])] if x)
    return o + (f" ({extra})" if extra else "")


def rss(nome, desc, link, itens):
    agora = email.utils.format_datetime(dt.datetime.now(dt.timezone.utc))
    corpo = []
    for e, sub in itens[:MAX_ITENS]:
        data = dt.datetime.fromisoformat(e["d"]).replace(hour=9, tzinfo=dt.timezone.utc)
        url = SITE + "#p-" + digitos(e.get("p"))
        guid = f"{e.get('p')}-{e.get('d')}-{e.get('t')}-{digitos(e.get('ev', ''))}"
        descr = f"Titular: {e.get('tit') or '-'}. Fase: {cap(e.get('fase'))}."
        if e.get("ev"):
            descr += f" Último evento: {e['ev']}."
        corpo.append(f"<item><title>{escape(titulo(e, sub))}</title><link>{escape(url)}</link>"
                     f"<guid isPermaLink=\"false\">{escape(guid)}</guid>"
                     f"<pubDate>{email.utils.format_datetime(data)}</pubDate><description>{escape(descr)}</description></item>")
    return ("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<rss version=\"2.0\"><channel>"
            f"<title>{escape(nome)}</title><link>{escape(link)}</link><description>{escape(desc)}</description>"
            f"<language>pt-BR</language><lastBuildDate>{agora}</lastBuildDate>{''.join(corpo)}</channel></rss>\n")


def gravar(caminho, texto):
    os.makedirs(os.path.dirname(caminho), exist_ok=True)
    antigo = open(caminho, encoding="utf-8").read() if os.path.exists(caminho) else None
    # não reescreve só por causa da data de geração (evita commits sem mudança real)
    limpa = lambda t: re.sub(r"<lastBuildDate>.*?</lastBuildDate>", "", t or "")
    if antigo is None or limpa(antigo) != limpa(texto):
        open(caminho, "w", encoding="utf-8").write(texto)


def gerar():
    procs = json.load(open(os.path.join(DADOS, "processos.json"), encoding="utf-8"))
    hist = json.load(open(os.path.join(DADOS, "mudancas.json"), encoding="utf-8")) if os.path.exists(os.path.join(DADOS, "mudancas.json")) else []
    mun = json.load(open(os.path.join(DADOS, "municipios.json"), encoding="utf-8"))
    regiao = {f["properties"]["nome"]: f["properties"].get("reg") for f in mun["features"]}
    props = {f["properties"]["p"]: f["properties"] for f in procs["features"]}

    # ---------------- feeds ----------------
    eventos = sorted(hist, key=lambda e: (e["d"], e.get("p", "")), reverse=True)
    com_sub = []
    for e in eventos:
        pr = props.get(e.get("p"), {})
        com_sub.append((e, e.get("sub") or pr.get("subs", ""), pr.get("mun") or e.get("mun") or []))
    pasta = os.path.join(DADOS, "feeds")
    gravar(os.path.join(pasta, "todos.xml"),
           rss("Minera GO · novidades em Goiás", "Processos minerários novos, mudanças de fase e eventos no SIGMINE/ANM em Goiás.",
               SITE, [(e, s) for e, s, _ in com_sub]))
    nomes_mun = sorted(regiao)
    nomes_sub = sorted({p.get("subs") for p in props.values() if p.get("subs")} | {s for _, s, _ in com_sub if s})
    indice = {"mun": {}, "sub": {}}
    for n in nomes_mun:
        sl = slug(n)
        indice["mun"][n] = f"mun/{sl}.xml"
        its = [(e, s) for e, s, ms in com_sub if n in ms]
        gravar(os.path.join(pasta, "mun", sl + ".xml"),
               rss(f"Minera GO · {n}", f"Novidades dos processos minerários em {n} (GO).", SITE + "?mun=" + n, its))
    for n in nomes_sub:
        sl = slug(n)
        indice["sub"][n] = f"sub/{sl}.xml"
        its = [(e, s) for e, s, _ in com_sub if s == n]
        gravar(os.path.join(pasta, "sub", sl + ".xml"),
               rss(f"Minera GO · {cap(n)}", f"Novidades dos processos minerários de {cap(n)} em Goiás.", SITE + "?sub=" + n, its))
    json.dump(indice, open(os.path.join(pasta, "indice.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

    # ---------------- histórico ----------------
    hpath = os.path.join(DADOS, "historico.json")
    h = json.load(open(hpath, encoding="utf-8")) if os.path.exists(hpath) else {"dias": {}}
    data = procs.get("meta", {}).get("atualizado") or dt.date.today().isoformat()
    fases, subs, regs = Counter(), Counter(), Counter()
    for p in props.values():
        fases[p.get("fase") or ""] += 1
        subs[p.get("subs") or ""] += 1
        for r in {regiao.get(m) for m in p.get("mun") or []} - {None}:
            regs[r] += 1
    novos = sum(1 for e in hist if e.get("d") == procs.get("meta", {}).get("processado") and e.get("t") == "novo")
    h["dias"][data] = {"t": len(props), "f": dict(sorted(fases.items())), "s": dict(sorted(subs.items())),
                       "r": dict(sorted(regs.items())), "n": novos}
    h["dias"] = dict(sorted(h["dias"].items()))
    json.dump(h, open(hpath, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"resumos: feeds de {len(nomes_mun)} municípios e {len(nomes_sub)} substâncias; histórico com {len(h['dias'])} dia(s)")


if __name__ == "__main__":
    gerar()
