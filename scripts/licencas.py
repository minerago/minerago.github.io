#!/usr/bin/env python3
"""
Minera GO - licenças ambientais da mineração emitidas pela SEMAD (Sistema Ipê) -> data/licencas.json

Roda sozinho no fim de scripts/atualizar.py (todo dia, no GitHub) e também à mão:
    python scripts/licencas.py                  # tenta baixar do Portal Dados Abertos Goiás
    python scripts/licencas.py --pasta PASTA    # usa CSVs já baixados (licencas*ipe_AAAAMM*.csv)

O portal do governo não responde a acessos de fora do Brasil (os computadores do GitHub ficam
nos EUA). Por isso, se o download falhar, o robô usa as planilhas guardadas em data/semad/:
basta subir ali, todo mês, a planilha nova baixada do portal (GitHub: Add file > Upload files).
Se a planilha mais recente ficar com mais de 2 meses de atraso, scripts/alerta.py avisa.

Fonte: https://dadosabertos.go.gov.br/dataset/licencas-ambientais-ipe
(uma planilha por mês, licenças emitidas desde jan/2025, atualização mensal).

Só ficam as licenças com alguma atividade de mineração (grupo B do Anexo Único do
Decreto estadual 9.710/2020). A planilha não traz o número do processo da ANM: quando o
próprio empreendedor escreveu o número no nome do empreendimento e o processo existe no
SIGMINE, ele vai em "anm" (ligação certa). Não há casamento por nome ou município.
CPF/CNPJ não é guardado.

Formato:
  meta: fonte, atualizado (dia em que o robô rodou), meses (AAAA-MM com dados), total
  at:   {código: descrição}  (atividades de mineração que aparecem)
  itens: [{n, v, emp, tit, mun, at:[códigos], tipo, em (AAAA-MM-DD), val, st, anm:[...]}]
"""
import argparse, csv, datetime as dt, glob, io, json, os, re, unicodedata

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "data")
PASTA_LOCAL = os.path.join(DADOS, "semad")
PAGINA = "https://dadosabertos.go.gov.br/dataset/licencas-ambientais-ipe"
API = "https://dadosabertos.go.gov.br/api/3/action/package_show?id=licencas-ambientais-ipe"
UA = {"User-Agent": "MineraGO/1.0 (+https://minerago.github.io)"}
csv.field_size_limit(10_000_000)

RE_AT = re.compile(r"(?:^|,\s*)([A-Z]\d+(?:\.\d+)*)\s+-\s+")
RE_ANM = re.compile(r"(?<!\d)(8\d{2})\.?\s?(\d{3})\s*/\s*((?:19|20)\d{2})(?!\d)")


def sem_acento(s):
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().upper().strip()


def atividades(txt):
    """'B3.1 - Extração..., A1.1.3 - Conversão...' -> {código: descrição}"""
    txt = txt or ""
    pos = [(m.start(1), m.end(), m.group(1)) for m in RE_AT.finditer(txt)]
    out = {}
    for i, (ini, fim_cod, cod) in enumerate(pos):
        fim = pos[i + 1][0] if i + 1 < len(pos) else len(txt)
        desc = txt[fim_cod:fim].strip().rstrip(",").strip()
        out[cod] = desc
    return out


def curta(desc):
    """descrição curta para gráficos: corta em ', inclusive', ';' e '('"""
    d = re.split(r",\s*inclusive|;|\s\(", desc)[0].strip().rstrip(".")
    if len(d) > 90:
        d = d[:88].rsplit(" ", 1)[0].rstrip(",") + "…"
    return d


def tipo_lic(t):
    """'REGISTRO ELETRÔNICO (INTEGRAÇÃO)' -> 'Registro eletrônico (integração)'"""
    t = " ".join((t or "").split())
    return t[:1] + t[1:].lower() if t.isupper() else t


def ler_csv(dados):
    for enc in ("utf-8-sig", "latin-1"):
        try:
            txt = dados.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    sep = ";" if txt.split("\n", 1)[0].count(";") > txt.split("\n", 1)[0].count(",") else ","
    return list(csv.DictReader(io.StringIO(txt), delimiter=sep))


