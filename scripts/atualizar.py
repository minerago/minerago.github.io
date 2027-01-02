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
import argparse, hashlib, io, json, os, sys, time, zipfile, datetime as dt
from pathlib import Path

import requests
import shapefile
from shapely.geometry import shape, mapping
from shapely.strtree import STRtree
from geometria import serializar
from processos import consolidar, mudanca_metodologica, METODOLOGIA
from seguranca import BaseInsegura, ler_anterior, agrupar_validado, validar_consolidada, salvar_jsons, proteger_etapa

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


def baixar(antigo):
    urls = [u for u in URLS if u]
    # A ANM pode responder com 504/503 ou interromper a conexão temporariamente.
    # Tenta os dois endereços novamente sem alterar a base caso ambos falhem.
    falhas = []
    for rodada, espera in enumerate((0, 30, 120)):
        if rodada:
            print(f"Nova tentativa em {espera} segundos...", flush=True)
            time.sleep(espera)
        for url in urls:
            try:
                print(f"Baixando (rodada {rodada + 1})", url, flush=True)
                r = requests.get(url, timeout=(35, 300), headers={"User-Agent": "MineraGO/1.0"})
                r.raise_for_status()
                return validar_arquivo(r.content, antigo)
            except Exception as e:
                # O próximo endereço também é testado se o download abrir,
                # mas contiver uma base incompleta ou anterior à publicada.
                motivo = f"{type(e).__name__}: {e}"
                falhas.append(motivo)
                print("  rejeitado:", motivo, flush=True)
    raise BaseInsegura("Nenhum endereço forneceu base válida. " + " | ".join(falhas[-2:]))


DATA_ARQUIVO = None


def ler_shapefile(zbytes):
    global DATA_ARQUIVO
    DATA_ARQUIVO = None
    if len(zbytes) > 256 * 1024**2:
        raise BaseInsegura("ZIP muito maior que o esperado para Goiás.")
    if not zipfile.is_zipfile(io.BytesIO(zbytes)):
        raise BaseInsegura("Resposta não é um ZIP válido.")
    with zipfile.ZipFile(io.BytesIO(zbytes)) as z:
        if sum(i.file_size for i in z.infolist()) > 512 * 1024**2:
            raise BaseInsegura("Conteúdo descompactado excede o limite de segurança.")
        nomes = {}
        for info in z.infolist():
            ext = os.path.splitext(info.filename)[1].lower()
            if ext in (".shp", ".shx", ".dbf", ".cpg"):
                if ext in nomes:
                    raise BaseInsegura(f"ZIP contém mais de um arquivo {ext}.")
                nomes[ext] = info
        if not {".shp", ".shx", ".dbf"} <= nomes.keys():
            raise BaseInsegura("ZIP incompleto: requer SHP, SHX e DBF.")
        if len({os.path.splitext(nomes[e].filename)[0].lower() for e in (".shp", ".shx", ".dbf")}) != 1:
            raise BaseInsegura("SHP, SHX e DBF não pertencem ao mesmo conjunto.")
        if z.testzip() is not None:
            raise BaseInsegura("ZIP com arquivo corrompido (CRC).")
        data = max(nomes[e].date_time for e in (".shp", ".dbf"))[:3]
        shp, dbf, shx = (io.BytesIO(z.read(nomes[e])) for e in (".shp", ".dbf", ".shx"))
        cpg = z.read(nomes[".cpg"]).decode("utf-8-sig").strip() if ".cpg" in nomes else "latin1"
    for enc in dict.fromkeys((cpg, "utf-8", "latin1")):
        try:
            sf = shapefile.Reader(shp=shp, dbf=dbf, shx=shx, encoding=enc)
            campos = [f[0].upper() for f in sf.fields[1:]]
            obrigatorios = {"ANO", "FASE", "AREA_HA", "NOME", "SUBS", "USO", "ULT_EVENTO"}
            if not obrigatorios <= set(campos) or not {"PROCESSO", "DSPROCESSO", "NUMERO"}.intersection(campos):
                raise BaseInsegura("Campos essenciais do SIGMINE ausentes: " + ", ".join(sorted(obrigatorios-set(campos))))
            if sf.shapeType not in (5, 15, 25):
                raise BaseInsegura("Shapefile não contém polígonos.")
            if not sf.numRecords or sf.numShapes != sf.numRecords:
                raise BaseInsegura(f"Quantidade SHX/DBF inconsistente: {sf.numShapes} / {sf.numRecords}.")
            linhas = [(dict(zip(campos, rec.record)), rec.shape.__geo_interface__)
                      for rec in sf.iterShapeRecords()]
            if len(linhas) != sf.numRecords:
                raise BaseInsegura(f"Leitura incompleta: {len(linhas)} de {sf.numRecords} registros.")
            DATA_ARQUIVO = dt.date(*data).isoformat()
            return linhas
        except (UnicodeDecodeError, LookupError):
            shp.seek(0); dbf.seek(0); shx.seek(0)
    raise BaseInsegura("Não foi possível decodificar o shapefile.")


