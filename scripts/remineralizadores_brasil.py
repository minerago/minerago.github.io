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

RAIZ = Path(__file__).resolve().parents[1]
B = RAIZ / "brasil"
LAVRA = re.compile(r"CONCESS|LICENCIAMENTO|LAVRA GARIMP|REGISTRO DE EXTRA|REQUERIMENTO DE LAVRA|DIREITO DE REQUERER", re.I)
norm = lambda s: re.sub(r"\s+", " ", unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().upper()).strip()
dig = lambda s: re.sub(r"\D", "", str(s or ""))


def ler_csv(p):
    raw = Path(p).read_bytes()
    for enc in ("utf-8-sig", "latin-1"):
        try:
            txt = raw.decode(enc); break
        except UnicodeDecodeError:
            pass
    return list(csv.DictReader(io.StringIO(txt), delimiter=";"))


def main(arq=RAIZ / "fontes" / "sipeagrofertilizante.csv"):
    linhas = [r for r in ler_csv(arq) if "REMINERALIZ" in norm(r.get("CLASSIFICACAO"))]
    print(len(linhas), "linhas de remineralizador", flush=True)
    # CNPJ -> nomes de titular (base de CNPJ do IntegraGeo)
    cnpj_nome = {}
    for f in sorted((B / "empresas").glob("cnpj-*.json.gz")):
        for nome, x in json.loads(gzip.decompress(f.read_bytes())).items():
            if isinstance(x, dict) and x.get("cnpj"):
                cnpj_nome.setdefault(x["cnpj"], set()).add(norm(nome))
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
                proc_tit.setdefault((uf, norm(p.get("tit"))), []).append([round(c[0], 5), round(c[1], 5), p["p"], p.get("fase", ""), p.get("subs", "")])
    # pontos conferidos à mão (Goiás)
    manual = {}
    mp = RAIZ / "data" / "remineralizadores.json"
    if mp.exists():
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
        doc = dig(r.get("CNPJ"))
        pj = len(doc) == 14
        item = {"reg": reg, "status": r.get("STATUS_DO_REGISTRO", "").strip().capitalize(), "uf": uf, "mun": mun.title(),
                "cnpj": doc if pj else "", "razao": r.get("RAZAO_SOCIAL", "").strip() if pj else "Pessoa física",
                "fantasia": r.get("NOME_FANTASIA", "").strip() if pj else "", "atividade": r.get("ATIVIDADE", "").strip().capitalize()}
        if reg in manual:
            (x, y), tipo, bases = manual[reg]
            item.update(local="conferido", pts=[[x, y, "", tipo, ""]])
            if bases is not None:
                item["bases_pct"] = bases
            cont["conferido"] += 1
        else:
            pts = []
            for nome in (cnpj_nome.get(doc, set()) | {norm(item["razao"])}) if pj else set():
                pts += proc_tit.get((uf, nome), [])
            if pts:
                item.update(local="lavra_anm", pts=pts[:30])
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
        out.append(item)
    (B / "agro").mkdir(exist_ok=True)
    (B / "agro" / "remineralizadores.json").write_text(json.dumps({"fonte": "MAPA · SIPEAGRO (dados abertos), estabelecimentos com classificação Remineralizador; posição pelas lavras da ANM do mesmo CNPJ",
        "gerado": dt.date.today().isoformat(), "total": len(out), "localizacao": cont, "itens": out}, ensure_ascii=False, separators=(",", ":")))
    print(cont, flush=True)


if __name__ == "__main__":
    main(*sys.argv[1:])
