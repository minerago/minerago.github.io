#!/usr/bin/env python3
"""Resumo nacional por commodity para o IntegraGeo Brasil.

Lê os processos publicados em brasil/dados/<UF>.json.gz e a CFEM por substância em
brasil/indicadores/cfem-<UF>.json.gz, agrupa as substâncias da ANM em commodities e
grava brasil/dados/commodities.json. Roda depois de atualizar_brasil.py.
"""
import collections, datetime as dt, gzip, json, re, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DADOS = ROOT / "brasil/dados"
IND = ROOT / "brasil/indicadores"

CLASSES = [
    ("metalicos", "Minerais metálicos", "Ferro, ouro, cobre, manganês, alumínio, níquel e demais metais."),
    ("criticos", "Minerais críticos e estratégicos", "Lítio, terras raras, nióbio, grafita e outros insumos da transição energética."),
    ("agro", "Agrominerais", "Fosfato, potássio e calcário para corretivos e fertilizantes."),
    ("industriais", "Minerais industriais", "Caulim, feldspato, gipsita, talco, sal-gema e outros insumos industriais."),
    ("construcao", "Materiais de construção", "Areia, cascalho, saibro, argila e rochas para brita."),
    ("ornamentais", "Rochas ornamentais", "Granito, mármore, quartzito, ardósia e outras rochas de revestimento."),
    ("gemas", "Gemas e diamante", "Diamante, esmeralda, água-marinha, ametista, turmalina e outras gemas."),
    ("energeticos", "Minerais energéticos", "Carvão, turfa, urânio e folhelho."),
    ("agua", "Águas minerais", "Água mineral e potável de mesa."),
]
CRITICOS = {"Lítio", "Terras raras", "Nióbio", "Grafita", "Níquel", "Cobalto", "Cobre", "Vanádio", "Tântalo", "Tungstênio",
            "Titânio", "Silício", "Potássio", "Fosfato", "Manganês", "Alumínio", "Estanho", "Cromo", "Molibdênio", "Platina", "Urânio"}

