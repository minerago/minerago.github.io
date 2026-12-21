"""Áreas de mineração antiga (possíveis passivos) pelo MapBiomas Coleção 10.

Para cada estado: pixels que foram "Mineração" (classe 30) em algum dos anos de referência e não são
mais mineração em 2024. Mostra também o que existe hoje no lugar (vegetação voltou, pasto, água, solo exposto).
Lido a ~60 m (visão reduzida dos COGs), em blocos de 1 grau. Polígonos com menos de 3 ha ficam de fora.
Saída: brasil/mapbiomas/mineracao_antiga/UF.json.gz
"""
import gzip, json, math, sys, time
from pathlib import Path
import numpy as np
import rasterio
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
from rasterio.features import shapes
from rasterio.transform import from_bounds as tr_from_bounds

RAIZ = Path(__file__).resolve().parents[1]
URL = 'https://data.source.coop/tristangruppwri/mapbiomas/mapbiomas-brazil/mapbiomas_brazil_{a}/mapbiomas_brazil_{a}.tif'
CANDIDATOS = [1985, 1990, 1995, 2000, 2005, 2010, 2015, 2018, 2019, 2020, 2021]  # usa os que existirem na cópia aberta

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
ANOS = []
ATUAL = 2024
PASSO = 0.00054  # ~60 m
HOJE = {3: 'vegetação nativa', 4: 'vegetação nativa', 5: 'vegetação nativa', 6: 'vegetação nativa', 11: 'vegetação nativa', 12: 'vegetação nativa',
        49: 'vegetação nativa', 50: 'vegetação nativa', 29: 'afloramento rochoso', 15: 'pastagem', 21: 'mosaico agropecuário', 9: 'silvicultura',
        24: 'área urbana', 25: 'solo exposto', 23: 'areal', 33: 'água (cava alagada, lago ou rio)', 31: 'aquicultura'}
for c in (39, 20, 40, 62, 41, 46, 47, 35, 48):
    HOJE[c] = 'lavoura'
UFS = {"RO": 11, "AC": 12, "AM": 13, "RR": 14, "PA": 15, "AP": 16, "TO": 17, "MA": 21, "PI": 22, "CE": 23, "RN": 24, "PB": 25, "PE": 26, "AL": 27,
       "SE": 28, "BA": 29, "MG": 31, "ES": 32, "RJ": 33, "SP": 35, "PR": 41, "SC": 42, "RS": 43, "MS": 50, "MT": 51, "GO": 52, "DF": 53}


def bbox_uf(uf):
    d = json.load(gzip.open(RAIZ / 'brasil' / 'dados' / f'{uf}.json.gz'))
    xs, ys = [], []
    for f in d['features']:
        g = f.get('geometry')
        if not g:
            continue
        polis = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
        for p in polis:
            for x, y in p[0][::5]:
                xs.append(x); ys.append(y)
    xs, ys = np.array(xs), np.array(ys)
    lo, hi = np.percentile(xs, [0.2, 99.8]), np.percentile(ys, [0.2, 99.8])
    return float(lo[0]) - .2, float(hi[0]) - .2, float(lo[1]) + .2, float(hi[1]) + .2


def le(src, W, S, E, N):
    ny, nx = max(1, round((N - S) / PASSO)), max(1, round((E - W) / PASSO))
    return src.read(1, window=from_bounds(W, S, E, N, src.transform), out_shape=(ny, nx), resampling=Resampling.nearest)


