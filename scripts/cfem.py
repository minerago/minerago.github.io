#!/usr/bin/env python3
"""
Minera GO - arrecadação de CFEM em Goiás (dados abertos da ANM) -> data/cfem.json

Roda sozinho no fim de scripts/atualizar.py (todo dia, no GitHub) e também à mão:
    python scripts/cfem.py                 # baixa da ANM o que for preciso
    python scripts/cfem.py --pasta PASTA   # usa CSVs já baixados (CFEM_Arrecadacao_AAAA_AAAA.csv)

Fonte: https://dadosabertos.anm.gov.br/CFEM/ (arquivos por períodos de 5 anos, a partir de 2002).
Para não baixar tudo todo dia, só o período do ano atual é baixado de novo; os anos mais antigos
ficam guardados no próprio data/cfem.json.

Formato (valores em reais, arredondados, sem correção pela inflação):
  meta: fonte, base (data do arquivo da ANM), completo_ate (último mês com dados completos)
  est:  {ano: total de Goiás}
  estm: {ano: [12 meses]}            (últimos 3 anos)
  mun:  {código IBGE: {ano: valor}}
  sub:  {substância: {ano: valor}}
  ms:   {código IBGE: {substância: {ano: valor}}}   (a partir de ANO_DETALHE)
  proc: {"860.017/2001": {ano: valor}}               (a partir de ANO_DETALHE)
"""
import argparse, csv, datetime as dt, io, json, os, statistics
from collections import defaultdict

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "data")
URL = "https://dadosabertos.anm.gov.br/CFEM/CFEM_Arrecadacao_{}_{}.csv"
INICIO = 2002
ANO_DETALHE = 2017
csv.field_size_limit(10_000_000)


def periodos(ate):
    ini = INICIO
    while ini <= ate:
        yield ini, ini + 4
        ini += 5


def valor(txt):
    t = (txt or "").strip()
    if not t:
        return 0.0
    if "," in t:
        t = t.replace(".", "").replace(",", ".")
    try:
        return float(t)
    except ValueError:
        return 0.0


def num_processo(proc, ano):
    proc, ano = (proc or "").strip(), (ano or "").strip()
    if not proc.isdigit() or not ano.isdigit():
        return None
    s = f"{int(proc):06d}"
    return f"{s[:3]}.{s[3:]}/{ano}"


def linhas(fonte):
    """Lê o CSV da ANM (latin-1, separado por vírgula, decimais com vírgula) só com as linhas de Goiás."""
    for c in csv.DictReader(fonte):
        if (c.get("UF") or "").strip() == "GO":
            yield c


def _linhas_http(r):
    """Lê a resposta aos pedaços e devolve linha a linha (latin-1), mantendo a conexão aberta até o fim."""
    resto = b""
    try:
        for bloco in r.iter_content(chunk_size=1 << 20):
            resto += bloco
            *prontas, resto = resto.split(b"\n")
            for l in prontas:
                yield l.decode("latin-1") + "\n"
        if resto:
            yield resto.decode("latin-1")
    finally:
        r.close()


def abrir_fonte(ini, fim, pasta=None):
    """Devolve (linhas do CSV, data do arquivo) ou (None, None) se o período não existir."""
    nome = f"CFEM_Arrecadacao_{ini}_{fim}.csv"
    if pasta:
        caminho = os.path.join(pasta, nome)
        if not os.path.exists(caminho):
            return None, None
        return open(caminho, encoding="latin-1", newline=""), None
    import requests
    r = requests.get(URL.format(ini, fim), stream=True, timeout=300)
    if r.status_code == 404:
        r.close()
        return None, None
    r.raise_for_status()
    return _linhas_http(r), r.headers.get("Last-Modified")


def soma(d, *chaves_e_valor):
    *ch, v = chaves_e_valor
    for k in ch[:-1]:
        d = d.setdefault(k, {})
    d[ch[-1]] = d.get(ch[-1], 0) + v


