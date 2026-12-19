#!/usr/bin/env python3
"""
IntegraGeo Brasil - dados da Receita Federal (CNPJ) dos titulares de processos minerários.

Liga o nome do titular na ANM à razão social da base aberta de CNPJ (dados mensais da Receita).
Publica, só para empresas (nunca para pessoa física, MEI ou empresário individual):
porte, capital social, natureza jurídica, data de abertura, situação cadastral, município/UF da matriz,
CNAE principal e o número de sócios. Dos sócios, só os nomes de sócios que são empresas.
Nenhum CPF, endereço de pessoa ou nome de sócio pessoa física é gravado.

Grava brasil/empresas/cnpj-NN.json.gz (32 fatias pelo hash do nome do titular) e
brasil/empresas/cnpj-indice.json.gz (CNPJ -> nome do titular), mais um manifesto.
"""
import csv, datetime as dt, gzip, io, json, re, sys, time, unicodedata, zipfile
from collections import defaultdict
from pathlib import Path
from xml.etree import ElementTree as ET

import requests

RAIZ = Path(__file__).resolve().parent.parent
DADOS = RAIZ / "brasil" / "dados"
OUT = RAIZ / "brasil" / "empresas"
TMP = Path("/tmp/cnpj")
TOKEN = "gn672Ad4CF8N6TK"
DAV = "https://arquivos.receitafederal.gov.br/public.php/webdav/Dados/Cadastros/CNPJ"
FILES = "https://arquivos.receitafederal.gov.br/public.php/dav/files/" + TOKEN + "/Dados/Cadastros/CNPJ/"
PF_NATUREZA = {"2135", "4014", "4081", "4090", "4120", "4995", "4146"}  # empresário individual, contribuinte individual etc.
PORTE = {"00": "Não informado", "01": "Microempresa", "03": "Empresa de pequeno porte", "05": "Demais"}
SITUACAO = {"01": "Nula", "02": "Ativa", "03": "Suspensa", "04": "Inapta", "08": "Baixada"}
csv.field_size_limit(10_000_000)


def norm(s):
    s = unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().upper()
    s = re.sub(r"[^A-Z0-9 ]+", " ", s)
    s = re.sub(r"\b(S A|S/A|SA)\b", "SA", s)
    return re.sub(r"\s+", " ", s).strip()


def h32(nome, n=32):
    h = 0
    for c in nome:
        h = (h * 31 + ord(c)) & 0xFFFFFFFF
    return h % n


def propfind(url):
    r = requests.request("PROPFIND", url, auth=(TOKEN, ""), headers={"Depth": "1"}, timeout=120)
    r.raise_for_status()
    root = ET.fromstring(r.content)
    return [e.text for e in root.iter("{DAV:}href")]


def baixar(nome, mes):
    TMP.mkdir(parents=True, exist_ok=True)
    dest = TMP / nome
    if dest.exists():
        return dest
    for t in range(5):
        try:
            with requests.get(FILES + mes + "/" + nome, auth=(TOKEN, ""), stream=True, timeout=600) as r:
                r.raise_for_status()
                with open(dest, "wb") as f:
                    for ch in r.iter_content(1 << 20):
                        f.write(ch)
            print("  baixado", nome, round(dest.stat().st_size / 1e6), "MB", flush=True)
            return dest
        except Exception as e:
            print("  falha ao baixar", nome, e, flush=True)
            dest.unlink(missing_ok=True)
            time.sleep(30 * (t + 1))
    raise RuntimeError("não baixou " + nome)


def linhas(arq):
    with zipfile.ZipFile(arq) as z:
        for info in z.infolist():
            with z.open(info) as f:
                yield from csv.reader(io.TextIOWrapper(f, encoding="latin-1", newline=""), delimiter=";", quotechar='"')


def tabela(nome, mes):
    arq = baixar(nome, mes)
    d = {r[0]: r[1] for r in linhas(arq) if len(r) >= 2}
    arq.unlink(missing_ok=True)
    return d


