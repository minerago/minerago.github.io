"""Mineração ano a ano em cada processo, pelo MapBiomas (classe 30, Mineração).

Para cada estado e cada ano disponível na cópia aberta do MapBiomas, mede quantos hectares de cada
poligonal da ANM aparecem como mineração (lido a ~60 m, em blocos de 1 grau). Mostra quando a lavra
começou de verdade e como cresceu.
Saída: brasil/mapbiomas/lavra_anos/UF.json.gz  {"anos":[...], "proc":{"861.336/2004":[ha_ano1, ha_ano2, ...]}}
"""
import gzip, json, math, sys, time
from pathlib import Path
import numpy as np
import rasterio
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
from rasterio.features import rasterize
from rasterio.transform import from_bounds as tr_from_bounds
from shapely.geometry import shape, box

RAIZ = Path(__file__).resolve().parents[1]
URL = '/vsicurl/https://data.source.coop/tristangruppwri/mapbiomas/mapbiomas-brazil/mapbiomas_brazil_{a}/mapbiomas_brazil_{a}.tif'
CANDIDATOS = [1985, 1990, 1995, 2000, 2005, 2008, 2010, 2012, 2014, 2016, 2018, 2019, 2020, 2021, 2022, 2023, 2024]

# fonte por ano: arquivos oficiais do MapBiomas (vários caminhos já usados pelo projeto) e, por último, a cópia aberta (só 2019–2024)
OFICIAIS = ['https://storage.googleapis.com/mapbiomas-public/initiatives/brasil/collection_10/lulc/coverage/brasil_coverage_{a}.tif',
            'https://storage.googleapis.com/mapbiomas-public/initiatives/brasil/collection_10/lclu/coverage/brasil_coverage_{a}.tif',
            'https://storage.googleapis.com/mapbiomas-public/initiatives/brasil/collection_10_1/lulc/coverage/brasil_coverage_{a}.tif',
            'https://storage.googleapis.com/mapbiomas-public/initiatives/brasil/collection_9/lclu/coverage/brasil_coverage_{a}.tif',
            'https://storage.googleapis.com/mapbiomas-public/brasil/collection-9/lclu/coverage/brasil_coverage_{a}.tif',
            'https://storage.googleapis.com/mapbiomas-public/brasil/collection-8/lclu/coverage/brasil_coverage_{a}.tif',
            'https://storage.googleapis.com/mapbiomas-public/brasil/collection-7/lclu/coverage/brasil_coverage_{a}.tif']
FONTE_ANO = {}


def abre(a, copia):
    """Abre o mapa do ano a: tenta os arquivos oficiais e depois a cópia aberta. Guarda de onde veio em FONTE_ANO."""
    import rasterio
    for u in OFICIAIS + [copia.replace('/vsicurl/', '')]:
        try:
            s = rasterio.open('/vsicurl/' + u.format(a=a))
            FONTE_ANO[a] = u.format(a=a)
            return s
        except Exception:
            pass
    raise IOError(f'ano {a} sem arquivo')
PASSO = 0.00054  # ~60 m


def main(uf):
    fs = json.loads(gzip.decompress((RAIZ / 'brasil' / 'dados' / f'{uf}.json.gz').read_bytes()))['features']
    geoms, nomes = [], []
    for f in fs:
        try:
            g = shape(f['geometry'])
            if not g.is_valid:
                g = g.buffer(0)
            if not g.is_empty:
                geoms.append(g); nomes.append(f['properties']['p'])
        except Exception:
            pass
    b = np.array([g.bounds for g in geoms])
    W0, S0, E0, N0 = b[:, 0].min(), b[:, 1].min(), b[:, 2].max(), b[:, 3].max()
    env = rasterio.Env(GDAL_HTTP_MAX_RETRY='6', GDAL_HTTP_RETRY_DELAY='4', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif')
    anos, srcs = [], {}
    with env:
        for a in CANDIDATOS:
            try:
                srcs[a] = abre(a, URL); anos.append(a)
            except Exception:
                pass
        print(uf, len(geoms), 'processos; anos disponíveis:', anos, flush=True)
        print('  fontes:', FONTE_ANO, flush=True)
        if not anos:
            raise SystemExit('nenhum ano disponível')
        tot = np.zeros((len(geoms) + 1, len(anos)), dtype='float64')
        t0 = time.time()
        for y in np.arange(S0, N0, 1.0):
            for x in np.arange(W0, E0, 1.0):
                Wb, Sb, Eb, Nb = x, y, min(x + 1, E0), min(y + 1, N0)
                sel = np.where((b[:, 0] < Eb) & (b[:, 2] > Wb) & (b[:, 1] < Nb) & (b[:, 3] > Sb))[0]
                if not len(sel):
                    continue
                ny, nx = max(1, round((Nb - Sb) / PASSO)), max(1, round((Eb - Wb) / PASSO))
                tr = tr_from_bounds(Wb, Sb, Eb, Nb, nx, ny)
                # processos sobrepostos: o menor fica por cima (pinta do maior para o menor)
                ordem = sorted(sel, key=lambda i: -geoms[i].area)
                ids = rasterize(((geoms[i], int(i) + 1) for i in ordem), out_shape=(ny, nx), transform=tr, fill=0, dtype='int32')
                if not ids.any():
                    continue
                px_ha = (PASSO * 111.32) * (PASSO * 111.32 * math.cos(math.radians((Sb + Nb) / 2))) * 100
                for k, a in enumerate(anos):
                    try:
                        s = srcs[a]
                        arr = s.read(1, window=from_bounds(Wb, Sb, Eb, Nb, s.transform), out_shape=(ny, nx), resampling=Resampling.nearest)
                    except Exception as e:
                        print('  bloco', round(x, 1), round(y, 1), a, 'falhou:', e, flush=True)
                        continue
                    m = (arr == 30) & (ids > 0)
                    if m.any():
                        tot[:, k] += np.bincount(ids[m], minlength=len(geoms) + 1) * px_ha
            print(f'  faixa {y:.0f}: {time.time() - t0:.0f}s', flush=True)
        for s in srcs.values():
            s.close()
    proc = {nomes[i - 1]: [round(v, 1) for v in tot[i]] for i in range(1, len(geoms) + 1) if tot[i].max() >= 1}
    out = RAIZ / 'brasil' / 'mapbiomas' / 'lavra_anos'
    out.mkdir(parents=True, exist_ok=True)
    (out / f'{uf}.json.gz').write_bytes(gzip.compress(json.dumps({'uf': uf, 'fonte': 'MapBiomas, classe Mineração, lido a ~60 m', 'fontes': FONTE_ANO, 'gerado': time.strftime('%Y-%m-%d'),
                                                                   'anos': anos, 'proc': proc}, separators=(',', ':')).encode(), 6, mtime=0))
    print(uf, len(proc), 'processos com mineração vista em algum ano', flush=True)


if __name__ == '__main__':
    for u in sys.argv[1:]:
        main(u)
