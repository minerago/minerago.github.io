#!/usr/bin/env python3
"""Sonda temporária: confere se as fontes ambientais nacionais respondem (rodar no Actions)."""
import re, requests, json
S = requests.Session(); S.headers["User-Agent"] = "IntegraGeo/1.0 (+https://minerago.github.io/brasil/)"
ANM = "https://geo.anm.gov.br/arcgis/rest/services/SIGMINE/"
def show(nome, url, n=400, **kw):
    try:
        r = S.get(url, timeout=60, stream=True, **kw)
        head = r.raw.read(n, decode_content=True)
        print(f"\n== {nome}\n{r.status_code} {r.headers.get('content-type')} len={r.headers.get('content-length')} url={r.url}\n{head[:n]!r}")
        r.close()
    except Exception as e:
        print(f"\n== {nome}\nERRO {e}")
for nome, svc, lid in [("UC", "protecao_conservacao_natureza", 0), ("TI", "sociedade_cultura", 2), ("QUIL", "sociedade_cultura", 3), ("ASSENT", "planejamento_cadastro", 0)]:
    try:
        info = S.get(f"{ANM}{svc}/MapServer/{lid}?f=json", timeout=60).json()
        cnt = S.get(f"{ANM}{svc}/MapServer/{lid}/query", params={"where": "1=1", "returnCountOnly": "true", "f": "json"}, timeout=60).json()
        print(f"\n== {nome}: count={cnt} maxRecord={info.get('maxRecordCount')} pag={info.get('advancedQueryCapabilities',{}).get('supportsPagination')}\nfields={[f['name'] for f in info.get('fields',[])]}")
        sample = S.get(f"{ANM}{svc}/MapServer/{lid}/query", params={"where": "1=1", "outFields": "*", "returnGeometry": "false", "resultRecordCount": 2, "f": "json"}, timeout=60).json()
        print(json.dumps(sample.get("features", [])[:2], ensure_ascii=False)[:700])
    except Exception as e:
        print(nome, "ERRO", e)
show("SISLIC", "https://dadosabertos.ibama.gov.br/dados/SISLIC/sislic-licencas.csv", 1200)
for p in ["dados/SIFISC/termo_embargo/termo_embargo/termo_embargo_csv.zip", "dados/SIFISC/auto_infracao/auto_infracao/auto_infracao_csv.zip", "dataset/areas-embargadas-pelo-ibama", "dataset/fiscalizacao-auto-de-infracao", "api/3/action/package_search?q=embargo&rows=5", "api/3/action/package_search?q=licen%C3%A7as&rows=5"]:
    show("IBAMA " + p, "https://dadosabertos.ibama.gov.br/" + p, 1500)
show("SISCOM WFS embargo", "https://siscom.ibama.gov.br/geoserver/publica/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=publica:vw_brasil_adm_embargo_a&maxFeatures=1&outputFormat=application/json", 1500)
show("SISCOM WFS hits", "https://siscom.ibama.gov.br/geoserver/publica/ows?service=WFS&version=1.1.0&request=GetFeature&typeName=publica:vw_brasil_adm_embargo_a&resultType=hits", 600)
show("PAMGIA", "https://pamgia.ibama.gov.br/server/rest/services?f=json", 2000)
show("QUEIMADAS anual", "https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/Brasil_sat_ref/", 3000)
try:
    caps = S.get("https://terrabrasilis.dpi.inpe.br/geoserver/ows?service=WMS&version=1.3.0&request=GetCapabilities", timeout=120).text
    names = re.findall(r"<Layer[^>]*>\s*<Name>([^<]+)</Name>", caps)
    print("\n== TERRABRASILIS layers", len(names)); print([n for n in names if re.search(r"prodes|deter|focos|queim", n, re.I)][:120])
except Exception as e:
    print("TB caps ERRO", e)
show("TB WFS prodes-brasil hits", "https://terrabrasilis.dpi.inpe.br/geoserver/ows?service=WFS&version=1.1.0&request=GetFeature&typeName=prodes-brasil-nb:yearly_deforestation&resultType=hits", 600)
show("TB WFS prodes-brasil 1", "https://terrabrasilis.dpi.inpe.br/geoserver/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=prodes-brasil-nb:yearly_deforestation&maxFeatures=1&outputFormat=application/json", 1500)
try:
    html = S.get("https://terrabrasilis.dpi.inpe.br/app/dashboard/deforestation/biomes/legal_amazon/rates", timeout=60).text
    srcs = re.findall(r'src="([^"]+\.js)"', html); print("\n== TB dashboard scripts", srcs[:10])
    for s in srcs:
        u = s if s.startswith("http") else "https://terrabrasilis.dpi.inpe.br/app/dashboard/" + s.lstrip("./")
        js = S.get(u, timeout=60).text
        print(u, len(js), sorted(set(re.findall(r"https?://[a-z0-9.\-]+/[A-Za-z0-9_/\-\.]*api[A-Za-z0-9_/\-\.]*", js)))[:20])
except Exception as e:
    print("TB dash ERRO", e)
show("FUNAI WFS", "https://geoserver.funai.gov.br/geoserver/Funai/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=Funai:tis_poligonais&maxFeatures=1&outputFormat=application/json", 800)
show("ANA outorgas", "https://dadosabertos.ana.gov.br/api/3/action/package_search?q=outorgas&rows=3", 800)
