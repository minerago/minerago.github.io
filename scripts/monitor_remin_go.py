#!/usr/bin/env python3
"""Monitor do recorte agromineral de GO, sobre duas bases SIGMINE já validadas.

SCM é a fonte de confirmação administrativa (inclusive arrendamentos e situação
ativa/inativa). SIGMINE não prova produção, situação no SCM ou registro MAPA.
Não publica CPF/CNPJ nem material da planilha de trabalho.
"""
import argparse
import csv
import datetime as dt
import hashlib
import io
import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data"
SOURCE = "https://dadosabertos.anm.gov.br/SIGMINE/PROCESSOS_MINERARIOS/GO.zip"
SCM = "https://dadosabertos.anm.gov.br/SCM/microdados/microdados-scm.zip"
CATEGORIAS = ("Xisto", "Micaxisto", "Calcário", "Basalto", "Gnaisse", "Sienito",
              "Mármore", "Rocha potássica", "Quartzito", "Diorito", "Cobre")
FASES = {"CONCESSAO DE LAVRA", "LICENCIAMENTO", "LICENCIAMENTO MINERAL",
         "LAVRA GARIMPEIRA", "PERMISSAO DE LAVRA GARIMPEIRA",
         "REGISTRO DE EXTRACAO", "MANIFESTO DE MINA"}
FIELDS = {"titular": "Titular", "municipios": "Municípios", "substancia": "Substância",
          "fase": "Fase de lavra", "situacao_recorte": "Situação no recorte"}
JSON_NAME = "remineralizadores_monitor_go.json"
CSV_ATUAL = "remineralizadores_monitor_go_atual.csv"
CSV_HIST = "remineralizadores_monitor_go_mudancas.csv"


def norm(value):
    return " ".join(unicodedata.normalize("NFKD", str(value or ""))
                    .encode("ascii", "ignore").decode().upper().split())


def categoria(value):
    s = norm(value)
    s = re.sub(r"\s+(?:P/ BRITA|PARA BRITA|INDUSTRIAL)$", "", s)
    if s in {"CALCARIO", "CALCARIO CALCITICO", "CALCARIO DOLOMITICO"}:
        return "Calcário"
    aliases = {"MICA XISTO": "Micaxisto", "MINERIO DE COBRE": "Cobre"}
    return aliases.get(s) or next((x for x in CATEGORIAS if norm(x) == s), None)


def registro(p):
    fase = str(p.get("fase") or "").strip()
    sub = str(p.get("subs") or "").strip()
    cat = categoria(sub)
    titular = str(p.get("tit") or "").strip()
    # Não republicar identificadores pessoais, mesmo se vierem no nome.
    titular = re.sub(r"\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b\d{11}\b", "[omitido]", titular)
    municipios = sorted({str(m).strip() for m in p.get("mun", []) if m}, key=norm)
    alertas = sorted(set(p.get("alertas_dados") or []))
    incerto = ("DIVERGENTE" in norm(fase) or "DIVERGENTE" in norm(sub)
              or "DIVERGENTE" in norm(titular) or any("NAO CADASTRADO" in norm(v) for v in (fase, sub, titular))
              or not fase or not sub or not titular
              or not municipios or bool(p.get("municipio_estimado")))
    elegivel = cat is not None and norm(fase) in FASES
    return {"processo": p["p"], "titular": titular, "municipios": municipios,
            "substancia": sub, "categoria": cat, "fase": fase,
            "situacao_recorte": "Conferir" if incerto else "Em fase de lavra" if elegivel else "Fora do recorte",
            "elegivel": elegivel, "incerto": incerto, "alertas": alertas}


def carregar(path):
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    meta = raw.get("meta", {})
    feats = raw.get("features")
    if (meta.get("exemplo") or meta.get("metodologia") != 2 or
        "SIGMINE" not in str(meta.get("fonte", "")) or not isinstance(feats, list)
        or len(feats) < 1000 or meta.get("total") != len(feats)
        or not re.fullmatch(r"[a-f0-9]{64}", str(meta.get("assinatura", "")))):
        raise ValueError("Base SIGMINE incompleta ou metodologia incompatível")
    signature = hashlib.sha256(json.dumps(feats, ensure_ascii=False, separators=(",", ":"),
                                         sort_keys=True, allow_nan=False).encode()).hexdigest()
    if signature != meta["assinatura"]:
        raise ValueError("Assinatura da base divergente; recusar publicação")
    date = dt.date.fromisoformat(meta["atualizado"])
    if date > dt.date.today():
        raise ValueError("Data da fonte futura")
    out = {}
    for f in feats:
        p = f["properties"]
        pid = p["p"]
        if not re.fullmatch(r"\d{3}\.\d{3}/\d{4}", pid) or pid in out:
            raise ValueError("Número de processo inválido ou duplicado")
        if not isinstance(p.get("mun"), list) or not {"tit", "subs", "fase"} <= set(p):
            raise ValueError("Campos de processo incompletos")
        out[pid] = registro(p)
    return {"data": date.isoformat(), "assinatura": meta["assinatura"], "total_sigmine": len(out)}, out


