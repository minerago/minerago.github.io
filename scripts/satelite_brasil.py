#!/usr/bin/env python3
"""
IntegraGeo Brasil - índices de satélite por processo (protótipo da etapa 2).

Compara duas estações secas (julho a setembro) de imagens Sentinel-2 L2A, gratuitas, lidas do
Microsoft Planetary Computer, para todos os processos de um estado:
  - solo exposto (classe "não vegetado" do Sen2Cor, SCL 5, com NDVI < 0,15) dentro da poligonal;
  - o mesmo num anel de 500 m em volta da poligonal (atividade fora do limite);
  - NDVI médio dentro da poligonal (perda de vegetação);
  - água (classe 6 do Sen2Cor) dentro e no anel: cava alagada, barragem nova ou curso d'água alterado.
Resolução de trabalho: 40 m (visões reduzidas dos arquivos COG), suficiente para triagem.

Grava brasil/satelite/UF.json.gz:
  {"meta":{...},"campos":[...],"proc":{"861.336/2004":[ha_in, bare_in0, bare_in1, ha_anel, bare_anel0, bare_anel1, ndvi0, ndvi1, cobertura0, cobertura1]}}
  bare_* = % de solo exposto entre os pixels válidos (sem nuvem); cobertura = % de pixels válidos.

Uso: python scripts/satelite_brasil.py GO [ano_antes] [ano_depois]
"""
import datetime as dt, gzip, json, os, sys, time
from pathlib import Path

os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
os.environ.setdefault("CPL_VSIL_CURL_ALLOWED_EXTENSIONS", ".tif")
os.environ.setdefault("GDAL_HTTP_MAX_RETRY", "5")
os.environ.setdefault("GDAL_HTTP_RETRY_DELAY", "3")

import numpy as np
import planetary_computer
import pystac_client
import rasterio
from rasterio.enums import Resampling
from rasterio.features import geometry_mask
from rasterio.windows import from_bounds
from pyproj import Transformer
from shapely.geometry import shape, box, mapping
from shapely.ops import transform as stransform

RAIZ = Path(__file__).resolve().parent.parent
DADOS = RAIZ / "brasil" / "dados"
OUT = RAIZ / "brasil" / "satelite"
STAC = "https://planetarycomputer.microsoft.com/api/stac/v1"
FATOR10, FATOR20 = 4, 2  # 10 m -> 40 m ; 20 m -> 40 m
PIX_HA = 0.16
NUVEM = {0, 1, 3, 8, 9, 10}  # sem dado, saturado, sombra de nuvem, nuvens, cirros
AGUA = 6
CAMPOS = ["ha_area", "solo_exposto_antes_%", "solo_exposto_depois_%", "ha_anel_500m", "anel_solo_antes_%", "anel_solo_depois_%",
          "ndvi_antes", "ndvi_depois", "cobertura_antes_%", "cobertura_depois_%",
          "agua_antes_%", "agua_depois_%", "anel_agua_antes_%", "anel_agua_depois_%"]


def melhores_cenas(cat, bbox, ano):
    busca = cat.search(collections=["sentinel-2-l2a"], bbox=bbox, datetime=f"{ano}-07-01/{ano}-09-30",
                       query={"eo:cloud_cover": {"lt": 25}})
    # por quadrícula: prefere cena sem faixa vazia (borda de órbita) e, entre elas, a de menos nuvem
    rank = lambda it: (it.properties.get("s2:nodata_pixel_percentage", 100) >= 15, it.properties.get("eo:cloud_cover", 100))
    por_tile = {}
    for it in busca.items():
        t = it.properties.get("s2:mgrs_tile")
        if t and (t not in por_tile or rank(it) < rank(por_tile[t])):
            por_tile[t] = it
    return por_tile