def main():
    hrefs = propfind(DAV)
    meses = sorted({m.group(1) for h in hrefs if (m := re.search(r"/(\d{4}-\d{2})/?$", h or ""))})
    if not meses:
        sys.exit("nenhum mês encontrado na Receita")
    mes = meses[-1]
    arquivos = sorted({h.rstrip("/").split("/")[-1] for h in propfind(DAV + "/" + mes) if h and h.lower().endswith(".zip")})
    print("Mês da base CNPJ:", mes, "·", len(arquivos), "arquivos", flush=True)
    man = json.loads((DADOS / "manifest.json").read_text())
    # titulares da ANM (só nomes que parecem empresa)
    tit_uf = defaultdict(set)
    for uf in man["ufs"]:
        for f in json.loads(gzip.decompress((DADOS / f"{uf}.json.gz").read_bytes()))["features"]:
            t = f["properties"].get("tit")
            if t:
                tit_uf[t].add(uf)
    alvo = defaultdict(list)
    for t in tit_uf:
        n = norm(t)
        if len(n) >= 4 and not re.search(r"\d{11}$", n):
            alvo[n].append(t)
    print(len(tit_uf), "titulares;", len(alvo), "nomes normalizados", flush=True)
    # 1) Empresas: razão social -> cnpj_basico
    emp = {}
    for nome in [a for a in arquivos if a.lower().startswith("empresas")]:
        arq = baixar(nome, mes)
        for r in linhas(arq):
            if len(r) < 6:
                continue
            n = norm(r[1])
            if n in alvo:
                emp.setdefault(n, []).append({"b": r[0], "razao": r[1], "nat": r[2], "cap": r[4], "porte": r[5]})
        arq.unlink(missing_ok=True)
        print(" ", nome, "→", len(emp), "nomes ligados até aqui", flush=True)
    basicos = {e["b"]: n for n, l in emp.items() for e in l}
    # 2) Estabelecimentos: só matrizes das empresas ligadas
    est = {}
    for nome in [a for a in arquivos if a.lower().startswith("estabelecimentos")]:
        arq = baixar(nome, mes)
        for r in linhas(arq):
            if len(r) > 20 and r[0] in basicos and r[3] == "1":
                est[r[0]] = {"cnpj": r[0] + r[1] + r[2], "sit": r[5], "abertura": r[10], "cnae": r[11], "uf": r[19], "mun": r[20]}
        arq.unlink(missing_ok=True)
        print(" ", nome, "→", len(est), "matrizes", flush=True)
    # 3) Sócios: conta todos; guarda nomes só de sócios pessoa jurídica
    soc = defaultdict(lambda: {"n": 0, "pj": []})
    for nome in [a for a in arquivos if a.lower().startswith("socios")]:
        arq = baixar(nome, mes)
        for r in linhas(arq):
            if len(r) > 3 and r[0] in basicos:
                s = soc[r[0]]
                s["n"] += 1
                if r[1] == "1" and len(s["pj"]) < 15:
                    s["pj"].append(r[2])
        arq.unlink(missing_ok=True)
        print(" ", nome, "ok", flush=True)
    muns = tabela(next(a for a in arquivos if a.lower().startswith("municipios")), mes)
    cnaes = tabela(next(a for a in arquivos if a.lower().startswith("cnaes")), mes)
    nats = tabela(next(a for a in arquivos if a.lower().startswith("naturezas")), mes)
    # 4) escolha: se houver mais de um CNPJ com a mesma razão social, prefere matriz ativa na UF dos processos
    fatias, indice, ligados, ambiguos = defaultdict(dict), {}, 0, 0
    for n, lista in emp.items():
        for t in alvo[n]:
            cands = [(e, est.get(e["b"])) for e in lista if e["nat"] not in PF_NATUREZA]
            if not cands:
                continue
            def peso(c):
                e, s = c
                return ((s or {}).get("uf") in tit_uf[t]) * 2 + ((s or {}).get("sit") == "02")
            cands.sort(key=peso, reverse=True)
            if len(cands) > 1 and peso(cands[0]) == peso(cands[1]):
                ambiguos += 1
                continue
            e, s = cands[0]
            s = s or {}
            reg = {"cnpj": s.get("cnpj") or e["b"], "razao": e["razao"], "natureza": nats.get(e["nat"], e["nat"]),
                   "porte": PORTE.get(e["porte"], e["porte"]), "capital": float((e["cap"] or "0").replace(",", ".") or 0),
                   "abertura": (s.get("abertura") or "")[:4] + "-" + (s.get("abertura") or "")[4:6] + "-" + (s.get("abertura") or "")[6:8] if s.get("abertura") else None,
                   "situacao": SITUACAO.get(s.get("sit"), s.get("sit")), "uf": s.get("uf"), "municipio": muns.get(s.get("mun"), s.get("mun")),
                   "cnae": (s.get("cnae") or "") + (" · " + cnaes[s["cnae"]] if s.get("cnae") in cnaes else ""),
                   "socios": soc[e["b"]]["n"], "socios_pj": soc[e["b"]]["pj"]}
            fatias[h32(t)][t] = reg
            indice[reg["cnpj"]] = t
            ligados += 1
    OUT.mkdir(parents=True, exist_ok=True)
    for k in range(32):
        (OUT / f"cnpj-{k:02d}.json.gz").write_bytes(gzip.compress(json.dumps(dict(sorted(fatias.get(k, {}).items())), ensure_ascii=False, separators=(",", ":")).encode(), 6, mtime=0))
    (OUT / "cnpj-indice.json.gz").write_bytes(gzip.compress(json.dumps(indice, ensure_ascii=False, separators=(",", ":")).encode(), 6, mtime=0))
    (OUT / "cnpj-manifest.json").write_text(json.dumps({"mes_receita": mes, "gerado": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
                                                         "titulares_ligados": ligados, "ambiguos_descartados": ambiguos,
                                                         "fonte": "Receita Federal · Dados abertos do CNPJ",
                                                         "regra": "só empresas; nada de CPF, endereço de pessoa ou nome de sócio pessoa física"}, ensure_ascii=False, indent=1))
    print("CNPJ:", ligados, "titulares ligados;", ambiguos, "nomes ambíguos descartados", flush=True)
    if not ligados:
        sys.exit(1)


if __name__ == "__main__":
    main()
