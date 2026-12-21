#!/usr/bin/env python3
"""Remineralizadores do Brasil: estabelecimentos registrados no MAPA (SIPEAGRO, classificação REMINERALIZADOR)
ligados às lavras da ANM do mesmo CNPJ, para pôr cada um no mapa.

Entrada: fontes/sipeagrofertilizante.csv (dados abertos do MAPA; o portal do MAPA recusa conexões de fora do Brasil,
então o arquivo é baixado no Brasil e colocado no repositório) e, se existir, data/remineralizadores.json (pontos
de mina conferidos à mão para Goiás, usados no lugar da posição automática).
Saída: brasil/agro/remineralizadores.json
Posição: 1) ponto conferido à mão; 2) centro das poligonais de lavra da ANM do mesmo CNPJ no mesmo estado;
3) centro aproximado do município (marcado como aproximado). CPF nunca é publicado."""
import csv, datetime as dt, gzip, io, json, re, sys, unicodedata
from pathlib import Path


def centro(g):
    """Centro aproximado (média dos vértices do maior anel); basta para pôr um marcador."""
    if not g:
        return None
    polis = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"] if g["type"] == "MultiPolygon" else []
    anel = max((p[0] for p in polis if p), key=len, default=None)
    if not anel:
        return None
    return sum(x for x, _ in anel) / len(anel), sum(y for _, y in anel) / len(anel)

def dentro(x, y, g):
    """Ponto dentro de Polygon/MultiPolygon (raio cruzando arestas; buracos contam)."""
    polis = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"] if g["type"] == "MultiPolygon" else []
    for pol in polis:
        c = False
        for anel in pol:
            n = len(anel)
            for i in range(n):
                x1, y1 = anel[i][:2]
                x2, y2 = anel[i - 1][:2]
                if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                    c = not c
        if c:
            return True
    return False


_GEO = {}


def geologia(uf, x, y):
    """Unidade do mapa geológico do SGB (brasil/geologia/UF.json.gz) sob o ponto: [sigla, nome, litotipos]."""
    if uf not in _GEO:
        f = B / "geologia" / f"{uf}.json.gz"
        feats = json.load(gzip.open(f))["features"] if f.exists() else []
        idx = []
        for ft in feats:
            g = ft.get("geometry")
            if not g:
                continue
            pts = [c for pol in ([g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]) for c in pol[0]]
            if pts:
                idx.append((min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts), ft))
        _GEO[uf] = idx
    for x0, y0, x1, y1, ft in _GEO[uf]:
        if x0 <= x <= x1 and y0 <= y <= y1 and dentro(x, y, ft["geometry"]):
            p = ft["properties"]
            p = p if isinstance(p, list) else list(p.values())
            return [p[1], p[2], p[3]] if len(p) >= 4 else None
    return None


RAIZ = Path(__file__).resolve().parents[1]
B = RAIZ / "brasil"
NAO_ROCHA = re.compile(r"AREIA|AGUA|ARGILA|CAULIM|BAUXITA|ALUMINIO|ZINCO|OURO|CASCALHO|SAIBRO|AMIANTO|TURFA|DIAMANTE|FERRO|MANGANES|COBRE|NIQUEL|ESTANHO|CASSITERITA|ESMERALDA|GEMA|TERRAS RARAS|LITIO|NIOBIO|TITANIO|ILMENITA")
LAVRA = re.compile(r"CONCESS|LICENCIAMENTO|LAVRA GARIMP|REGISTRO DE EXTRA|REQUERIMENTO DE LAVRA|DIREITO DE REQUERER", re.I)
norm = lambda s: re.sub(r"\s+", " ", unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().upper()).strip()
dig = lambda s: re.sub(r"\D", "", str(s or ""))
SUF = re.compile(r"\b(LTDA|LIMITADA|S ?A|S/A|ME|EPP|EIRELI|MEI|EM RECUPERACAO JUDICIAL|INDUSTRIA E COMERCIO|COMERCIO E INDUSTRIA)\b")
chave = lambda s: re.sub(r"[^A-Z0-9]", "", SUF.sub(" ", re.sub(r"[^A-Z0-9/ ]", " ", norm(s))))


def ler_csv(p):
    raw = Path(p).read_bytes()
    for enc in ("utf-8-sig", "latin-1"):
        try:
            txt = raw.decode(enc); break
        except UnicodeDecodeError:
            pass
    return list(csv.DictReader(io.StringIO(txt), delimiter=";"))


SO_CORRETIVO = re.compile(r"CALC|DOLOM|MARGA|CONCHA|GIPSITA|GESSO|SERPENTIN|MAGNESITA")
TIPOS = {
    "remin": dict(classe="REMINERALIZ", nome="Remineralizador", saida="remineralizadores.json", aceita=lambda s: not NAO_ROCHA.search(s), manual=True),
    "corretivo": dict(classe="CORRETIVO", nome="Corretivo", saida="corretivos.json", aceita=lambda s: bool(SO_CORRETIVO.search(s)), manual=False),
}


