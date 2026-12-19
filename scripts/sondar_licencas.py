#!/usr/bin/env python3
"""Sonda temporária: fontes de licenças ambientais (rodar no Actions)."""
import re, requests
S = requests.Session(); S.headers["User-Agent"] = "IntegraGeo/1.0 (+https://minerago.github.io/brasil/)"
def get(u, n=600, **kw):
    try:
        r = S.get(u, timeout=90, **kw); return r.status_code, r.headers.get("content-type"), r.text
    except Exception as e:
        return "ERRO", str(e)[:200], ""
def caps(nome, base):
    st, ct, tx = get(base + ("&" if "?" in base else "?") + "service=WFS&version=1.0.0&request=GetCapabilities")
    names = re.findall(r"<Name>([^<]+)</Name>", tx)
    hit = [n for n in names if re.search(r"licen|outorg|empreend|minera|embarg|autua|infra", n, re.I)]
    print(f"\n== {nome} caps {st} {ct} total={len(names)} relevantes={hit[:80]}")
    return hit
def ckan(nome, base, q):
    st, ct, tx = get(f"{base}/api/3/action/package_search", params={"q": q, "rows": 15})
    try:
        import json; d = json.loads(tx)["result"]["results"]
        print(f"\n== {nome} CKAN '{q}': " + " | ".join(f"{p['name']} [{', '.join((r.get('format') or '?')+':'+(r.get('url') or '')[:110] for r in p['resources'][:4])}]" for p in d))
    except Exception as e:
        print(f"\n== {nome} CKAN {st} {ct} {tx[:200]!r}")
for nome, base in [("MG IDE-Sisema", "https://idesisema.meioambiente.mg.gov.br/geoserver/ows"),
                   ("MT SEMA", "https://geo.sema.mt.gov.br/geoserver/ows"),
                   ("MT SEMA2", "https://monitoramento.sema.mt.gov.br/geoserver/ows"),
                   ("PA SEMAS", "https://geoserver.semas.pa.gov.br/geoserver/ows"),
                   ("RO SEDAM", "https://geoportal.sedam.ro.gov.br/geoserver/ows"),
                   ("ES GEOBASES", "https://ide.geobases.es.gov.br/geoserver/ows"),
                   ("BA INEMA", "https://geoportal.inema.ba.gov.br/geoserver/ows"),
                   ("TO SEMARH", "https://geoportal.semarh.to.gov.br/geoserver/ows"),
                   ("SP DataGeo", "https://datageo.ambiente.sp.gov.br/geoserver/ows"),
                   ("GO SIEG", "https://siegonline.go.gov.br/geoserver/ows")]:
    caps(nome, base)
for nome, base, q in [("GO dados abertos", "https://dadosabertos.go.gov.br", "licenças ambientais"),
                      ("PA dados", "https://dados.pa.gov.br", "licença ambiental"),
                      ("MG dados", "https://dados.mg.gov.br", "licenciamento ambiental"),
                      ("ES dados", "https://dados.es.gov.br", "licença ambiental"),
                      ("SP dados", "https://dadosabertos.sp.gov.br", "licença ambiental"),
                      ("RS dados", "https://dados.rs.gov.br", "licença ambiental"),
                      ("IBAMA", "https://dadosabertos.ibama.gov.br", "licenças")]:
    ckan(nome, base, q)
for u in ["https://dadosabertos.ibama.gov.br/dados/SISLIC/sislic-licencas.csv", "http://dadosabertos.ibama.gov.br/dados/SISLIC/sislic-licencas.csv",
          "https://www.semas.pa.gov.br/transparencia/", "https://monitoramento.semas.pa.gov.br/transparencia/"]:
    st, ct, tx = get(u); print(f"\n== {u} {st} {ct} {tx[:300]!r}")
