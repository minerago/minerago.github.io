#!/usr/bin/env python3
"""
Minera GO - atualizador da base de processos minerarios de Goias.

Baixa o shapefile oficial do SIGMINE (ANM) para GO, converte em JSON leve
para o site, descobre o(s) municipio(s) de cada processo e registra o que
mudou desde a ultima atualizacao (processos novos, que sairam, que mudaram
de fase ou tiveram novo evento).

Uso:
    python scripts/atualizar.py                 # baixa da ANM
    python scripts/atualizar.py --zip GO.zip    # usa um zip ja baixado

Dependencias: pip install shapely pyshp requests
"""
import argparse, io, json, os, sys, time, zipfile, datetime as dt
from collections import defaultdict

import requests
import shapefile
from shapely.geometry import shape, mapping
from shapely.strtree import STRtree
from processos import consolidar, mudanca_metodologica, METODOLOGIA

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "data")

# Endereco novo dos dados abertos da ANM, com o antigo como reserva.
URLS = [
    os.environ.get("SIGMINE_URL", ""),
    "https://dadosabertos.anm.gov.br/SIGMINE/PROCESSOS_MINERARIOS/GO.zip",
    "https://app.anm.gov.br/dadosabertos/SIGMINE/PROCESSOS_MINERARIOS/GO.zip",
]
TOLERANCIA = 0.0003   # simplificacao em graus (~30 m), so para o mapa
DIAS_HISTORICO = 90   # quanto tempo guardar no feed de novidades


def baixar():
    urls = [u for u in URLS if u]
    # A ANM pode responder com 504/503 ou interromper a conexão temporariamente.
    # Tenta os dois endereços novamente sem alterar a base caso ambos falhem.
    for rodada in range(2):
        if rodada:
            print("Nova tentativa em 15 segundos...", flush=True)
            time.sleep(15)
        for url in urls:
            try:
                print(f"Baixando (rodada {rodada + 1})", url, flush=True)
                r = requests.get(url, timeout=300, headers={"User-Agent": "MineraGO/1.0"})
                r.raise_for_status()
                # Não tratar uma resposta HTML de erro como shapefile válido.
                if not zipfile.is_zipfile(io.BytesIO(r.content)):
                    raise ValueError("Resposta da ANM não é um arquivo ZIP válido.")
                return r.content
            except (requests.RequestException, ValueError) as e:
                print("  falhou:", e, flush=True)
    sys.exit("Nao consegui baixar o SIGMINE de nenhum endereco.")


DATA_ARQUIVO = None


def ler_shapefile(zbytes):
    global DATA_ARQUIVO
    z = zipfile.ZipFile(io.BytesIO(zbytes))
    y, m, d = max(i.date_time for i in z.infolist())[:3]
    DATA_ARQUIVO = f"{y:04d}-{m:02d}-{d:02d}"
    nomes = {os.path.splitext(n)[1].lower(): n for n in z.namelist()}
    shp, dbf = io.BytesIO(z.read(nomes[".shp"])), io.BytesIO(z.read(nomes[".dbf"]))
    shx = io.BytesIO(z.read(nomes[".shx"])) if ".shx" in nomes else None
    cpg = z.read(nomes[".cpg"]).decode().strip() if ".cpg" in nomes else "latin1"
    for enc in (cpg, "utf-8", "latin1"):
        try:
            sf = shapefile.Reader(shp=shp, dbf=dbf, shx=shx, encoding=enc)
            campos = [f[0].upper() for f in sf.fields[1:]]
            linhas = [(dict(zip(campos, rec.record)), rec.shape.__geo_interface__)
                      for rec in sf.iterShapeRecords()]
            return linhas
        except UnicodeDecodeError:
            shp.seek(0); dbf.seek(0)
            if shx: shx.seek(0)
    sys.exit("Nao consegui ler o shapefile.")


def txt(v):
    return ("" if v is None else str(v)).strip()


