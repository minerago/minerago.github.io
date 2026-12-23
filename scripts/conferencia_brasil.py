#!/usr/bin/env python3
"""Conferência diária dos números principais do IntegraGeo Brasil.

Compara o que o site mostra com fontes independentes (serviço geográfico da ANM,
totais oficiais publicados da CFEM) e confere se os arquivos do site batem entre si.
Grava brasil/conferencia.json; a página de status mostra o resultado e o robô
vigia_robos.py avisa por e-mail quando algo diverge.
"""
import datetime as dt, gzip, json, sys
from pathlib import Path
import urllib.parse, urllib.request

RAIZ = Path(__file__).resolve().parents[1] / "brasil"
OUT = RAIZ / "conferencia.json"
UA = {"User-Agent": "IntegraGeo-conferencia/1.0 (+https://minerago.github.io/brasil/)"}
UFS = "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split()

# Totais anuais oficiais da CFEM (R$). Atualizar uma vez por ano, quando a ANM divulgar o fechamento.
CFEM_OFICIAL = {
    "2022": (7016978224.58, "ANM · Arrecadação da CFEM por gerências regionais 2022",
             "https://www.gov.br/anm/pt-br/centrais-de-conteudos/mineracao-em-numeros/copy_of_estatisticas/arrecadacao-cfem/arrecadacao-da-cfem-por-gerencias-regionais-2022-ate-janeiro-2022.pdf"),
    "2023": (6.86e9, "IBRAM com dados da ANM · Mineração em números 2023 (valor arredondado)",
             "https://www.ibram.org.br/wp-content/uploads/2024/02/mineracao-em-numero-2023.pdf"),
    "2024": (7.44e9, "ANM, balanço anual divulgado em jan/2026 (valor arredondado)",
             "https://agenciainfra.com/blog/?p=35284"),
    "2025": (7909899304.62, "ANM · Arrecadação da CFEM por gerências regionais 2025",
             "https://www.gov.br/anm/pt-br/centrais-de-conteudos/mineracao-em-numeros/arrecadacao-da-cfem-por-gerencias-regionais-2025-ate-janeiro-2025.pdf"),
}
SIGMINE_ARCGIS = "https://geo.anm.gov.br/arcgis/rest/services/SIGMINE/dados_anm/MapServer/0/query"
RAL_ARCGIS = "https://geo.anm.gov.br/arcgis/rest/services/Producao/Empreendimentos/MapServer/0/query"


def ler(rel):
    p = RAIZ / rel
    if not p.exists():
        return None
    return json.load(gzip.open(p) if p.suffix == ".gz" else open(p, encoding="utf-8"))


def arcgis(url, **params):
    params.setdefault("f", "json")
    req = urllib.request.Request(url + "?" + urllib.parse.urlencode(params), headers=UA)
    for tentativa in range(3):
        try:
            j = json.load(urllib.request.urlopen(req, timeout=90))
            if "error" in j:
                msg = j["error"].get("message") or ""
                if "token" in msg.lower():  # serviço fechado ao público: não adianta tentar de novo
                    raise RuntimeError("a ANM fechou este serviço ao público (passou a pedir senha); conferência suspensa até reabrir")
                raise RuntimeError(msg)
            return j
        except Exception as e:
            erro = e
            if "senha" in str(e):
                raise
    raise RuntimeError(f"serviço da ANM não respondeu: {erro}")


def dif_pct(a, b):
    return abs(a - b) / b * 100 if b else (0 if a == b else 100)


checks = []


def conferir(id_, nome, site, oficial, tol_pct, fonte, link=None, obs=None):
    if site is None or oficial is None:
        checks.append({"id": id_, "nome": nome, "situacao": "sem_dado", "site": site, "referencia": oficial,
                       "fonte": fonte, "link": link, "obs": obs or "Um dos lados não estava disponível hoje."})
        return
    d = dif_pct(site, oficial)
    checks.append({"id": id_, "nome": nome, "situacao": "ok" if d <= tol_pct else "divergente", "site": site,
                   "referencia": oficial, "diferenca_pct": round(d, 3), "tolerancia_pct": tol_pct,
                   "fonte": fonte, "link": link, "obs": obs})


def tentar(fn):
    try:
        fn()
    except Exception as e:  # um teste com problema não derruba os outros
        checks.append({"id": fn.__name__, "nome": fn.__doc__ or fn.__name__, "situacao": "sem_dado",
                       "fonte": "", "obs": str(e)[:200]})


man = ler("dados/manifest.json") or {}


def sigmine_arcgis():
    """Polígonos do SIGMINE: site × serviço geográfico da ANM"""
    n = arcgis(SIGMINE_ARCGIS, where="1=1", returnCountOnly="true")["count"]
    conferir("sigmine_poligonos", "Polígonos do SIGMINE: site × serviço geográfico da ANM", man.get("poligonos"), n, 0.5,
             "ANM · SIGMINE/dados_anm (ArcGIS)", "https://geo.anm.gov.br/arcgis/rest/services/SIGMINE/dados_anm/MapServer/0",
             "O serviço da ANM pode estar um dia à frente ou atrás da base em arquivo.")


def indice_total():
    """Processos no índice × total informado"""
    idx = ler(man.get("indice", {}).get("arquivo") and "dados/" + man["indice"]["arquivo"])
    n = len(idx.get("processos", idx) if isinstance(idx, dict) else idx) if idx is not None else None
    conferir("indice_total", "Processos no índice de busca × total do site", n, man.get("total"), 0,
             "Arquivos do site (dados/indice e manifesto)")