def sem_acento(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn").upper()

# (padrão, commodity, classe) — a primeira regra que casar vence
REGRAS = [
    (r"AGUA MINERAL|AGUA POTAVEL|AGUA TERMAL", "Água mineral", "agua"),
    (r"SAL ?GEMA|SAL MARINHO|HALITA", "Sal-gema", "industriais"),
    (r"TERRAS? RARAS?|MONAZITA|XENOTIMA", "Terras raras", "criticos"),
    (r"LITIO|ESPODUMENIO|PETALITA|LEPIDOLITA|AMBLIGONITA", "Lítio", "criticos"),
    (r"NIOBIO|PIROCLORO|COLUMBITA", "Nióbio", "criticos"),
    (r"TANTAL", "Tântalo", "criticos"),
    (r"GRAFITA|GRAFITE", "Grafita", "criticos"),
    (r"COBALTO", "Cobalto", "criticos"),
    (r"VANADIO", "Vanádio", "criticos"),
    (r"TUNGSTENIO|SCHEELITA|VOLFRAMITA|WOLFRAMITA", "Tungstênio", "criticos"),
    (r"MOLIBDENIO|MOLIBDENITA", "Molibdênio", "criticos"),
    (r"TITANIO|ILMENITA|RUTILO|ANATASIO", "Titânio", "criticos"),
    (r"SILICIO|QUARTZO INDUSTRIAL", "Silício", "criticos"),
    (r"URANIO", "Urânio", "energeticos"),
    (r"OURO", "Ouro", "metalicos"),
    (r"FERRO|HEMATITA|ITABIRITO|MAGNETITA", "Ferro", "metalicos"),
    (r"COBRE|CALCOPIRITA", "Cobre", "metalicos"),
    (r"MANGANES", "Manganês", "metalicos"),
    (r"ALUMINIO|BAUXITA", "Alumínio", "metalicos"),
    (r"NIQUEL|GARNIERITA", "Níquel", "metalicos"),
    (r"ESTANHO|CASSITERITA", "Estanho", "metalicos"),
    (r"ZINCO", "Zinco", "metalicos"),
    (r"CHUMBO|GALENA", "Chumbo", "metalicos"),
    (r"PRATA", "Prata", "metalicos"),
    (r"PLATINA|PALADIO", "Platina", "metalicos"),
    (r"CROMO|CROMITA", "Cromo", "metalicos"),
    (r"BERILIO|BERILO$", "Berílio", "metalicos"),
    (r"FOSFATO|APATITA|FOSFORITA", "Fosfato", "agro"),
    (r"POTASSIO|SILVINITA|CARNALITA|POTASSIO", "Potássio", "agro"),
    (r"REMINERALIZADOR|PO DE ROCHA", "Remineralizadores", "agro"),
    (r"CALCARIO|DOLOMITO|CALCITA|CONCHA", "Calcário", "agro"),
    (r"DIAMANTE", "Diamante", "gemas"),
    (r"ESMERALDA", "Esmeralda", "gemas"),
    (r"AGUA MARINHA|AGUA-MARINHA", "Água-marinha", "gemas"),
    (r"AMETISTA|CITRINO|AGATA|CALCEDONIA|JASPE", "Quartzo gema (ametista, ágata…)", "gemas"),
    (r"TURMALINA", "Turmalina", "gemas"),
    (r"TOPAZIO", "Topázio", "gemas"),
    (r"OPALA", "Opala", "gemas"),
    (r"ALEXANDRITA|CRISOBERILO|GRANADA|GEMA|CRISTAL DE ROCHA", "Outras gemas", "gemas"),
    (r"CARVAO|LINHITO", "Carvão", "energeticos"),
    (r"TURFA", "Turfa", "energeticos"),
    (r"FOLHELHO|XISTO BETUMINOSO|BETUME", "Folhelho", "energeticos"),
    (r"AREIA", "Areia", "construcao"),
    (r"CASCALHO", "Cascalho", "construcao"),
    (r"SAIBRO", "Saibro", "construcao"),
    (r"ARGILA REFRATARIA|CAULIM|BENTONITA|ATAPULGITA", "Caulim e argilas especiais", "industriais"),
    (r"ARGILA|FOLHELHO ARGILOSO|TABATINGA", "Argila", "construcao"),
    (r"GNAISSE|BASALTO|DIABASIO|BRITA|ANDESITO|RIOLITO|MIGMATITO|ANFIBOLITO|GABRO", "Rochas para brita", "construcao"),
    (r"GRANITO|SIENITO|CHARNOQUITO|GRANODIORITO", "Granito", "ornamentais"),
    (r"MARMORE", "Mármore", "ornamentais"),
    (r"QUARTZITO", "Quartzito", "ornamentais"),
    (r"ARDOSIA|FILITO|XISTO|ARENITO|PEDRA SABAO|ESTEATITO|SERPENTINITO", "Outras rochas de revestimento", "ornamentais"),
    (r"FELDSPATO|PEGMATITO", "Feldspato", "industriais"),
    (r"GIPSITA|GIPSO|ANIDRITA", "Gipsita", "industriais"),
    (r"TALCO", "Talco", "industriais"),
    (r"QUARTZO", "Quartzo", "industriais"),
    (r"MICA|MUSCOVITA|VERMICULITA", "Mica e vermiculita", "industriais"),
    (r"MAGNESITA|BARITA|FLUORITA|DIATOMITA|ZIRCONIO|ZIRCAO|ENXOFRE|CIANITA|SILLIMANITA|ANDALUZITA|WOLLASTONITA|AMIANTO|CROMITITO", "Outros minerais industriais", "industriais"),
]
REGRAS = [(re.compile(p), n, c) for p, n, c in REGRAS]

def commodity(sub):
    s = sem_acento(str(sub or "")).strip()
    if not s or "NAO CADASTRADO" in s:
        return None, None
    for rx, nome, classe in REGRAS:
        if rx.search(s):
            return nome, classe
    return "Outras substâncias", "industriais"

TITULO = re.compile(r"^(CONCESSÃO DE LAVRA|LAVRA GARIMPEIRA|LICENCIAMENTO|REGISTRO DE EXTRAÇÃO|MANIFESTO DE MINA)$")

def ler(path):
    return json.loads(gzip.decompress(path.read_bytes()))

def main():
    man = json.loads((DADOS / "manifest.json").read_text())
    vistos = {}
    for uf in man["ufs"]:
        for f in ler(DADOS / man["ufs"][uf]["arquivo"])["features"]:
            p = f["properties"]
            if p["p"] not in vistos:
                vistos[p["p"]] = p
    C = {}
    titulares_geral = collections.Counter()
    tit_comm = collections.defaultdict(collections.Counter)
    for p in vistos.values():
        nome, classe = commodity(p.get("subs"))
        if not nome:
            continue
        c = C.setdefault(nome, {"classe": classe, "critico": nome in CRITICOS, "subs": collections.Counter(), "total": 0, "titulos": 0,
                                "area": 0.0, "fases": collections.Counter(), "ufs": collections.Counter(), "uf_titulos": collections.Counter(),
                                "titulares": collections.Counter(), "anos": collections.Counter(), "usos": collections.Counter(), "mun": collections.Counter()})
        c["subs"][p.get("subs")] += 1
        c["total"] += 1
        if TITULO.match(p.get("fase") or ""):
            c["titulos"] += 1
            for u in p.get("uf") or []:
                c["uf_titulos"][u] += 1
        if isinstance(p.get("area"), (int, float)):
            c["area"] += p["area"]
        c["fases"][p.get("fase")] += 1
        for u in p.get("uf") or []:
            c["ufs"][u] += 1
        for m in (p.get("mun") or [])[:1]:
            c["mun"][m] += 1
        if p.get("tit"):
            c["titulares"][p["tit"]] += 1
            titulares_geral[p["tit"]] += 1
            tit_comm[p["tit"]][nome] += 1
        if p.get("ano"):
            c["anos"][str(p["ano"])] += 1
        if p.get("uso"):
            c["usos"][p["uso"]] += 1
    # CFEM por commodity (soma dos estados)
    cfem = collections.defaultdict(collections.Counter)
    cfem_uf = collections.defaultdict(lambda: collections.defaultdict(collections.Counter))
    for f in sorted(IND.glob("cfem-[A-Z][A-Z].json.gz")):
        uf = f.name[5:7]
        try:
            d = ler(f)
        except Exception:
            continue
        for ano, sub, valor in d.get("sub", []):
            nome, _ = commodity(sub)
            if nome and nome in C:
                cfem[nome][ano] += valor
                cfem_uf[nome][ano][uf] += valor
    out = {"schema": 1, "gerado": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "base_anm": man["base_anm"],
           "classes": [{"id": i, "nome": n, "desc": d} for i, n, d in CLASSES], "commodities": {},
           "titulares": [[t, n, [k for k, _ in tit_comm[t].most_common(3)]] for t, n in titulares_geral.most_common(60)]}
    for nome, c in sorted(C.items(), key=lambda x: -x[1]["total"]):
        anos_cfem = sorted(cfem[nome])
        ult = anos_cfem[-1] if anos_cfem else None
        out["commodities"][nome] = {
            "classe": c["classe"], "critico": c["critico"], "total": c["total"], "titulos": c["titulos"], "area": round(c["area"], 1),
            "subs": c["subs"].most_common(), "fases": dict(c["fases"]), "ufs": dict(c["ufs"]), "uf_titulos": dict(c["uf_titulos"]),
            "titulares": c["titulares"].most_common(15), "anos": dict(sorted((a, n) for a, n in c["anos"].items() if a >= "1960")),
            "usos": c["usos"].most_common(6), "municipios": c["mun"].most_common(10),
            "cfem": [[a, cfem[nome][a]] for a in anos_cfem],
            "cfem_uf": {a: dict(cfem_uf[nome][a]) for a in anos_cfem[-2:]} if ult else {},
        }
    (DADOS / "commodities.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print("Commodities:", len(out["commodities"]), "·", sum(c["total"] for c in out["commodities"].values()), "processos classificados")

if __name__ == "__main__":
    main()