def links_csv():
    import requests
    urls = []
    try:
        r = requests.get(API, headers=UA, timeout=20)
        r.raise_for_status()
        for rec in r.json()["result"]["resources"]:
            u = rec.get("url") or ""
            if u.lower().endswith(".csv") or (rec.get("format") or "").lower() == "csv":
                urls.append(u)
    except Exception as erro:
        print("Licenças: API do portal indisponível, lendo a página do conjunto:", erro)
    if not urls:
        r = requests.get(PAGINA, headers=UA, timeout=20)
        r.raise_for_status()
        for u in re.findall(r'href="([^"]+\.csv)"', r.text, flags=re.I):
            urls.append(u if u.startswith("http") else "https://dadosabertos.go.gov.br" + u)
    urls = sorted(set(urls))
    if not urls:
        raise RuntimeError("nenhuma planilha CSV encontrada no Portal Dados Abertos Goiás")
    return urls


def fontes(pasta=None):
    if pasta:
        for c in sorted(glob.glob(os.path.join(pasta, "*.csv"))):
            yield os.path.basename(c), open(c, "rb").read()
        return
    import requests
    try:
        baixados = []
        for u in links_csv():
            r = requests.get(u, headers=UA, timeout=120)
            r.raise_for_status()
            baixados.append((u.rsplit("/", 1)[-1], r.content))
    except Exception as erro:
        if not glob.glob(os.path.join(PASTA_LOCAL, "*.csv")):
            raise
        print("Licenças: portal indisponível (" + type(erro).__name__ + "), usando as planilhas de data/semad/")
        yield from fontes(PASTA_LOCAL)
        return
    yield from baixados


def gerar(pasta=None):
    procs = set()
    try:
        for f in json.load(open(os.path.join(DADOS, "processos.json"), encoding="utf-8"))["features"]:
            procs.add(f["properties"]["p"])
    except Exception:
        pass
    licencas, descr, meses, arquivos = {}, {}, set(), 0
    for nome, dados in fontes(pasta):
        arquivos += 1
        for r in ler_csv(dados):
            ats = atividades(r.get("atividade"))
            mineracao = {c: d for c, d in ats.items() if c.startswith("B")}
            em = (r.get("data_emissao") or "")[:10]
            if re.match(r"\d{4}-\d{2}-\d{2}", em):
                meses.add(em[:7])
            if not mineracao:
                continue
            for c, d in mineracao.items():
                descr.setdefault(c, curta(d))
            num = (r.get("numero_licenca") or "").strip()
            try:
                versao = int(r.get("versao") or 0)
            except ValueError:
                versao = 0
            emp = " ".join((r.get("nome_empreendimento") or "").split())
            anm = []
            for a, b, ano in RE_ANM.findall(emp):
                p = f"{a}.{b}/{ano}"
                if p in procs and p not in anm:
                    anm.append(p)
            item = {
                "n": num, "v": versao, "emp": emp,
                "tit": " ".join((r.get("nome_razao_social") or "").split()),
                "mun": " ".join((r.get("municipio_empreendimento") or "").split()),
                "at": list(mineracao), "tipo": tipo_lic(r.get("tipo_licenca")),
                "em": em, "val": (r.get("data_validade") or "")[:10],
                "st": (r.get("status") or "").strip(), "anm": anm,
            }
            velho = licencas.get(num)
            if not velho or (item["v"], item["em"]) >= (velho["v"], velho["em"]):
                licencas[num] = item
    if not arquivos:
        raise RuntimeError("nenhuma planilha lida")
    itens = sorted(licencas.values(), key=lambda x: (x["em"], x["n"]), reverse=True)
    saida = {
        "meta": {"fonte": PAGINA, "atualizado": dt.date.today().isoformat(),
                 "meses": sorted(meses), "total": len(itens), "arquivos": arquivos},
        "at": dict(sorted(descr.items())),
        "itens": itens,
    }
    json.dump(saida, open(os.path.join(DADOS, "licencas.json"), "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))
    print(f"Licenças ambientais de mineração (SEMAD): {len(itens)} em {arquivos} planilhas,"
          f" {sum(1 for i in itens if i['anm'])} ligadas a processo da ANM")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--pasta")
    gerar(ap.parse_args().pasta)