def ler(item):
    item = planetary_computer.sign(item)
    out = {}
    for banda, f in (("B04", FATOR10), ("B08", FATOR10), ("SCL", FATOR20)):
        for tent in range(4):
            try:
                with rasterio.open(item.assets[banda].href) as src:
                    h, w = src.height // f, src.width // f
                    arr = src.read(1, out_shape=(h, w), resampling=Resampling.nearest)
                    tr = src.transform * src.transform.scale(src.width / w, src.height / h)
                    out[banda] = arr
                    out["crs"], out["tr"] = src.crs, tr
                break
            except Exception as e:
                if tent == 3:
                    raise
                print("   releitura", banda, e, flush=True)
                time.sleep(5 * (tent + 1))
    b4, b8 = out["B04"].astype("float32"), out["B08"].astype("float32")
    with np.errstate(divide="ignore", invalid="ignore"):
        ndvi = np.where((b8 + b4) > 0, (b8 - b4) / (b8 + b4), np.nan)
    scl = out["SCL"]
    valido = ~np.isin(scl, list(NUVEM))
    solo = valido & (scl == 5) & (ndvi < 0.15)
    agua = valido & (scl == 6)  # classe "água" do Sen2Cor: lagos, cavas alagadas, barragens, rios largos
    return {"crs": out["crs"], "tr": out["tr"], "valido": valido, "solo": solo, "agua": agua, "ndvi": ndvi,
            "data": item.datetime.date().isoformat() if item.datetime else item.properties.get("datetime", "")[:10],
            "nuvem": item.properties.get("eo:cloud_cover")}


def zona(r, geom):
    """Estatísticas de uma geometria (na projeção da cena) sobre a cena r."""
    minx, miny, maxx, maxy = geom.bounds
    h, w = r["valido"].shape
    win = from_bounds(minx, miny, maxx, maxy, r["tr"]).round_offsets().round_lengths()
    r0, c0 = max(0, int(win.row_off)), max(0, int(win.col_off))
    r1, c1 = min(h, int(win.row_off + win.height) + 1), min(w, int(win.col_off + win.width) + 1)
    if r1 <= r0 or c1 <= c0:
        return None
    tr = r["tr"] * r["tr"].translation(c0, r0)
    m = geometry_mask([mapping(geom)], out_shape=(r1 - r0, c1 - c0), transform=tr, invert=True, all_touched=False)
    n = int(m.sum())
    if n == 0:
        return None
    v = r["valido"][r0:r1, c0:c1] & m
    nv = int(v.sum())
    solo = int((r["solo"][r0:r1, c0:c1] & v).sum())
    agua = int((r["agua"][r0:r1, c0:c1] & v).sum())
    nd = r["ndvi"][r0:r1, c0:c1][v]
    return {"n": n, "nv": nv, "solo": solo, "agua": agua, "ndvi": float(np.nanmean(nd)) if nv else None}


