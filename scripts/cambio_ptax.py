#!/usr/bin/env python3
"""Câmbio PTAX de venda (Banco Central), último dia útil: brasil/economia/cambio.json. Usado pela calculadora de viabilidade."""
import datetime as dt, json, sys
from pathlib import Path
import urllib.request
OUT = Path(__file__).resolve().parents[1] / "brasil/economia/cambio.json"
hoje = dt.date.today()
ini = hoje - dt.timedelta(days=12)
f = lambda d: d.strftime("%m-%d-%Y")
url = ("https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarPeriodo(dataInicial=@i,dataFinalCotacao=@f)"
       f"?@i='{f(ini)}'&@f='{f(hoje)}'&$format=json&$orderby=dataHoraCotacao%20desc&$top=1")
try:
    v = json.load(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "IntegraGeo"}), timeout=60))["value"][0]
except Exception as e:
    print("PTAX indisponível, mantendo o anterior:", e)
    sys.exit(0)
json.dump({"moeda": "USD", "venda": v["cotacaoVenda"], "compra": v["cotacaoCompra"], "data": v["dataHoraCotacao"][:10],
           "fonte": "Banco Central do Brasil, PTAX"}, open(OUT, "w"), ensure_ascii=False, indent=1)
print("PTAX", v["cotacaoVenda"], v["dataHoraCotacao"])
