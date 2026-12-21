#!/usr/bin/env python3
"""Registro diário do que mudou em cada processo no SIGMINE (entrada, mudança de fase,
troca de titular e saída da base), a partir de brasil/dados/novidades.json.gz.

Grava brasil/historico/mudancas/<NN>.json.gz, um arquivo por prefixo do número do
processo, com {"p": {"861.336/2004": [[data, tipo, antes, depois], ...]}}.
Guarda os últimos 3 anos. Pessoas físicas aparecem como "Pessoa física".
"""
import datetime as dt, gzip, json, re
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1] / "brasil"
PASTA = RAIZ / "historico" / "mudancas"
TIPOS = {"novo", "fase", "titular", "saiu"}
PJ = re.compile(r"(LTDA|LIMITADA|\bS\.?\s?/?A\b|EIRELI|MINERA|COOPER|COMPANHIA|\bCIA\b|IND[UÚ]STRIA|COM[EÉ]RCIO|EMPREEND|"
                r"PARTICIPA|\bEPP\b|\bME\b|GRUPO|HOLDING|EXTRA[CÇT]|PEDREIRA|AREAL|CER[AÂ]MICA|METAL|MIN[EÉ]RIO|FERTILIZ|"
                r"AGREGADOS|CONSTRU|TERRAPLEN|PREFEITURA|MUNIC[IÍ]PIO|ESTADO D|SECRETARIA|DEPARTAMENTO|FUNDA[CÇ]|INSTITUTO|"
                r"CONS[OÓ]RCIO|ASSOCIA|EMPRESA|SOCIEDADE|SERVI[CÇ]OS|NUCLEARES|PETR[OÓ]LEO)", re.I)


def nome(n):
    n = (n or "").strip()
    if not n:
        return ""
    if re.match(r"^\d{2}\.?\d{3}\.?\d{3}", n):
        return "Pessoa física (MEI)"
    return re.sub(r"\s+", " ", n) if PJ.search(n) else "Pessoa física"


def chave(proc):
    return proc[:2] if re.match(r"^\d{3}\.\d{3}/\d{4}$", proc) else "xx"


def main():
    nov = json.load(gzip.open(RAIZ / "dados" / "novidades.json.gz"))
    novos = {}
    for dia in nov.get("dias", []):
        data = dia.get("data")
        for it in dia.get("itens", []):
            t = it.get("t")
            if t not in TIPOS or not it.get("p"):
                continue
            if t == "fase":
                reg = [data, t, it.get("fa", ""), it.get("f", "")]
            elif t == "titular":
                reg = [data, t, nome(it.get("ta")), nome(it.get("ti"))]
            elif t == "novo":
                reg = [data, t, "", it.get("f", "")]
            else:
                reg = [data, t, it.get("f", ""), ""]
            if t == "titular" and reg[2] == reg[3]:
                continue  # só mudou a grafia ou é pessoa física para pessoa física
            novos.setdefault(chave(it["p"]), {}).setdefault(it["p"], []).append(reg)
    if not novos:
        print("nada novo")
        return
    PASTA.mkdir(parents=True, exist_ok=True)
    limite = (dt.date.today() - dt.timedelta(days=3 * 366)).isoformat()
    total = 0
    for k, procs in novos.items():
        arq = PASTA / f"{k}.json.gz"
        atual = json.load(gzip.open(arq)) if arq.exists() else {"p": {}}
        for p, regs in procs.items():
            lista = atual["p"].setdefault(p, [])
            vistos = {tuple(r) for r in lista}
            for r in regs:
                if tuple(r) not in vistos:
                    lista.append(r)
                    total += 1
            lista[:] = sorted((r for r in lista if r[0] >= limite), key=lambda r: r[0])
        atual["atualizado"] = dt.date.today().isoformat()
        with gzip.open(arq, "wt", encoding="utf-8") as f:
            json.dump(atual, f, ensure_ascii=False, separators=(",", ":"))
    print(total, "mudança(s) registrada(s)")


if __name__ == "__main__":
    main()