def main():
    uf = sys.argv[1] if len(sys.argv) > 1 else "GO"
    hoje = dt.date.today()
    a1 = int(sys.argv[3]) if len(sys.argv) > 3 else (hoje.year if hoje.month >= 10 else hoje.year - 1)
    a0 = int(sys.argv[2]) if len(sys.argv) > 2 else 2019
    feats = json.loads(gzip.decompress((DADOS / f"{uf}.json.gz").read_bytes()))["features"]
    geoms = []
    for f in feats:
        try:
            g = shape(f["geometry"]) if f.get("geometry") else None
            if g is not None and not g.is_valid:
                g = g.buffer(0)
            if g is not None and not g.is_empty:
                geoms.append((f["properties"]["p"], g))
        except Exception:
            pass
    allb = np.array([g.bounds for _, g in geoms])
    bbox = [float(allb[:, 0].min()), float(allb[:, 1].min()), float(allb[:, 2].max()), float(allb[:, 3].max())]
    print(uf, len(geoms), "processos; bbox", bbox, "; anos", a0, a1, flush=True)
    cat = pystac_client.Client.open(STAC)
    c0, c1 = melhores_cenas(cat, bbox, a0), melhores_cenas(cat, bbox, a1)
    tiles = sorted(set(c0) & set(c1))
    print(len(tiles), "quadrículas com cena nos dois anos", flush=True)
    feito, res, meta_t = set(), {}, {}
    def tem_processo(it):
        tb = it.bbox
        return tb is not None and bool(((allb[:, 0] >= tb[0]) & (allb[:, 2] <= tb[2]) & (allb[:, 1] >= tb[1]) & (allb[:, 3] <= tb[3])).any())
    tiles = [t for t in tiles if tem_processo(c0[t])]
    print(len(tiles), "quadrículas com processos dentro", flush=True)
    for k, t in enumerate(tiles):
        t0 = time.time()
        try:
            r0, r1 = ler(c0[t]), ler(c1[t])
        except Exception as e:
            print(" ", t, "falhou:", e, flush=True)
            continue
        if r0["crs"] != r1["crs"] or r0["valido"].shape != r1["valido"].shape:
            print(" ", t, "grades diferentes, pulando", flush=True)
            continue
        para = Transformer.from_crs("EPSG:4326", r0["crs"], always_xy=True).transform
        h, w = r0["valido"].shape
        x0, y0 = r0["tr"] * (0, 0)
        x1, y1 = r0["tr"] * (w, h)
        tb = box(min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1))
        tb_ll = stransform(Transformer.from_crs(r0["crs"], "EPSG:4326", always_xy=True).transform, tb).bounds
        n_t = 0
        for i, (p, g) in enumerate(geoms):
            if p in feito:
                continue
            b = allb[i]
            if b[0] < tb_ll[0] or b[2] > tb_ll[2] or b[1] < tb_ll[1] or b[3] > tb_ll[3]:
                continue
            gu = stransform(para, g)
            anel = gu.buffer(500).difference(gu)
            if not tb.contains(gu.buffer(500)):
                continue
            zi0, zi1, za0, za1 = zona(r0, gu), zona(r1, gu), zona(r0, anel), zona(r1, anel)
            if not zi0 or not zi1:
                continue
            pct = lambda z: round(100 * z["solo"] / z["nv"], 1) if z and z["nv"] else None
            cob = lambda z: round(100 * z["nv"] / z["n"]) if z else None
            nd = lambda z: round(z["ndvi"], 3) if z and z["ndvi"] is not None else None
            pag = lambda z: round(100 * z["agua"] / z["nv"], 1) if z and z["nv"] else None
            linha = [round(zi0["n"] * PIX_HA, 1), pct(zi0), pct(zi1), round(za0["n"] * PIX_HA, 1) if za0 else None, pct(za0), pct(za1),
                     nd(zi0), nd(zi1), cob(zi0), cob(zi1),
                     pag(zi0), pag(zi1), pag(za0), pag(za1)]
            cmin = min(linha[8] or 0, linha[9] or 0)
            if p not in res or cmin > min(res[p][8] or 0, res[p][9] or 0):
                res[p] = linha
            if cmin >= 80:
                feito.add(p)  # cobertura boa nos dois anos: não precisa de outra quadrícula
            n_t += 1
        meta_t[t] = [r0["data"], r0["nuvem"], r1["data"], r1["nuvem"], c0[t].id, c1[t].id]
        print(f"  {k + 1}/{len(tiles)} {t}: {n_t} processos ({time.time() - t0:.0f}s)", flush=True)
    OUT.mkdir(parents=True, exist_ok=True)
    dados = {"meta": {"uf": uf, "antes": a0, "depois": a1, "estacao": "julho a setembro (seca)", "fonte": "Copernicus Sentinel-2 L2A via Microsoft Planetary Computer",
                      "resolucao_m": 40, "gerado": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "processos": len(res), "total": len(geoms),
                      "cenas": meta_t},
             "campos": CAMPOS, "proc": res}
    (OUT / f"{uf}.json.gz").write_bytes(gzip.compress(json.dumps(dados, ensure_ascii=False, separators=(",", ":")).encode(), 6, mtime=0))
    print("Satélite", uf, ":", len(res), "de", len(geoms), "processos com índice", flush=True)
    if not res:
        sys.exit(1)


if __name__ == "__main__":
    main()