def validar_arquivo(zbytes, antigo):
    linhas = ler_shapefile(zbytes)
    return linhas, agrupar_validado(linhas, DATA_ARQUIVO, antigo)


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
    antigo = ler_anterior(DADOS)
    linhas, grupos = validar_arquivo(Path(a.zip).read_bytes(), antigo) if a.zip else baixar(antigo)
    print(len(linhas), "poligonos lidos")

    mun = json.loads(Path(DADOS, "municipios.json").read_text(encoding="utf-8"))
    from shapely.validation import make_valid
    mgeo = [make_valid(shape(f["geometry"])) for f in mun["features"]]
    mnome = [f["properties"]["nome"] for f in mun["features"]]
    arvore = STRtree(mgeo)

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
        muns = [n for ar, n in muns if ar > 0]
        municipio_estimado = not muns
        municipio_proximo = mnome[arvore.nearest(geom)] if municipio_estimado else None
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
                **({"municipio_estimado": True, "municipio_proximo": municipio_proximo} if municipio_estimado else {}),
                "c": [round(c.x, 5), round(c.y, 5)],
                "n": cns["n"],
                **({"fases_sigmine": cns["fases"]} if len(cns["fases"]) > 1 else {}),
                **({"alertas_dados": cns["alertas"]} if cns["alertas"] else {}),
            },
            "geometry": serializar(geom, TOLERANCIA),
        })
        disp = cns["disponibilidade"]
        if disp is not None:
            gdisp = disp["geometry"]
            itens[-1]["properties"]["disponibilidade"] = {
                **{k: v for k, v in disp.items() if k != "geometry"},
                "geometry": None if gdisp.is_empty else serializar(gdisp, TOLERANCIA),
            }
    itens.sort(key=lambda f: f["properties"]["p"])

    # ---- compara com a versao anterior ----
    hoje = dt.date.today().isoformat()
    validar_consolidada(itens, grupos, antigo)
    antes = {f["properties"]["p"]: f["properties"] for f in (antigo or {}).get("features", [])}
    metodologia_anterior = (antigo or {}).get("meta", {}).get("metodologia")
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
    hist = json.loads(Path(hpath).read_text(encoding="utf-8")) if (os.path.exists(hpath) and antes) else []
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

    meta = {"atualizado": DATA_ARQUIVO or hoje, "processado": hoje, "total": len(itens), "poligonos": len(linhas),
            "mudancas_hoje": mudancas_hoje, "fonte": "ANM - SIGMINE (dados abertos)",
            "metodologia": METODOLOGIA,
            "assinatura": hashlib.sha256(json.dumps(itens, ensure_ascii=False, separators=(",", ":"),
                                                   sort_keys=True, allow_nan=False).encode()).hexdigest()}
    resumo_auditoria = {
        "base": meta["atualizado"], "metodologia": METODOLOGIA,
        "total_processos": len(itens), "processos_com_multiplos_registros_ou_alertas": len(auditoria),
        "fases_mistas": sum(len(a["fases"]) > 1 for a in auditoria.values()),
        "disponibilidade_associada": sum("disponibilidade_associada" in a["alertas"] for a in auditoria.values()),
        "areas_indeterminadas": sum(f["properties"]["area"] is None for f in itens),
        "municipios_indeterminados": sum(bool(f["properties"].get("municipio_estimado")) for f in itens),
        "processos": dict(sorted(auditoria.items())),
    }
    print("Auditoria:", resumo_auditoria["fases_mistas"], "fases mistas;",
          resumo_auditoria["disponibilidade_associada"], "disponibilidades separadas;",
          resumo_auditoria["areas_indeterminadas"], "áreas indeterminadas")
    salvar_jsons(DADOS, {"mudancas.json": hist, "auditoria_processos.json": resumo_auditoria,
                         "processos.json": {"type": "FeatureCollection", "meta": meta, "features": itens}})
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
            proteger_etapa(DADOS, nome, __import__(modulo).gerar)
            etapas[nome] = "ok"
        except Exception as erro:
            print(f"Aviso: {descricao} não atualizado:", erro)
            etapas[nome] = f"erro: {type(erro).__name__}: {erro}"[:400]
    status = {"execucao": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
              "base_anm": meta["atualizado"], "total": len(itens), "assinatura": meta["assinatura"], "etapas": etapas}
    salvar_jsons(DADOS, {"status.json": status})

if __name__ == "__main__":
    try:
        main()
    except Exception as erro:
        motivo = f"{type(erro).__name__}: {erro}"[:1000]
        print("ATUALIZAÇÃO NÃO PUBLICADA:", motivo, file=sys.stderr)
        if os.environ.get("RUNNER_TEMP"):
            Path(os.environ["RUNNER_TEMP"], "minerago_erro.txt").write_text(motivo, encoding="utf-8")
        sys.exit(1)