def main(arq=RAIZ / "fontes" / "sipeagrofertilizante.csv", tipo="remin"):
    T = TIPOS[tipo]
    linhas = [r for r in ler_csv(arq) if T["classe"] in norm(r.get("CLASSIFICACAO"))]
    print(len(linhas), "linhas de", T["nome"], flush=True)
    # CNPJ -> nomes de titular (base de CNPJ do IntegraGeo)
    cnpj_nome = {}
    for f in sorted((B / "empresas").glob("cnpj-*.json.gz")):
        for nome, x in json.loads(gzip.decompress(f.read_bytes())).items():
            if isinstance(x, dict) and x.get("cnpj"):
                cnpj_nome.setdefault(x["cnpj"], set()).add(chave(nome))
    # processos por titular (só fases de lavra) e centróides por município
    ufs = sorted({r["UNIDADE_DA_FEDERACAO"].strip() for r in linhas})
    proc_tit, mun_pts = {}, {}
    for uf in ufs:
        a = B / "dados" / f"{uf}.json.gz"
        if not a.exists():
            continue
        for f in json.loads(gzip.decompress(a.read_bytes()))["features"]:
            p = f["properties"]
            c = centro(f.get("geometry"))
            if not c:
                continue
            for m in p.get("mun") or []:
                mun_pts.setdefault(norm(m), []).append(c)
            if LAVRA.search(p.get("fase") or ""):
                proc_tit.setdefault((uf, chave(p.get("tit"))), []).append([round(c[0], 5), round(c[1], 5), p["p"], p.get("fase", ""), p.get("subs", ""), [norm(m) for m in p.get("mun") or []]])
    # pontos conferidos à mão (Goiás)
    manual = {}
    mp = RAIZ / "data" / "remineralizadores.json"
    if T["manual"] and mp.exists():
        for f in json.load(open(mp))["features"]:
            q = f["properties"]
            if q.get("reg_mapa"):
                manual[q["reg_mapa"].strip()] = (f["geometry"]["coordinates"], q.get("tipo_ponto", ""), q.get("bases_pct"))
    out, cont = [], {"conferido": 0, "lavra_anm": 0, "municipio": 0, "sem_local": 0}
    vistos = set()
    for r in linhas:
        reg = r.get("NUMERO_REGISTRO_ESTABELECIMENTO", "").strip()
        if reg in vistos:
            continue
        vistos.add(reg)
        uf, mun = r["UNIDADE_DA_FEDERACAO"].strip(), r.get("MUNICIPIO", "").strip()
        bruto = str(r.get("CNPJ") or "")
        doc = dig(bruto)
        pj = "/" in bruto or len(doc) == 14  # o MAPA publica o CNPJ mascarado (**.***.915/***-**); CPF não tem barra
        if len(doc) != 14:
            doc = ""
        item = {"reg": reg, "status": r.get("STATUS_DO_REGISTRO", "").strip().capitalize(), "uf": uf, "mun": mun.title(),
                "cnpj": doc if pj else "", "razao": r.get("RAZAO_SOCIAL", "").strip() if pj else "Pessoa física",
                "fantasia": r.get("NOME_FANTASIA", "").strip() if pj else "", "atividade": r.get("ATIVIDADE", "").strip().capitalize()}
        nomes = (cnpj_nome.get(doc, set()) | {chave(item["razao"]), chave(item["fantasia"])}) - {""} if pj else set()
        lav = [q for nome in nomes for q in proc_tit.get((uf, nome), []) if T["aceita"](norm(q[4]))]
        rochas = {}
        for q in lav:
            k = q[4].replace(" P/ BRITA", "").replace(" INDUSTRIAL", "").strip().capitalize()
            rochas[k] = rochas.get(k, 0) + 1
        if rochas:
            item["rochas"] = [k for k, _ in sorted(rochas.items(), key=lambda kv: -kv[1])]
        if reg in manual:
            (x, y), tipo, bases = manual[reg]
            item.update(local="conferido", pts=[[x, y, "", tipo, ""]])
            if bases is not None:
                item["bases_pct"] = bases
            cont["conferido"] += 1
        else:
            pts = []
            for nome in nomes:
                pts += proc_tit.get((uf, nome), [])
            # só rochas que podem virar pó de rocha; areia, água, argila e minérios metálicos ficam de fora
            pts = [q for q in pts if T["aceita"](norm(q[4]))]
            no_mun = [q for q in pts if norm(f"{mun} ({uf})") in q[5]]
            pts = (no_mun or pts)
            if pts:
                item.update(local="lavra_anm", pts=[q[:5] for q in pts[:15]])
                cont["lavra_anm"] += 1
            else:
                mp_ = mun_pts.get(norm(f"{mun} ({uf})"))
                if mp_:
                    xs, ys = sorted(p[0] for p in mp_), sorted(p[1] for p in mp_)
                    item.update(local="municipio", pts=[[round(xs[len(xs) // 2], 4), round(ys[len(ys) // 2], 4), "", "", ""]])
                    cont["municipio"] += 1
                else:
                    item["local"] = "sem_local"
                    cont["sem_local"] += 1
        if item.get("pts") and item.get("local") != "municipio":
            try:
                gu = geologia(uf, item["pts"][0][0], item["pts"][0][1])
                if gu:
                    item["geo"] = gu
            except Exception as e:
                print("geologia", uf, e, file=sys.stderr)
        out.append(item)
    (B / "agro").mkdir(exist_ok=True)
    (B / "agro" / T["saida"]).write_text(json.dumps({"fonte": "MAPA · SIPEAGRO (dados abertos), estabelecimentos com classificação " + T["nome"] + "; posição pelas lavras da ANM do mesmo CNPJ",
        "gerado": dt.date.today().isoformat(), "total": len(out), "localizacao": cont, "itens": out}, ensure_ascii=False, separators=(",", ":")))
    print(cont, flush=True)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] in TIPOS:
        main(tipo=sys.argv[1])
    else:
        main(*sys.argv[1:])
