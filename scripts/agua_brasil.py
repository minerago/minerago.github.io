#!/usr/bin/env python3
"""
IntegraGeo Brasil · outorgas de uso de recursos hídricos (ANA e estados, via SNIRH).

O serviço da ANA não libera consulta direta pelo navegador de outro site (CORS), então o robô baixa
as outorgas vigentes e grava pontos compactos por UF em brasil/agua/UF.json.gz:
  {"campos":[lat,lng,orgao,finalidade,interferencia,manancial,corpo,vazao_max_m3h,validade,responsavel],"pontos":[...]}
Responsável: só nome de empresa (CNPJ); pessoa física sai como "Pessoa física".
"""
import collections, datetime as dt, gzip, json, os, re, sys, time
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "brasil/agua"
B = "https://portal1.snirh.gov.br/"
SERVICOS = [
    ("ANA", B + "arcgis/rest/services/DADOSABERTOS/outorgas_federais_superficial/MapServer/4"),
    ("Estado", B + "arcgis/rest/services/DADOSABERTOS/outorgas_estaduais_superficial/MapServer/0"),
    ("Estado", B + "server/rest/services/Hosted/outorgas_estaduais_subterraneas/FeatureServer/0"),
]
PJ = re.compile(r"(LTDA|LIMITADA|\bS\.?\s?/?A\b|EIRELI|MINERA|COOPER|COMPANHIA|\bCIA\b|IND[UÚ]STRIA|COM[EÉ]RCIO|EMPREEND|PARTICIPA|\bEPP\b|\bME\b|GRUPO|PREFEITURA|MUNIC[IÍ]PIO|SANEAMENTO|SERVI[CÇ]O|AUTARQUIA|USINA|AGRO|ENERGIA)", re.I)
S = requests.Session()
S.headers["User-Agent"] = "IntegraGeo-Brasil/1.0 (dados abertos)"


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def get(url, params, tent=5):
    for i in range(tent):
        try:
            r = S.post(url, data=params, timeout=240) if url.endswith("/query") else S.get(url, params=params, timeout=180)
            r.raise_for_status()
            j = r.json()
            if "error" in j:
                raise RuntimeError(j["error"])
            return j
        except Exception as e:
            if i == tent - 1:
                raise
            log("  tentando de novo:", repr(e)[:150])
            time.sleep(5 * (i + 1))


def conserta(v):
    """Corrige texto que veio em UTF-8 lido como Latin-1 (ex.: RAÃZEN)."""
    if isinstance(v, str) and ("Ã" in v or "Â" in v):
        try:
            return v.encode("latin-1", "ignore").decode("utf-8", "ignore") or v
        except Exception:
            return v
    return v


def campo(at, *nomes):
    low = {k.lower(): v for k, v in at.items()}
    for n in nomes:
        v = low.get(n)
        if v not in (None, "", " "):
            return conserta(v)
    return None


def baixar(org, url):
    info = get(url, {"f": "json"})
    maxrec = min(int(info.get("maxRecordCount") or 1000), 2000)
    ids = get(url + "/query", {"f": "json", "where": "1=1", "returnIdsOnly": "true"}).get("objectIds") or []
    ids.sort()
    log(org, url.split("/services/")[1], "registros:", len(ids))
    for i in range(0, len(ids), maxrec):
        bl = ids[i:i + maxrec]
        j = get(url + "/query", {"f": "json", "objectIds": ",".join(map(str, bl)), "outFields": "*",
                                  "returnGeometry": "true", "outSR": "4326"})
        for f in j.get("features", []):
            at = f.get("attributes") or {}
            g = f.get("geometry") or {}
            lat = campo(at, "int_nu_latitude", "latitude", "lat", "nu_latitude")
            lng = campo(at, "int_nu_longitude", "longitude", "lon", "long", "nu_longitude")
            if (lat is None or lng is None) and "x" in g:
                lng, lat = g.get("x"), g.get("y")
            try:
                lat, lng = float(lat), float(lng)
            except (TypeError, ValueError):
                continue
            if not (-35 < lat < 6 and -75 < lng < -28):
                continue
            yield org, lat, lng, at
        if i and i % (maxrec * 20) == 0:
            log("  ", i)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    hoje = int(time.time() * 1000)
    por_uf = collections.defaultdict(list)
    vistos = set()
    cont = collections.Counter()
    falhas = []
    for org, url in SERVICOS:
        try:
            for org2, lat, lng, at in baixar(org, url):
                valida = campo(at, "outorga_valida")
                fim = campo(at, "out_dt_outorgafinal", "dt_validade", "data_fim", "dt_fim")
                if valida == 0 or (isinstance(fim, (int, float)) and fim < hoje):
                    continue
                uf = (campo(at, "ing_sg_ufmunicipio", "uf", "sg_uf", "org_uf") or "").upper()[:2]
                if len(uf) != 2 or uf == "BR":
                    uf = "XX"
                orgao = campo(at, "org_nm") or org
                doc = re.sub(r"\D", "", str(campo(at, "emp_nu_cpfcnpj", "cpf_cnpj", "cpfcnpj") or ""))
                nome = str(campo(at, "emp_nm_responsavel", "nome_usuario", "usuario", "requerente") or "")
                resp = nome if len(doc) == 14 and PJ.search(nome) else ("Empresário individual" if len(doc) == 14 else "Pessoa física")
                vaz = campo(at, "int_qt_vazaomaxima", "vazao_maxima", "vazao", "qt_vazao")
                try:
                    vaz = round(float(vaz), 2)
                except (TypeError, ValueError):
                    vaz = None
                chave = (round(lat, 5), round(lng, 5), campo(at, "tfn_ds", "finalidade", "ds_finalidade"), campo(at, "int_nm_corpohidrico", "corpo_hidrico"), fim, vaz)
                if chave in vistos:
                    continue
                vistos.add(chave)
                por_uf[uf].append([round(lat, 5), round(lng, 5), orgao, campo(at, "tfn_ds", "finalidade", "ds_finalidade") or "",
                                   campo(at, "tin_ds", "interferencia", "tipo_interferencia") or "",
                                   campo(at, "tsu_ds", "manancial", "tipo_manancial") or ("Subterrânea" if "subterr" in url else "Superficial"),
                                   campo(at, "int_nm_corpohidrico", "corpo_hidrico", "nm_corpohidrico") or "", vaz,
                                   dt.datetime.utcfromtimestamp(fim / 1000).strftime("%Y-%m-%d") if isinstance(fim, (int, float)) else "", resp])
                cont[org] += 1
        except Exception as e:
            log("FALHA", url, repr(e)[:300])
            falhas.append(url)
    if not cont:
        log("nada baixado; dados anteriores mantidos")
        sys.exit(0)
    campos = ["lat", "lng", "orgao", "finalidade", "interferencia", "manancial", "corpo_hidrico", "vazao_max_m3h", "validade", "responsavel"]
    for uf, pts in por_uf.items():
        with gzip.open(OUT / f"{uf}.json.gz", "wt", encoding="utf-8") as fh:
            json.dump({"uf": uf, "campos": campos, "pontos": pts}, fh, ensure_ascii=False, separators=(",", ":"))
    man = {"gerado": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "fonte": "ANA/SNIRH, outorgas federais e estaduais (dados abertos)",
           "contagem": dict(cont), "ufs": {u: len(p) for u, p in sorted(por_uf.items())}, "falhas": falhas}
    json.dump(man, open(OUT / "manifest.json", "w"), ensure_ascii=False, indent=1)
    log(json.dumps(man, ensure_ascii=False)[:600])


if __name__ == "__main__":
    main()
