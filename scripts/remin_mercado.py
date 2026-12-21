"""Mercado agrícola em volta de cada remineralizador.

Para cada remineralizador com local (brasil/agro/remineralizadores.json), mede no
MapBiomas Coleção 10 (2024) a área de lavouras e pastagens a até 50, 100 e 200 km.
Lê o mapa numa resolução reduzida (~300 m), suficiente para áreas regionais.
Saída: brasil/agro/remin_mercado.json
"""
import json, math, sys, time
import numpy as np
import rasterio
from rasterio.windows import from_bounds
from rasterio.enums import Resampling

ANO = 2024
URL = f'/vsicurl/https://data.source.coop/tristangruppwri/mapbiomas/mapbiomas-brazil/mapbiomas_brazil_{ANO}/mapbiomas_brazil_{ANO}.tif'
GRUPOS = {
    'soja': [39], 'cana': [20], 'cafe': [46],
    'outras': [40, 41, 62, 47, 48, 35],   # arroz, milho e outras temporárias, algodão, citros, outras perenes, dendê
    'pasto': [15], 'mosaico': [21], 'silvi': [9],
}
RAIOS = [50, 100, 200]
PASSO = 0.0027  # graus por pixel lido (~300 m)


def mede(src, lon, lat):
    r = RAIOS[-1]
    dlat = r / 111.32
    dlon = r / (111.32 * math.cos(math.radians(lat)))
    b = src.bounds
    W, E = max(lon - dlon, b.left), min(lon + dlon, b.right)
    S, N = max(lat - dlat, b.bottom), min(lat + dlat, b.top)
    w = from_bounds(W, S, E, N, src.transform)
    ny = max(1, int(round((N - S) / PASSO)))
    nx = max(1, int(round((E - W) / PASSO)))
    a = src.read(1, window=w, out_shape=(ny, nx), resampling=Resampling.nearest)
    ys = N - (np.arange(ny) + .5) * ((N - S) / ny)
    xs = W + (np.arange(nx) + .5) * ((E - W) / nx)
    X, Y = np.meshgrid(xs, ys)
    dist = np.hypot((X - lon) * 111.32 * np.cos(np.radians(Y)), (Y - lat) * 111.32)
    px_ha = ((N - S) / ny * 111.32) * ((E - W) / nx * 111.32 * np.cos(np.radians(Y))) * 100  # km² → ha
    out = {}
    for rk in RAIOS:
        m = dist <= rk
        out[str(rk)] = {k: int(round(px_ha[m & np.isin(a, c)].sum())) for k, c in GRUPOS.items()}
    return out


def main(entrada='brasil/agro/remineralizadores.json', saida='brasil/agro/remin_mercado.json'):
    base = json.load(open(entrada))
    res, feitos = {}, {}
    t0 = time.time()
    with rasterio.Env(GDAL_HTTP_MAX_RETRY='5', GDAL_HTTP_RETRY_DELAY='3', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif'):
        with rasterio.open(URL) as src:
            for it in base['itens']:
                if not it.get('pts'):
                    continue
                lon, lat = it['pts'][0][0], it['pts'][0][1]
                k = f'{lon:.2f},{lat:.2f}'
                if k not in feitos:
                    try:
                        feitos[k] = mede(src, lon, lat)
                    except Exception as e:
                        print('erro', it['reg'], e, file=sys.stderr)
                        continue
                res[it['reg']] = feitos[k]
                print(it['reg'], it['uf'], feitos[k]['100'], f'{time.time() - t0:.0f}s', flush=True)
    json.dump({'fonte': f'MapBiomas Coleção 10, ano {ANO}, lido em ~300 m', 'gerado': time.strftime('%Y-%m-%d'),
               'raios_km': RAIOS, 'grupos': list(GRUPOS), 'itens': res},
              open(saida, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(len(res), 'remineralizadores medidos')


if __name__ == '__main__':
    main()
    main('brasil/agro/corretivos.json', 'brasil/agro/corretivos_mercado.json')