def main(uf):
    W0, S0, E0, N0 = bbox_uf(uf)
    print(uf, 'bbox', round(W0, 2), round(S0, 2), round(E0, 2), round(N0, 2), flush=True)
    env = rasterio.Env(GDAL_HTTP_MAX_RETRY='6', GDAL_HTTP_RETRY_DELAY='4', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif')
    feats = []
    t0 = time.time()
    cont = {'antes': 0, 'alvo': 0, 'pequenos': 0}
    with env:
        srcs = {ATUAL: abre(ATUAL, URL)}
        ANOS.clear()
        for a in CANDIDATOS:
            try:
                srcs[a] = abre(a, URL)
                ANOS.append(a)
            except Exception:
                print('  ano', a, 'indisponível', flush=True)
        if not ANOS:
            raise SystemExit('nenhum ano de referência disponível')
        print('  anos de referência:', ANOS, flush=True)
        print('  fontes:', FONTE_ANO, flush=True)
        b = srcs[ATUAL].bounds
        W0, S0, E0, N0 = max(W0, b.left), max(S0, b.bottom), min(E0, b.right), min(N0, b.top)
        for y in np.arange(S0, N0, 1.0):
            for x in np.arange(W0, E0, 1.0):
                W, S, E, N = x, y, min(x + 1, E0), min(y + 1, N0)
                try:
                    atual = le(srcs[ATUAL], W, S, E, N)
                    antes = np.zeros(atual.shape, dtype=np.uint8)
                    primeiro = np.zeros(atual.shape, dtype=np.int16)
                    for a in ANOS:
                        m = le(srcs[a], W, S, E, N) == 30
                        primeiro[(m) & (primeiro == 0)] = a
                        antes |= m.astype(np.uint8)
                except Exception as e:
                    print('  bloco', round(x, 1), round(y, 1), 'falhou:', e, flush=True)
                    continue
                alvo = (antes == 1) & (atual != 30)
                cont['antes'] += int(antes.sum()); cont['alvo'] += int(alvo.sum())
                if not alvo.any():
                    continue
                tr = tr_from_bounds(W, S, E, N, atual.shape[1], atual.shape[0])
                lat = (S + N) / 2
                px_ha = (PASSO * 111.32) * (PASSO * 111.32 * math.cos(math.radians(lat))) * 100
                rot = np.zeros(atual.shape, dtype=np.int32)
                rot[alvo] = 1
                for geom, v in shapes(rot, mask=alvo, transform=tr, connectivity=8):
                    anel = geom['coordinates'][0]
                    # área aproximada pela contagem de pixels do polígono: usa a área do anel em graus
                    a2 = 0.0
                    for i in range(len(anel) - 1):
                        a2 += anel[i][0] * anel[i + 1][1] - anel[i + 1][0] * anel[i][1]
                    ha = abs(a2) / 2 / (PASSO * PASSO) * px_ha
                    if ha < 3:
                        cont['pequenos'] += 1
                        continue
                    # o que há hoje e desde quando era mineração: amostra os pixels dentro do retângulo do polígono
                    xs = [p[0] for p in anel]; ys = [p[1] for p in anel]
                    c0, c1 = int((min(xs) - W) / PASSO), int(math.ceil((max(xs) - W) / PASSO))
                    r0, r1 = int((N - max(ys)) / PASSO), int(math.ceil((N - min(ys)) / PASSO))
                    sub = alvo[r0:r1, c0:c1]
                    hoje = atual[r0:r1, c0:c1][sub]
                    pri = primeiro[r0:r1, c0:c1][sub]
                    cl = np.bincount(hoje, minlength=80) if hoje.size else None
                    top = int(cl.argmax()) if cl is not None else 0
                    pri = pri[pri > 0]
                    feats.append({'type': 'Feature', 'properties': {'ha': round(ha, 1), 'hoje': HOJE.get(top, 'outro uso'),
                                  'desde': int(pri.min()) if pri.size else None},
                                  'geometry': {'type': 'Polygon', 'coordinates': [[[round(px, 5), round(py, 5)] for px, py in r] for r in geom['coordinates']]}})
        for s in srcs.values():
            s.close()
    out = RAIZ / 'brasil' / 'mapbiomas' / 'mineracao_antiga'
    out.mkdir(parents=True, exist_ok=True)
    meta = {'fonte': 'MapBiomas Coleção 10', 'anos_referencia': ANOS, 'ano_atual': ATUAL, 'resolucao_m': 60,
            'regra': 'foi mineração (classe 30) em algum ano de referência e não é mineração no ano atual; polígonos de 3 ha ou mais',
            'gerado': time.strftime('%Y-%m-%d'), 'fontes': FONTE_ANO, 'poligonos': len(feats), 'ha_total': round(sum(f['properties']['ha'] for f in feats))}
    (out / f'{uf}.json.gz').write_bytes(gzip.compress(json.dumps({'type': 'FeatureCollection', 'meta': meta, 'features': feats}, ensure_ascii=False, separators=(',', ':')).encode(), 6, mtime=0))
    print(uf, 'pixels já mineração:', cont['antes'], '; deixaram de ser:', cont['alvo'], '; manchas < 3 ha:', cont['pequenos'], flush=True)
    print(uf, len(feats), 'polígonos,', meta['ha_total'], 'ha,', f'{time.time() - t0:.0f}s', flush=True)


if __name__ == '__main__':
    for uf in (sys.argv[1:] or list(UFS)):
        main(uf)