def gerar(pasta=None):
    caminho = os.path.join(DADOS, "cfem.json")
    antigo = {}
    if os.path.exists(caminho):
        try:
            antigo = json.load(open(caminho, encoding="utf-8"))
        except Exception:
            antigo = {}
    hoje = dt.date.today()
    tem = set(map(int, antigo.get("est", {}).keys()))
    baixar = []
    for i, f in periodos(hoje.year):
        atual = i <= hoje.year <= f
        anterior_no_1o_ano = f + 1 == hoje.year          # em janeiro de um período novo, o anterior ainda recebe dados
        faltando = not any(i <= a <= f for a in tem)
        if atual or anterior_no_1o_ano or faltando:
            baixar.append((i, f))
    novos = defaultdict(dict)  # estruturas só com os anos recalculados
    mens = defaultdict(lambda: [0.0] * 12)
    anos_lidos, base = set(), antigo.get("meta", {}).get("base", "")
    for ini, fim in baixar:
        fonte, lm = abrir_fonte(ini, fim, pasta)
        if fonte is None:
            continue
        if lm:
            base = dt.datetime.strptime(lm, "%a, %d %b %Y %H:%M:%S GMT").strftime("%d/%m/%Y")
        for c in linhas(fonte):
            try:
                ano, mes = int(c["Ano"]), int(c["Mês"])
            except (KeyError, ValueError):
                continue
            v = valor(c.get("ValorRecolhido"))
            if not v:
                continue
            a = str(ano)
            anos_lidos.add(ano)
            mun = (c.get("CodigoMunicipio") or "").strip()
            sub = " ".join((c.get("Substância") or "").split()).upper() or "NÃO INFORMADA"
            soma(novos["est"], a, v)
            if 1 <= mes <= 12:
                mens[a][mes - 1] += v
            if mun:
                soma(novos["mun"], mun, a, v)
            soma(novos["sub"], sub, a, v)
            if ano >= ANO_DETALHE:
                if mun:
                    soma(novos["ms"], mun, sub, a, v)
                p = num_processo(c.get("Processo"), c.get("AnoDoProcesso"))
                if p:
                    soma(novos["proc"], p, a, v)
        if hasattr(fonte, "close"):
            fonte.close()

    if not anos_lidos:
        raise RuntimeError("CFEM: nenhuma linha válida de Goiás; manter a versão anterior.")

    # junta: anos recalculados substituem os antigos
    def juntar(velho, novo, nivel):
        out = {}
        if nivel == 1:
            out = {a: v for a, v in (velho or {}).items() if int(a) not in anos_lidos}
            out.update(novo or {})
            return out
        for k in set(velho or {}) | set(novo or {}):
            r = juntar((velho or {}).get(k), (novo or {}).get(k), nivel - 1)
            if r:
                out[k] = r
        return out

    est = juntar(antigo.get("est"), novos["est"], 1)
    mun = juntar(antigo.get("mun"), novos["mun"], 2)
    sub = juntar(antigo.get("sub"), novos["sub"], 2)
    ms = juntar(antigo.get("ms"), novos["ms"], 3)
    proc = juntar(antigo.get("proc"), novos["proc"], 2)
    estm = {a: m for a, m in antigo.get("estm", {}).items() if int(a) not in anos_lidos}
    estm.update({a: m for a, m in mens.items()})
    ult = sorted(estm, key=int)[-3:]
    estm = {a: [round(x) for x in estm[a]] for a in ult}

    # último mês com dados completos: mês com pelo menos 40% da mediana dos 12 meses anteriores
    serie = [(int(a), i + 1, v) for a in sorted(estm, key=int) for i, v in enumerate(estm[a])]
    completo = ""
    for k in range(len(serie)):
        ant = [v for *_, v in serie[max(0, k - 12):k] if v > 0]
        if len(ant) >= 6 and serie[k][2] >= 0.4 * statistics.median(ant):
            completo = f"{serie[k][0]}-{serie[k][1]:02d}"
        elif len(ant) >= 6:
            break

    def arred(d):
        return {k: (round(v) if not isinstance(v, dict) else arred(v)) for k, v in sorted(d.items())}

    out = {"meta": {"fonte": "ANM - CFEM, dados abertos (dadosabertos.anm.gov.br/CFEM)", "base": base,
                    "processado": hoje.isoformat(), "completo_ate": completo, "ano_detalhe": ANO_DETALHE},
           "est": arred(est), "estm": estm, "mun": arred(mun), "sub": arred(sub), "ms": arred(ms), "proc": arred(proc)}
    json.dump(out, open(caminho, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"cfem: {len(est)} anos, {len(mun)} municípios, {len(sub)} substâncias, {len(proc)} processos; "
          f"completo até {completo}; {os.path.getsize(caminho) // 1024} KB")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--pasta", help="pasta com os CSVs já baixados")
    gerar(ap.parse_args().pasta)