def chave(value):
    return sorted(norm(x) for x in value) if isinstance(value, list) else norm(value)


def comparar(antes, depois):
    eventos = []
    for pid in sorted(antes.keys() | depois.keys()):
        a, b = antes.get(pid), depois.get(pid)
        ea, eb = bool(a and a["elegivel"]), bool(b and b["elegivel"])
        if not (ea or eb):
            continue
        campos = [label for k, label in FIELDS.items()
                  if chave((a or {}).get(k)) != chave((b or {}).get(k))]
        if not campos and ea == eb:
            continue
        if (a and a["incerto"]) or (b and b["incerto"]):
            tipo = "Conferência necessária"
        elif ea and not b:
            tipo = "Ausente no SIGMINE — conferir SCM"
        elif ea and not eb:
            tipo = "Exclusão do recorte"
        elif eb and not ea:
            tipo = "Inclusão no recorte"
        else:
            tipo = "Alteração cadastral"
        eventos.append({"processo": pid, "tipo": tipo, "campos": campos,
                        "antes": a, "depois": b})
    return eventos


def value(x):
    if isinstance(x, list):
        x = " | ".join(x)
    x = str(x or "")
    return "'" + x if x.startswith(("=", "+", "-", "@", "\t", "\r")) else x


def csv_bytes(headers, rows):
    out = io.StringIO(newline="")
    writer = csv.writer(out, delimiter=";")
    writer.writerow(headers)
    writer.writerows([value(x) for x in row] for row in rows)
    return out.getvalue().encode("utf-8-sig")


def save(old_path, new_path, source_commit, out=OUT):
    if not re.fullmatch(r"[a-f0-9]{40}", source_commit):
        raise ValueError("Commit de origem inválido")
    old_meta, old = carregar(old_path)
    new_meta, new = carregar(new_path)
    if new_meta["data"] < old_meta["data"]:
        raise ValueError("Base mais antiga; publicação recusada")
    old_n = sum(x["elegivel"] for x in old.values())
    current = [r for r in new.values() if r["elegivel"]]
    if old_n < 10 or len(current) < old_n * .75 or len(current) > old_n * 1.35:
        raise ValueError("Variação anormal no recorte; conferir antes de publicar")
    events = comparar(old, new)
    hist_path = out / JSON_NAME
    prior = json.loads(hist_path.read_text(encoding="utf-8")) if hist_path.exists() else {}
    if prior and (prior.get("schema") != 1 or
                  prior["base_atual"]["assinatura"] != old_meta["assinatura"]):
        raise ValueError("Histórico não corresponde à base anterior; não sobrescrever")
    if prior and old_meta["assinatura"] == new_meta["assinatura"] and old_meta["data"] == new_meta["data"]:
        print("Monitor GO: base já publicada, nenhuma mudança.")
        return
    history = prior.get("mudancas", [])
    ids = {e["id"] for e in history}
    for e in events:
        e["base_anterior"] = old_meta["data"]
        e["base_atual"] = new_meta["data"]
        e["id"] = hashlib.sha256(json.dumps([old_meta["assinatura"], new_meta["assinatura"], e["processo"]],
                                             separators=(",", ":")).encode()).hexdigest()[:24]
        if e["id"] not in ids:
            history.append(e)
    doc = {"schema": 1, "fonte": "ANM / SIGMINE - processos minerários de Goiás",
           "download": SOURCE, "confirmacao_scm": SCM,
           "base_anterior": old_meta, "base_atual": new_meta,
           "commit_fonte": source_commit,
           "total": len(current), "processos": current, "mudancas": history,
           "categorias": list(CATEGORIAS),
           "inicio_monitoramento": prior.get("inicio_monitoramento", old_meta["data"])}
    def row(r):
        return [r.get(k) for k in ("titular", "municipios", "substancia", "fase", "situacao_recorte")] if r else [None]*5
    files = {
        JSON_NAME: json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode(),
        CSV_ATUAL: csv_bytes(["Processo", "Titular", "Municípios (interseção)", "Substância SIGMINE",
                              "Fase SIGMINE", "Situação no recorte", "Categoria", "Base ANM", "Fonte"],
                             ([r["processo"], *row(r), r["categoria"], new_meta["data"], SOURCE] for r in current)),
        CSV_HIST: csv_bytes(["Base anterior", "Base atual", "Processo", "Tipo", "Campos alterados",
                             *("Antes: "+x for x in FIELDS.values()), *("Depois: "+x for x in FIELDS.values()), "Fonte"],
                            ([e["base_anterior"], e["base_atual"], e["processo"], e["tipo"], e["campos"],
                              *row(e["antes"]), *row(e["depois"]), SOURCE] for e in history))
    }
    for name, data in files.items():
        tmp = out / (name + ".tmp")
        tmp.write_bytes(data)
        tmp.replace(out / name)
    print(f"Monitor GO: {len(current)} processos no recorte; {len(events)} mudanças na comparação.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--anterior", required=True)
    parser.add_argument("--atual", default=str(OUT / "processos.json"))
    parser.add_argument("--commit-fonte", required=True)
    args = parser.parse_args()
    save(args.anterior, args.atual, args.commit_fonte)