def arred(c):
    if isinstance(c[0], (int, float)):
        return [round(c[0], 4), round(c[1], 4)]
    return [arred(x) for x in c]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", help="caminho de um GO.zip ja baixado")
    ap.add_argument("--somente-processos", action="store_true",
                    help="gera processos e auditoria, sem executar etapas complementares")
    a = ap.parse_args()
    zbytes = open(a.zip, "rb").read() if a.zip else baixar()
    linhas = ler_shapefile(zbytes)
    print(len(linhas), "poligonos lidos")

    mun = json.load(open(os.path.join(DADOS, "municipios.json"), encoding="utf-8"))
    from shapely.validation import make_valid
    mgeo = [make_valid(shape(f["geometry"])) for f in mun["features"]]
    mnome = [f["properties"]["nome"] for f in mun["features"]]
    arvore = STRtree(mgeo)

    grupos = defaultdict(list)
    for props, geo in linhas:
        if not geo or not geo.get("coordinates"):
            continue
        p = txt(props.get("DSPROCESSO")) or txt(props.get("PROCESSO")) or f'{txt(props.get("NUMERO"))}/{txt(props.get("ANO"))}'
        grupos[p].append((props, shape(geo)))

    itens, auditoria = [], {}
    for p, partes in grupos.items():
        props = partes[0][0]
        cns = consolidar(partes)
        geom = cns["geometry"]
        if geom.is_empty:
            raise ValueError(f"Processo {p} sem geometria válida: mantenha a base anterior")
        if cns["auditoria"] is not None:
            auditoria[p] = cns["auditoria"]
        # municipios em ordem de maior area dentro do processo
        idx = arvore.query(geom)
        muns = sorted(
            ((mgeo[i].intersection(geom).area, mnome[i]) for i in idx if mgeo[i].intersects(geom)),
            reverse=True)
        muns = [n for ar, n in muns if ar > 0] or [n for _, n in muns]
        if not muns:  # na divisa do estado: usa o municipio mais proximo
            muns = [mnome[arvore.nearest(geom)]]
        simp = geom.simplify(TOLERANCIA, preserve_topology=True)
        c = geom.representative_point()
        itens.append({
            "type": "Feature",
            "properties": {
                "p": p,
                "ano": int(float(props.get("ANO") or 0)) or None,
                "fase": cns["fase"],
                **cns["campos"],
                "area": cns["area"],
                "mun": muns,
                "c": [round(c.x, 5), round(c.y, 5)],
                "n": cns["n"],
                **({"fases_sigmine": cns["fases"]} if len(cns["fases"]) > 1 else {}),
                **({"alertas_dados": cns["alertas"]} if cns["alertas"] else {}),
            },
            "geometry": {"type": mapping(simp)["type"], "coordinates": arred(mapping(simp)["coordinates"])},
        })
        disp = cns["disponibilidade"]
        if disp is not None:
            gdisp = disp["geometry"].simplify(TOLERANCIA, preserve_topology=True)
            itens[-1]["properties"]["disponibilidade"] = {
                **{k: v for k, v in disp.items() if k != "geometry"},
                "geometry": None if gdisp.is_empty else {
                    "type": mapping(gdisp)["type"],
                    "coordinates": arred(mapping(gdisp)["coordinates"])},
            }
    itens.sort(key=lambda f: f["properties"]["p"])

    # ---- compara com a versao anterior ----
    hoje = dt.date.today().isoformat()
    caminho = os.path.join(DADOS, "processos.json")
    antes, metodologia_anterior = {}, None
    if os.path.exists(caminho):
        try:
            velho = json.load(open(caminho, encoding="utf-8"))
            metodologia_anterior = velho.get("meta", {}).get("metodologia")
            if not velho.get("meta", {}).get("exemplo"):   # base de exemplo nao conta
                for f in velho["features"]:
                    antes[f["properties"]["p"]] = f["properties"]
        except Exception:
            pass
    eventos = []
    if antes:
        agora = {f["properties"]["p"]: f["properties"] for f in itens}
        for p, pr in agora.items():
            v = antes.get(p)
            if v is None:
                eventos.append({"d": hoje, "t": "novo", "p": p, "fase": pr["fase"], "tit": pr["tit"], "mun": pr["mun"][:1], "sub": pr["subs"]})
            elif mudanca_metodologica(v, pr, metodologia_anterior):
                # O rótulo antigo unia fases: não foi um ato novo da ANM.
                continue
            elif v.get("fase") != pr["fase"]:
                eventos.append({"d": hoje, "t": "fase", "p": p, "de": v.get("fase"), "fase": pr["fase"], "tit": pr["tit"], "mun": pr["mun"][:1], "sub": pr["subs"]})
            elif v.get("ev") != pr["ev"]:
                eventos.append({"d": hoje, "t": "evento", "p": p, "ev": pr["ev"], "fase": pr["fase"], "tit": pr["tit"], "mun": pr["mun"][:1], "sub": pr["subs"]})
        for p, v in antes.items():
            if p not in agora:
                eventos.append({"d": hoje, "t": "saiu", "p": p, "fase": v.get("fase"), "tit": v.get("tit"), "mun": (v.get("mun") or [])[:1], "sub": v.get("subs")})

    hpath = os.path.join(DADOS, "mudancas.json")
    hist = json.load(open(hpath, encoding="utf-8")) if (os.path.exists(hpath) and antes) else []
    limite = (dt.date.today() - dt.timedelta(days=DIAS_HISTORICO)).isoformat()
    # Uma nova execução no mesmo dia não apaga eventos reais de execuções anteriores.
    hist = [e for e in hist if e["d"] >= limite]
    vistos = {json.dumps(e, sort_keys=True, ensure_ascii=False) for e in hist}
    for evento in eventos:
        chave = json.dumps(evento, sort_keys=True, ensure_ascii=False)
        if chave not in vistos:
            hist.append(evento)
            vistos.add(chave)
    mudancas_hoje = sum(e["d"] == hoje for e in hist)
    json.dump(hist, open(hpath, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

    meta = {"atualizado": DATA_ARQUIVO or hoje, "processado": hoje, "total": len(itens), "poligonos": len(linhas),
            "mudancas_hoje": mudancas_hoje, "fonte": "ANM - SIGMINE (dados abertos)",
            "metodologia": METODOLOGIA}
    resumo_auditoria = {
        "base": meta["atualizado"], "metodologia": METODOLOGIA,
        "total_processos": len(itens), "processos_com_multiplos_registros_ou_alertas": len(auditoria),
        "fases_mistas": sum(len(a["fases"]) > 1 for a in auditoria.values()),
        "disponibilidade_associada": sum("disponibilidade_associada" in a["alertas"] for a in auditoria.values()),
        "areas_indeterminadas": sum(f["properties"]["area"] is None for f in itens),
        "processos": dict(sorted(auditoria.items())),
    }
    json.dump(resumo_auditoria, open(os.path.join(DADOS, "auditoria_processos.json"), "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))
    print("Auditoria:", resumo_auditoria["fases_mistas"], "fases mistas;",
          resumo_auditoria["disponibilidade_associada"], "disponibilidades separadas;",
          resumo_auditoria["areas_indeterminadas"], "áreas indeterminadas")
    json.dump({"type": "FeatureCollection", "meta": meta, "features": itens},
              open(caminho, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"OK: {len(itens)} processos, {mudancas_hoje} mudancas hoje")

    if a.somente_processos:
        return

    # etapas extras: cada uma pode falhar sem impedir a atualização dos processos,
    # mas a falha fica registrada em data/status.json para o aviso do robô (scripts/alerta.py)
    etapas = {"processos": "ok"}
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    for nome, modulo, descricao in (
        ("restricoes", "restricoes", "cruzamento com as camadas de restrição (UCs, terras indígenas, bloqueios...)"),
        ("feeds", "resumos", "feeds de novidades (RSS) e histórico diário"),
        ("cfem", "cfem", "arrecadação de CFEM em Goiás (ANM, dados abertos)"),
        ("licencas", "licencas", "licenças ambientais da mineração (SEMAD, dados abertos)"),
        ("sgb", "sgb", "barragens, grupamentos, ocorrências e distritos auríferos (SGB/P3M)"),
    ):
        try:
            __import__(modulo).gerar()
            etapas[nome] = "ok"
        except Exception as erro:
            print(f"Aviso: {descricao} não atualizado:", erro)
            etapas[nome] = f"erro: {type(erro).__name__}: {erro}"[:400]
    status = {"execucao": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
              "base_anm": meta["atualizado"], "total": len(itens), "etapas": etapas}
    json.dump(status, open(os.path.join(DADOS, "status.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

if __name__ == "__main__":
    main()
