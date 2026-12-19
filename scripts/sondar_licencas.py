#!/usr/bin/env python3
"""Sonda temporária 2: licenças e embargos."""
import re, json, collections, requests, csv, io
S = requests.Session(); S.headers["User-Agent"] = "IntegraGeo/1.0 (+https://minerago.github.io/brasil/)"
def get(u, **kw):
    try:
        r = S.get(u, timeout=120, **kw); return r
    except Exception as e:
        print("ERRO", u[:100], str(e)[:160]); return None
MG = "https://geoserver.meioambiente.mg.gov.br/geoserver/ows"
r = get(MG, params={"service": "WFS", "version": "1.0.0", "request": "GetCapabilities"})
if r is not None:
    names = re.findall(r"<Name>([^<]+)</Name>", r.text)
    print("\n== MG caps", r.status_code, len(names), [n for n in names if re.search(r"licen|empreend|minera|outorg|auto|embarg|barrag", n, re.I)][:60])
for tn in [n for n in (names if r is not None else []) if "2101" in n or "licenciad" in n][:3]:
    h = get(MG, params={"service": "WFS", "version": "1.1.0", "request": "GetFeature", "typeName": tn, "resultType": "hits"})
    s = get(MG, params={"service": "WFS", "version": "1.0.0", "request": "GetFeature", "typeName": tn, "maxFeatures": 2, "outputFormat": "application/json"})
    print(f"\n== MG {tn} hits={re.findall(r'numberOfFeatures=\"(\\d+)\"', h.text) if h is not None else None}\n{(s.text[:1500] if s is not None else '')}")
RO = "https://geoportal.sedam.ro.gov.br/geoserver/ows"
for tn in ["ibama:vw_ibama_embargos_publico", "ibama:vw_ibama_autos_infracao_publico", "icmbio:vw_icmbio_embargos_publico"]:
    h = get(RO, params={"service": "WFS", "version": "1.1.0", "request": "GetFeature", "typeName": tn, "resultType": "hits"})
    s = get(RO, params={"service": "WFS", "version": "1.0.0", "request": "GetFeature", "typeName": tn, "maxFeatures": 2, "outputFormat": "application/json"})
    print(f"\n== RO {tn} hits={re.findall(r'numberOfFeatures=\"(\\d+)\"', h.text) if h is not None else None}")
    if s is not None:
        try:
            fs = s.json()["features"]; print(json.dumps([f["properties"] for f in fs], ensure_ascii=False)[:1500])
        except Exception:
            print(s.status_code, s.text[:300])
GO = "https://dadosabertos.go.gov.br/api/3/action/package_show?id="
for pid in ["licencas-ambientais-sga", "licencas-ambientais-ipe"]:
    r = get(GO + pid)
    if r is None: continue
    p = r.json()["result"]; print(f"\n== GO {pid}: {p.get('title')} | {p.get('notes','')[:300]!r}")
    for res in p["resources"]:
        print("  -", res.get("format"), res.get("name"), res.get("url"), res.get("last_modified") or res.get("created"))
        if (res.get("format") or "").upper() == "CSV":
            rr = get(res["url"])
            if rr is not None:
                txt = rr.content[:3000].decode("utf-8", "replace"); print("   ", rr.status_code, len(rr.content), repr(txt[:900]))
