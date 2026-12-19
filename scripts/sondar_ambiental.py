#!/usr/bin/env python3
"""Sonda temporária 2."""
import re, requests, json
S = requests.Session(); S.headers["User-Agent"] = "IntegraGeo/1.0 (+https://minerago.github.io/brasil/)"
P = "https://pamgia.ibama.gov.br/server/rest/services/"
for folder in ["SISCOM", "23_DIPRO_FISCALIZACAO", "app_dadosabertos", "01_Publicacoes", "01_Publicacoes_Bases", "BasesSincronizadas", "DDA"]:
    try:
        d = S.get(P + folder + "?f=json", timeout=60).json()
        print("\n== PAMGIA", folder, [s["name"] + ":" + s["type"] for s in d.get("services", [])][:80])
    except Exception as e:
        print(folder, "ERRO", e)
for svc in ["SISCOM/embargos", "app_dadosabertos/embargos", "01_Publicacoes_Bases/adm_embargos_ibama_a"]:
    pass
caps = S.get("https://terrabrasilis.dpi.inpe.br/geoserver/ows?service=WMS&version=1.3.0&request=GetCapabilities", timeout=120).text
print("\n== TB ALL", re.findall(r"<Layer[^>]*>\s*<Name>([^<]+)</Name>", caps))
for t in ["prodes-cerrado-nb:yearly_deforestation", "prodes-legal-amz:yearly_deforestation", "deter-amz:deter_amz", "queimadas:focos_48h_br_todosats"]:
    try:
        r = S.get("https://terrabrasilis.dpi.inpe.br/geoserver/ows", params={"service": "WFS", "version": "1.0.0", "request": "GetFeature", "typeName": t, "maxFeatures": 1, "outputFormat": "application/json"}, timeout=90)
        print("\n== TB", t, r.status_code, r.text[:900])
        h = S.get("https://terrabrasilis.dpi.inpe.br/geoserver/ows", params={"service": "WFS", "version": "1.1.0", "request": "GetFeature", "typeName": t, "resultType": "hits"}, timeout=90)
        print("hits", re.findall(r'numberOfFeatures="(\d+)"', h.text))
    except Exception as e:
        print(t, "ERRO", e)
html = S.get("https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/Brasil_sat_ref/", timeout=60).text
print("\n== QUEIMADAS files", re.findall(r'href="([^"?/][^"]*)"', html))
r = S.get("https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/Brasil_sat_ref/" + re.findall(r'href="([^"?/][^"]*)"', html)[-1], timeout=120, stream=True)
print(r.status_code, r.headers.get("content-length"), r.headers.get("content-type"))
html = S.get("https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/mensal/Brasil/", timeout=60).text
print("\n== QUEIMADAS mensal", re.findall(r'href="([^"?/][^"]*)"', html)[-6:])