def pmtiles():
    """Mapa nacional × base do dia"""
    nac = ler("dados/nacional.json") or {}
    conferir("mapa_nacional", "Processos no mapa nacional × base do dia", nac.get("processos"), man.get("total"), 1.0,
             "Arquivos do site (nacional.json)", obs="O desenho nacional é refeito todo dia, depois da base; diferença pequena é normal.")


def prazos():
    """Processos do Cadastro Mineiro × SIGMINE"""
    p = ler("prazos/manifest.json") or {}
    conferir("prazos_scm", "Processos com prazos (Cadastro Mineiro) × SIGMINE", p.get("processos"), man.get("total"), 2.0,
             "Microdados do Cadastro Mineiro (ANM)", "https://dadosabertos.anm.gov.br/SCM/microdados/",
             "Os dois arquivos da ANM saem em horários diferentes.")


def cfem():
    """CFEM anual × total oficial"""
    m = ler("indicadores/manifest.json") or {}
    resumo = ler("indicadores/" + m["fontes"]["cfem"]["resumo"]["arquivo"]) if isinstance(m.get("fontes", {}).get("cfem", {}).get("resumo"), dict) else ler("indicadores/cfem-resumo.json.gz")
    nac = {a: v / 100 for a, v in (resumo or {}).get("nac", [])}
    for ano, (valor, fonte, link) in CFEM_OFICIAL.items():
        conferir("cfem_" + ano, f"CFEM arrecadada em {ano}: site × total oficial", round(nac.get(ano, 0), 2) or None, valor, 1.0,
                 fonte, link)
    # estados somam o nacional
    est = {}
    for uf, ano, v in (resumo or {}).get("est", []):
        est[ano] = est.get(ano, 0) + v / 100
    for ano in sorted(nac)[-3:-1]:
        conferir("cfem_estados_" + ano, f"CFEM {ano}: soma dos estados × total nacional", round(est.get(ano, 0), 2), round(nac[ano], 2), 0.5,
                 "Arquivos do site (cfem-resumo)", obs="Linhas sem estado na base da ANM ficam fora da soma por estado.")


def cobertura():
    """Geologia e favorabilidade cobrem os 27 estados"""
    g = (ler("geologia/manifest.json") or {}).get("estados", {})
    f = (ler("favorabilidade/manifest.json") or {}).get("ufs", {})
    conferir("geologia_ufs", "Estados com mapa geológico", len([u for u in UFS if u in g]), 27, 0, "Arquivos do site")
    conferir("favorabilidade_ufs", "Estados com favorabilidade", len([u for u in UFS if u in f]), 27, 0, "Arquivos do site")


def ral():
    """Minas declaradas no RAL (referência para o mapa)"""
    br = arcgis(RAL_ARCGIS, where="1=1", returnDistinctValues="true", outFields="Idempreend",
                returnGeometry="false", returnCountOnly="true")["count"]
    por_uf = {}
    for uf in UFS:
        try:
            por_uf[uf] = arcgis(RAL_ARCGIS, where=f"NMUFMina='{uf}'", returnDistinctValues="true", outFields="Idempreend",
                                returnGeometry="false", returnCountOnly="true")["count"]
        except Exception:
            pass
    soma = sum(por_uf.values()) if len(por_uf) == 27 else None
    conferir("ral_minas", "Minas declaradas no RAL: soma dos estados × Brasil (ANM)", soma, br, 2.0,
             "ANM · Producao/Empreendimentos (ArcGIS)", "https://geo.anm.gov.br/arcgis/rest/services/Producao/Empreendimentos/MapServer/0",
             "Mina com área em dois estados conta em cada um.")
    REF["ral_minas_por_uf"] = por_uf
    REF["ral_minas_brasil"] = br


def geometrias():
    """Mapas do site sem pontos fora do Brasil (um vértice errado faz o mapa abrir longe do estado)"""
    def fora(c):
        if c and isinstance(c[0], list):
            return sum(fora(x) for x in c)
        return 0 if (-75 < c[0] < -28 and -35 < c[1] < 6) else 1
    ruins, vistos = [], 0
    for pasta in ("geologia", "dados"):
        for uf in UFS:
            g = ler(f"{pasta}/{uf}.json.gz")
            if not g:
                continue
            vistos += 1
            n = sum(fora(f["geometry"]["coordinates"]) for f in g.get("features", []) if f.get("geometry"))
            if n:
                ruins.append(f"{pasta}/{uf} ({n})")
    conferir("geometrias", "Arquivos de mapa com coordenadas fora do Brasil", len(ruins), 0, 0, "Arquivos do site (geologia e processos por estado)",
             obs=("Com problema: " + ", ".join(ruins)) if ruins else f"{vistos} arquivos conferidos.")


REF = {}
for fn in (sigmine_arcgis, indice_total, pmtiles, prazos, cfem, cobertura, ral, geometrias):
    tentar(fn)

ruins = [c for c in checks if c["situacao"] == "divergente"]
saida = {"gerado": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "base_sigmine": man.get("base_anm"),
         "resumo": {"ok": sum(c["situacao"] == "ok" for c in checks), "divergente": len(ruins),
                    "sem_dado": sum(c["situacao"] == "sem_dado" for c in checks)},
         "checagens": checks, "referencias": REF}
OUT.write_text(json.dumps(saida, ensure_ascii=False, indent=1), encoding="utf-8")
for c in checks:
    print(f"{c['situacao']:10} {c['nome']}: site={c.get('site')} ref={c.get('referencia')} {c.get('diferenca_pct', '')}")
sys.exit(0)
