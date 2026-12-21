#!/usr/bin/env python3
"""IntegraGeo · modelo próprio de detecção de mineração em imagens Sentinel-2 (quadrados de 480 m).

Como aprende
  Cada quadrado de 480 m × 480 m (12 × 12 pixels de 40 m) vira uma linha com ~50 medidas da imagem:
  bandas B02, B03, B04, B08, B11 e B12 (mediana e variação), índices NDVI, NDWI, MNDWI e de solo exposto (BSI),
  frações de solo exposto, água e vegetação da classificação Sen2Cor, textura, vizinhança (3 × 3 quadrados)
  e a mudança entre a estação seca de 2019 e a mais recente.
  Rótulos (de onde vem o "certo"):
    - mineração = quadrado com ≥15% de pixels da classe Mineração do MapBiomas, ou com detecção confirmada
      do Amazon Mining Watch;
    - não mineração = nenhum pixel de mineração do MapBiomas e nenhuma detecção a menos de 1 km.
  Classificador: gradient boosting (scikit-learn), validado deixando quadrículas inteiras de fora.

Por que "vai aprendendo"
  Cada execução de treino processa quadrículas Sentinel-2 que ainda não foram usadas (metade com mineração
  na Amazônia, metade fora dela, mais áreas sem mineração para contraste) e soma as amostras às anteriores.
  O conjunto de treino cresce a cada semana, o modelo é refeito e as métricas entram no histórico.
  As amostras ficam no ramo ia-treino do repositório (fora do site).

Uso
  python scripts/ia_patch.py treinar [N_QUADRICULAS]
  python scripts/ia_patch.py inferir UF
"""
import datetime as dt, gzip, io, json, os, sys, time, random
from pathlib import Path

os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
os.environ.setdefault("CPL_VSIL_CURL_ALLOWED_EXTENSIONS", ".tif")
os.environ.setdefault("GDAL_HTTP_MAX_RETRY", "5")
os.environ.setdefault("GDAL_HTTP_RETRY_DELAY", "3")

import numpy as np

RAIZ = Path(__file__).resolve().parent.parent
DADOS = RAIZ / "brasil" / "dados"
OUT = RAIZ / "brasil" / "ia"
TREINO = Path(os.environ.get("IA_TREINO", RAIZ / "_ia_treino"))  # checkout do ramo ia-treino
STAC = "https://planetarycomputer.microsoft.com/api/stac/v1"
AMZ = ["AC", "AM", "AP", "MA", "MT", "PA", "RO", "RR", "TO"]
PX = 12  # pixels de 40 m por lado do quadrado (480 m)
NUVEM = {0, 1, 3, 8, 9, 10}
BANDAS10 = ["B02", "B03", "B04", "B08"]
BANDAS20 = ["B11", "B12"]
MINERACAO = 30  # classe Mineração do MapBiomas
MAPBIOMAS = ["https://data.source.coop/tristangruppwri/mapbiomas/mapbiomas-brazil/mapbiomas_brazil_%d/mapbiomas_brazil_%d.tif" % (a, a) for a in (2024, 2023)] + \
            [f"https://storage.googleapis.com/mapbiomas-public/initiatives/brasil/collection_10/lulc/coverage/brasil_coverage_{a}.tif" for a in (2024, 2023)]
PAR = dict(max_iter=400, learning_rate=.05, max_leaf_nodes=31, l2_regularization=1.0, class_weight="balanced", random_state=7)


def ano_depois():
    h = dt.date.today()
    return h.year if h.month >= 10 else h.year - 1


# ------------------------------------------------------------------ imagens
def cena(cat, bbox, ano, tile=None):
    q = {"eo:cloud_cover": {"lt": 25}}
    if tile:
        q["s2:mgrs_tile"] = {"eq": tile}
    its = list(cat.search(collections=["sentinel-2-l2a"], bbox=bbox, datetime=f"{ano}-07-01/{ano}-09-30", query=q).items())
    rank = lambda it: (it.properties.get("s2:nodata_pixel_percentage", 100) >= 15, it.properties.get("eo:cloud_cover", 100))
    por = {}
    for it in its:
        t = it.properties.get("s2:mgrs_tile")
        if t and (t not in por or rank(it) < rank(por[t])):
            por[t] = it
    return por


def ler(item):
    import planetary_computer, rasterio
    from rasterio.enums import Resampling
    item = planetary_computer.sign(item)
    out = {}
    for banda in BANDAS10 + BANDAS20 + ["SCL"]:
        f = 4 if banda in BANDAS10 else 2
        for tent in range(4):
            try:
                with rasterio.open(item.assets[banda].href) as src:
                    h, w = src.height // f, src.width // f
                    out[banda] = src.read(1, out_shape=(h, w), resampling=Resampling.average if banda != "SCL" else Resampling.nearest)
                    out["crs"], out["tr"] = src.crs, src.transform * src.transform.scale(src.width / w, src.height / h)
                break
            except Exception as e:
                if tent == 3:
                    raise
                print("   releitura", banda, e, flush=True)
                time.sleep(5 * (tent + 1))
    out["data"] = item.datetime.date().isoformat() if item.datetime else ""
    return out


def atributos(r0, r1):
    """Matriz (linhas de quadrados × colunas de quadrados × atributos) e máscara de quadrados válidos."""
    H, W = r1["SCL"].shape
    gh, gw = H // PX, W // PX
    cort = lambda a: a[:gh * PX, :gw * PX].reshape(gh, PX, gw, PX).swapaxes(1, 2).reshape(gh, gw, PX * PX)
    def prep(r):
        b = {k: r[k].astype("float32") / 10000 for k in BANDAS10 + BANDAS20}
        scl = r["SCL"]
        val = ~np.isin(scl, list(NUVEM))
        with np.errstate(divide="ignore", invalid="ignore"):
            nd = (b["B08"] - b["B04"]) / (b["B08"] + b["B04"])
            ndwi = (b["B03"] - b["B08"]) / (b["B03"] + b["B08"])
            mndwi = (b["B03"] - b["B11"]) / (b["B03"] + b["B11"])
            bsi = ((b["B11"] + b["B04"]) - (b["B08"] + b["B02"])) / ((b["B11"] + b["B04"]) + (b["B08"] + b["B02"]))
        return b, scl, val, nd, ndwi, mndwi, bsi
    b1, scl1, v1, nd1, ndwi1, mndwi1, bsi1 = prep(r1)
    _, scl0, v0, nd0, _, _, bsi0 = prep(r0) if r0 is not None and r0["SCL"].shape == r1["SCL"].shape else (None,) * 7
    V = cort(v1)
    nv = V.sum(-1)
    def est(a, mask, fn):
        x = np.where(mask, cort(a), np.nan)
        with np.errstate(all="ignore"):
            return fn(x)
    med = lambda x: np.nanmedian(x, -1)
    sd = lambda x: np.nanstd(x, -1)
    p10 = lambda x: np.nanpercentile(x, 10, -1)
    p90 = lambda x: np.nanpercentile(x, 90, -1)
    mean = lambda x: np.nanmean(x, -1)
    cols = []
    for k in BANDAS10 + BANDAS20:
        cols += [est(b1[k], V, med), est(b1[k], V, sd)]
    for a in (nd1, bsi1, mndwi1):
        cols += [est(a, V, mean), est(a, V, p10), est(a, V, p90), est(a, V, sd)]
    cols += [est(ndwi1, V, mean)]
    S = cort(scl1)
    frac = lambda m: np.where(nv > 0, (m & V).sum(-1) / np.maximum(nv, 1), np.nan)
    solo = frac((S == 5) & (cort(nd1) < .15))
    agua = frac(S == 6)
    veg = frac(S == 4)
    cols += [solo, agua, veg, frac(S == 5)]
    # textura: variação local do SWIR
    gx = np.abs(np.diff(b1["B11"], axis=1, append=b1["B11"][:, -1:]))
    cols += [est(gx, V, mean)]
    # vizinhança 3 × 3
    def viz(a):
        p = np.pad(np.nan_to_num(a), 1, mode="edge")
        return sum(p[i:i + gh, j:j + gw] for i in range(3) for j in range(3)) / 9
    cols += [viz(solo), viz(agua), viz(np.nan_to_num(cols[12]))]  # col 12 = NDVI médio
    # mudança desde 2019
    if nd0 is not None:
        V0 = cort(v0) & V
        cols += [est(nd1, V0, mean) - est(nd0, V0, mean), est(bsi1, V0, mean) - est(bsi0, V0, mean),
                 np.where(V0.sum(-1) > 0, ((cort(scl0) == 5) & V0).sum(-1) / np.maximum(V0.sum(-1), 1), np.nan) - solo]
    else:
        cols += [np.full((gh, gw), np.nan)] * 3
    X = np.stack(cols, -1).astype("float32")
    ok = nv >= PX * PX * .6
    return X, ok


def radar(cat, r1, gh, gw, ano):
    """Sentinel-1 RTC (radar, enxerga através de nuvens): retroespalhamento VV e VH médios em dB por quadrado.
    Cava, pilha de estéril e solo revolvido têm assinatura de radar diferente da lavoura arada, o que ajuda a separar os dois.
    Se não houver cena ou a leitura falhar, devolve NaN (o modelo aceita valores faltando)."""
    vazio = np.full((gh, gw, 4), np.nan, "float32")
    try:
        import planetary_computer, rasterio
        from rasterio.vrt import WarpedVRT
        from rasterio.enums import Resampling
        from rasterio.warp import transform_bounds
        H, W = gh * PX, gw * PX
        tr = r1["tr"]
        b = transform_bounds(r1["crs"], "EPSG:4326", tr.c, tr.f + tr.e * H, tr.c + tr.a * W, tr.f)
        its = list(cat.search(collections=["sentinel-1-rtc"], bbox=list(b), datetime=f"{ano}-07-01/{ano}-09-30", limit=20).items())
        if not its:
            return vazio
        it = planetary_computer.sign(its[0])
        cam = {}
        for pol in ("vv", "vh"):
            with rasterio.open(it.assets[pol].href) as src, WarpedVRT(src, crs=r1["crs"], transform=tr, width=W, height=H, resampling=Resampling.average, nodata=0) as v:
                a = v.read(1, out_shape=(H, W)).astype("float32")
            a[a <= 0] = np.nan
            with np.errstate(all="ignore"):
                cam[pol] = 10 * np.log10(a)
        cort = lambda a: a.reshape(gh, PX, gw, PX).swapaxes(1, 2).reshape(gh, gw, PX * PX)
        with np.errstate(all="ignore"):
            vv, vh = cort(cam["vv"]), cort(cam["vh"])
            return np.stack([np.nanmean(vv, -1), np.nanmean(vh, -1), np.nanmean(vv - vh, -1), np.nanstd(vv, -1)], -1).astype("float32")
    except Exception as e:
        print("   radar indisponível:", str(e)[:120], flush=True)
        return vazio


def completa(X):
    """Amostras antigas (sem as colunas de radar) ganham colunas vazias, para treinar tudo junto."""
    if X.shape[1] < len(NOMES):
        X = np.concatenate([X, np.full((X.shape[0], len(NOMES) - X.shape[1]), np.nan, "float32")], 1)
    return X


NOMES = [f"{k} {s}" for k in BANDAS10 + BANDAS20 for s in ("mediana", "variação")] + \
        [f"{i} {s}" for i in ("NDVI", "solo exposto (BSI)", "água (MNDWI)") for s in ("média", "p10", "p90", "variação")] + \
        ["NDWI média", "fração solo exposto", "fração água", "fração vegetação", "fração não vegetado", "textura SWIR",
         "vizinhança solo exposto", "vizinhança água", "vizinhança NDVI", "mudança NDVI desde 2019", "mudança BSI desde 2019", "mudança solo exposto desde 2019",
         "radar VV (dB)", "radar VH (dB)", "radar VV−VH", "radar VV variação"]


def centros(r1, gh, gw):
    """Coordenadas (lon, lat) do centro de cada quadrado."""
    from pyproj import Transformer
    ii, jj = np.mgrid[0:gh, 0:gw]
    xs, ys = r1["tr"] * ((jj + .5) * PX, (ii + .5) * PX)
    lon, lat = Transformer.from_crs(r1["crs"], "EPSG:4326", always_xy=True).transform(xs, ys)
    return np.asarray(lon), np.asarray(lat)


# ------------------------------------------------------------------ rótulos
def mapbiomas_url():
    import rasterio
    for u in MAPBIOMAS:
        try:
            with rasterio.open("/vsicurl/" + u) as s:
                print("MapBiomas:", u, s.width, "x", s.height, s.crs, flush=True)
                return u
        except Exception as e:
            print("  sem", u, str(e)[:80], flush=True)
    return None


def mineracao_mapbiomas(url, r1, gh, gw):
    """Fração de pixels de mineração do MapBiomas em cada quadrado (reprojetado para a grade da cena)."""
    import rasterio
    from rasterio.warp import reproject, Resampling, transform_bounds
    H, W = gh * PX, gw * PX
    dst = np.zeros((H, W), dtype="uint8")
    with rasterio.open("/vsicurl/" + url) as s:
        x0, y0 = r1["tr"] * (0, 0)
        x1, y1 = r1["tr"] * (W, H)
        bb = transform_bounds(r1["crs"], s.crs, min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1))
        win = rasterio.windows.from_bounds(*bb, transform=s.transform).round_offsets().round_lengths()
        src = s.read(1, window=win, boundless=True, fill_value=0)
        reproject(src, dst, src_transform=s.window_transform(win), src_crs=s.crs, dst_transform=r1["tr"], dst_crs=r1["crs"], resampling=Resampling.nearest)
    cort = lambda a: a.reshape(gh, PX, gw, PX).swapaxes(1, 2).reshape(gh, gw, PX * PX).mean(-1)
    # usos que deixam solo exposto e confundem com mina: lavouras, cana, pasto, área urbana, outras áreas não vegetadas, praia, afloramento
    confunde = np.isin(dst, [15, 18, 19, 20, 21, 23, 24, 25, 29, 35, 36, 39, 40, 41, 46, 47, 48, 62])
    return cort(dst == MINERACAO), cort(confunde)


def amw_pontos():
    pts = []
    for uf in AMZ:
        p = OUT / f"{uf}.json.gz"
        if p.exists():
            d = json.loads(gzip.decompress(p.read_bytes()))
            pts += [(x[1], x[0], x[4]) for x in d["det"]]
    return np.array([(a, b) for a, b, _ in pts]) if pts else np.zeros((0, 2)), np.array([s == "c" for _, _, s in pts])


# ------------------------------------------------------------------ treino
def processos_semente():
    """Centros de processos: lavra fora da Amazônia (onde há minas) e qualquer fase (contraste)."""
    lavra, outros = [], []
    for arq in sorted(DADOS.glob("??.json.gz")):
        uf = arq.name[:2]
        try:
            fs = json.loads(gzip.decompress(arq.read_bytes()))["features"]
        except Exception:
            continue
        for f in fs:
            g = f.get("geometry")
            if not g:
                continue
            c = g["coordinates"]
            while isinstance(c[0][0], list):
                c = c[0]
            x, y = c[0]
            fase = str(f["properties"].get("fase", "")).upper()
            (lavra if ("LAVRA" in fase and "REQUERIMENTO" not in fase and uf not in AMZ) else outros).append((x, y))
    return lavra, outros


def treinar(n_quad):
    import pystac_client
    from sklearn.ensemble import HistGradientBoostingClassifier
    from sklearn.metrics import roc_auc_score, average_precision_score, precision_score, recall_score
    TREINO.mkdir(parents=True, exist_ok=True)
    arq_am = TREINO / "amostras.npz"
    meta_p = TREINO / "meta.json"
    meta = json.loads(meta_p.read_text()) if meta_p.exists() else {"quadriculas": {}}
    if arq_am.exists():
        z = np.load(arq_am)
        X0, y0, g0 = completa(z["X"].astype("float32")), z["y"], z["g"]
    else:
        X0, y0, g0 = np.zeros((0, len(NOMES)), "float32"), np.zeros(0, "int8"), np.zeros(0, "U5")
    url = mapbiomas_url()
    if not url:
        sys.exit("MapBiomas indisponível: sem rótulos fora da Amazônia, treino adiado")
    amw, amw_conf = amw_pontos()
    from shapely.strtree import STRtree
    from shapely.geometry import Point
    arv = STRtree([Point(a) for a in amw]) if len(amw) else None
    cat = pystac_client.Client.open(STAC)
    a1 = ano_depois()
    rnd = random.Random(int(time.time()) // 86400)
    lavra, outros = processos_semente()
    sementes = [("amw", tuple(amw[i])) for i in rnd.sample(range(len(amw)), min(400, len(amw)))] if len(amw) else []
    sementes += [("lavra", p) for p in rnd.sample(lavra, min(400, len(lavra)))]
    sementes += [("contraste", p) for p in rnd.sample(outros, min(600, len(outros)))]
    rnd.shuffle(sementes)
    cota = {"amw": n_quad * 3 // 10, "lavra": n_quad * 3 // 10, "contraste": n_quad - 2 * (n_quad * 3 // 10)}
    novos = []
    for tipo, (x, y) in sementes:
        if cota[tipo] <= 0:
            continue
        bb = [x - .01, y - .01, x + .01, y + .01]
        try:
            c1 = cena(cat, bb, a1)
        except Exception as e:
            print("busca falhou", e, flush=True)
            continue
        livres = [t for t in c1 if t not in meta["quadriculas"] and t not in [n for n, _ in novos]]
        if not livres:
            continue
        t = livres[0]
        t0 = time.time()
        try:
            r1 = ler(c1[t])
            c0 = cena(cat, c1[t].bbox, 2019, t)
            r0 = ler(c0[t]) if t in c0 else None
            X, ok = atributos(r0, r1)
            gh, gw = ok.shape
            X = np.concatenate([X, radar(cat, r1, gh, gw, a1)], -1)
            lon, lat = centros(r1, gh, gw)
            fm, fc = mineracao_mapbiomas(url, r1, gh, gw)
        except Exception as e:
            print(" ", t, "falhou:", e, flush=True)
            meta["quadriculas"][t] = {"erro": str(e)[:100], "data": dt.date.today().isoformat()}
            continue
        pos_amw = np.zeros((gh, gw), bool)
        perto_amw = np.zeros((gh, gw), bool)
        if arv is not None:
            for i, j in zip(*np.nonzero(ok)):
                q = arv.query(Point(lon[i, j], lat[i, j]).buffer(.01))
                if len(q):
                    perto_amw[i, j] = True
                    d = min(abs(amw[k][0] - lon[i, j]) + abs(amw[k][1] - lat[i, j]) for k in q)
                    if d < .003 and any(amw_conf[k] for k in q):
                        pos_amw[i, j] = True
        pos = ok & ((fm >= .15) | pos_amw)
        neg = ok & (fm == 0) & ~perto_amw
        ip = np.argwhere(pos)
        rs = np.random.default_rng(len(meta["quadriculas"]))
        # negativos difíceis: sem mineração, mas com lavoura/pasto/urbano e solo exposto (o que o modelo confundia)
        dificil = neg & (fc >= .5) & (np.nan_to_num(X[..., 25]) >= .1)
        idif, ifac = np.argwhere(dificil), np.argwhere(neg & ~dificil)
        nd = min(len(idif), max(600, 3 * len(ip)))
        nf_ = min(len(ifac), max(400, 2 * len(ip)))
        idif = idif[rs.choice(len(idif), nd, replace=False)] if len(idif) else idif
        ifac = ifac[rs.choice(len(ifac), nf_, replace=False)] if len(ifac) else ifac
        ineg = np.vstack([a for a in (idif, ifac) if len(a)]) if (len(idif) or len(ifac)) else np.zeros((0, 2), int)
        idx = np.vstack([ip, ineg]) if len(ip) else ineg
        Xn = X[idx[:, 0], idx[:, 1]]
        yn = np.r_[np.ones(len(ip), "int8"), np.zeros(len(ineg), "int8")]
        X0, y0, g0 = np.vstack([X0, Xn]), np.r_[y0, yn], np.r_[g0, np.full(len(yn), t)]
        meta["quadriculas"][t] = {"tipo": tipo, "data": dt.date.today().isoformat(), "cena": r1["data"], "positivos": int(len(ip)), "negativos": int(len(ineg)), "negativos_dificeis": int(nd)}
        novos.append((t, len(ip)))
        cota[tipo] -= 1
        print(f"  {t} ({tipo}): +{len(ip)} mineração, +{len(ineg)} sem mineração ({time.time() - t0:.0f}s)", flush=True)
        if sum(cota.values()) <= 0:
            break
    np.savez_compressed(arq_am, X=X0.astype("float16"), y=y0, g=g0)
    print("amostras:", len(y0), "positivas:", int(y0.sum()), "quadrículas:", len(set(g0)), flush=True)
    # validação por quadrícula
    from sklearn.model_selection import GroupKFold
    X0 = X0.astype("float32")
    prob = np.full(len(y0), np.nan)
    k = min(5, len(set(g0)))
    for tr, te in GroupKFold(k).split(X0, y0, g0):
        if y0[tr].sum() < 10:
            continue
        prob[te] = HistGradientBoostingClassifier(**PAR).fit(X0[tr], y0[tr]).predict_proba(X0[te])[:, 1]
    ok = ~np.isnan(prob)
    met = {}
    if ok.sum() and len(set(y0[ok])) == 2:
        met = {"auc": round(float(roc_auc_score(y0[ok], prob[ok])), 3), "precisao_media": round(float(average_precision_score(y0[ok], prob[ok])), 3)}
        for lim in (.5, .7, .9):
            met[f"precisao_{int(lim * 100)}"] = round(float(precision_score(y0[ok], prob[ok] >= lim, zero_division=0)), 3)
            met[f"revocacao_{int(lim * 100)}"] = round(float(recall_score(y0[ok], prob[ok] >= lim)), 3)
    print("validação:", met, flush=True)
    meta.update({"atualizado": dt.date.today().isoformat(), "mapbiomas": url, "amostras": int(len(y0)), "positivas": int(y0.sum()), "metricas": met})
    meta_p.write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    # resumo público
    pub_p = OUT / "modelo.json"
    pub = json.loads(pub_p.read_text()) if pub_p.exists() else {}
    hoje = dt.date.today().isoformat()
    hist = [h for h in pub.get("historico", []) if h.get("data") != hoje][-103:]
    hist.append({"data": hoje, "amostras": int(len(y0)), "positivas": int(y0.sum()), "quadriculas": len(set(g0)), **{k: met.get(k) for k in ("auc", "precisao_media", "precisao_70", "revocacao_70")}})
    fin = HistGradientBoostingClassifier(**PAR).fit(X0, y0)
    rng = np.random.default_rng(1)
    amostra = rng.choice(len(y0), min(20000, len(y0)), replace=False)
    base = roc_auc_score(y0[amostra], fin.predict_proba(X0[amostra])[:, 1])
    imp = []
    for j, nome in enumerate(NOMES):
        Xp = X0[amostra].copy(); Xp[:, j] = rng.permutation(Xp[:, j])
        imp.append([nome, round(float(base - roc_auc_score(y0[amostra], fin.predict_proba(Xp)[:, 1])), 4)])
    imp.sort(key=lambda x: -x[1])
    pub["publicar"] = False  # versão nova só aparece na ficha depois de aplicada e aprovada na checagem
    pub.update({"nome": "IntegraGeo · detector de mineração em imagens Sentinel-2 e radar Sentinel-1", "versao": "2." + str(len(hist)), "treinado": hoje,
                "algoritmo": "Gradient boosting (scikit-learn) sobre quadrados de 480 m, 50 medidas espectrais, de textura, de vizinhança e de mudança desde 2019",
                "rotulos": "MapBiomas (classe Mineração) em todo o Brasil + detecções confirmadas do Amazon Mining Watch",
                "mapbiomas": url, "validacao": "quadrículas Sentinel-2 inteiras fora do treino (GroupKFold)", "metricas": met,
                "treino": {"amostras": int(len(y0)), "positivas": int(y0.sum()), "quadriculas": len(set(g0)), "novas_hoje": [n for n, _ in novos]},
                "importancia": imp[:15], "historico": hist})
    pub_p.write_text(json.dumps(pub, ensure_ascii=False, indent=1))


# ------------------------------------------------------------------ inferência por estado
def inferir(uf, parte="1/1"):
    pi_, pn_ = (int(x) for x in parte.split("/"))
    import pystac_client
    from pyproj import Transformer
    from shapely.geometry import shape, Point
    from shapely.ops import transform as stransform
    from shapely.strtree import STRtree
    from sklearn.ensemble import HistGradientBoostingClassifier
    z = np.load(TREINO / "amostras.npz")
    X0, y0 = completa(z["X"].astype("float32")), z["y"]
    modelo = HistGradientBoostingClassifier(**PAR).fit(X0, y0)
    print("modelo refeito com", len(y0), "amostras", flush=True)
    fs = json.loads(gzip.decompress((DADOS / f"{uf}.json.gz").read_bytes()))["features"]
    geoms = []
    for f in fs:
        try:
            g = shape(f["geometry"])
            if not g.is_valid:
                g = g.buffer(0)
            if not g.is_empty:
                geoms.append((f["properties"]["p"], g))
        except Exception:
            pass
    arv = STRtree([g for _, g in geoms])
    allb = np.array([g.bounds for _, g in geoms])
    bbox = [float(allb[:, 0].min()), float(allb[:, 1].min()), float(allb[:, 2].max()), float(allb[:, 3].max())]
    cat = pystac_client.Client.open(STAC)
    a1 = ano_depois()
    c1, c0 = cena(cat, bbox, a1), cena(cat, bbox, 2019)
    res, pontos, vistos = {}, [], set()
    tiles = sorted(c1)[pi_ - 1::pn_]  # estado grande: divide as quadrículas em partes que rodam em paralelo
    print("parte", parte, ":", len(tiles), "quadrículas", flush=True)
    for k, t in enumerate(tiles):
        t0 = time.time()
        try:
            r1 = ler(c1[t])
            r0 = ler(c0[t]) if t in c0 else None
            X, ok = atributos(r0, r1)
        except Exception as e:
            print(" ", t, "falhou", e, flush=True)
            continue
        gh, gw = ok.shape
        X = np.concatenate([X, radar(cat, r1, gh, gw, a1)], -1)
        lon, lat = centros(r1, gh, gw)
        idx = np.argwhere(ok)
        if not len(idx):
            continue
        # só quadrados que caem em algum processo ou a até ~1 km
        import shapely
        pts = shapely.points(lon[idx[:, 0], idx[:, 1]], lat[idx[:, 0], idx[:, 1]])
        perto = np.unique(arv.query(shapely.buffer(pts, .01), predicate="intersects")[0])
        # longe de qualquer processo (mais de ~1 km): só guarda o que o detector tem quase certeza (≥90%), como possível lavra sem título
        longe = np.setdiff1d(np.arange(len(idx)), perto)
        if len(longe):
            PL = modelo.predict_proba(X[idx[longe, 0], idx[longe, 1]])[:, 1]
            for a, pv in zip(longe[PL >= .9], PL[PL >= .9]):
                i, j = idx[a]
                ch = (round(float(lat[i, j]) / .004), round(float(lon[i, j]) / .004))
                if ch not in vistos:
                    vistos.add(ch)
                    pontos.append([round(float(lat[i, j]), 5), round(float(lon[i, j]), 5), int(round(pv * 100)), "!"])
        if not len(perto):
            continue
        P = np.zeros(len(idx))
        P[perto] = modelo.predict_proba(X[idx[perto, 0], idx[perto, 1]])[:, 1]
        pi, gi = arv.query(shapely.buffer(pts[perto], .0022), predicate="intersects")
        n_t = 0
        dentro_de = {}
        for a, b in zip(perto[pi], gi):
            n = geoms[b][0]
            dentro_de.setdefault(a, n)
            r = res.setdefault(n, {}).setdefault(t, [0, 0, 0])
            r[0] = max(r[0], int(round(P[a] * 100)))
            r[1] += int(P[a] >= .5)
            r[2] += 1
            n_t += 1
        # quadrados com mineração provável fora de qualquer poligonal: guarda o processo mais próximo (até ~1 km)
        fora = [a for a in perto if P[a] >= .7 and a not in dentro_de]
        if fora:
            pf, gf = arv.query(shapely.buffer(pts[fora], .01), predicate="intersects")
            for a2, b2 in zip(pf, gf):
                a = fora[a2]
                if a in dentro_de:
                    continue
                dentro_de[a] = "~" + geoms[b2][0]
                r = res.setdefault(geoms[b2][0], {}).setdefault(t, [0, 0, 0])
                while len(r) < 4:
                    r.append(0)
                r[3] += 1
        for a in perto:
            if P[a] >= .5:
                i, j = idx[a]
                ch = (round(float(lat[i, j]) / .004), round(float(lon[i, j]) / .004))
                if ch in vistos:
                    continue
                vistos.add(ch)
                pontos.append([round(float(lat[i, j]), 5), round(float(lon[i, j]), 5), int(round(P[a] * 100)), dentro_de.get(a, "")])
        print(f"  {k + 1}/{len(tiles)} {t}: {n_t} quadrados em processos ({time.time() - t0:.0f}s)", flush=True)
    res = {n: max(v.values(), key=lambda r: r[2]) for n, v in res.items()}
    (OUT / "modelo").mkdir(parents=True, exist_ok=True)
    pub = json.loads((OUT / "modelo.json").read_text()) if (OUT / "modelo.json").exists() else {}
    # checagem de sanidade: quadrados ≥90% não podem somar muito mais que a mineração mapeada pelo MapBiomas no estado
    area_ia = sum(1 for p in pontos if p[2] >= 90) * 23.04
    area_mb = None
    try:
        import rasterio
        from rasterio.enums import Resampling
        url = mapbiomas_url()
        with rasterio.open("/vsicurl/" + url) as s_:
            win = rasterio.windows.from_bounds(*bbox, transform=s_.transform).round_offsets().round_lengths()
            fator = 8
            a = s_.read(1, window=win, out_shape=(max(1, int(win.height) // fator), max(1, int(win.width) // fator)), resampling=Resampling.mode)
            area_mb = float((a == MINERACAO).sum()) * (30 * fator) ** 2 / 1e4
    except Exception as e:
        print("sem área do MapBiomas para comparar:", e)
    print(f"{uf}: área ≥90% pelo detector {area_ia:.0f} ha; mineração MapBiomas ~{area_mb or 0:.0f} ha", flush=True)
    dados = {"uf": uf, "area_ia_ha": round(area_ia), "area_mapbiomas_ha": round(area_mb) if area_mb else None, "gerado": dt.date.today().isoformat(), "versao": pub.get("versao"), "ano": a1,
             "campos_proc": ["prob_max_%", "quadrados_com_mineracao", "quadrados_avaliados", "quadrados_fora_do_limite_ate_1km"], "proc": res,
             "campos_pontos": ["lat", "lon", "prob_%", "processo (~ = fora do limite, processo mais próximo; ! = a mais de 1 km de qualquer processo)"], "pontos": pontos}
    nome = f"{uf}.json.gz" if pn_ == 1 else f"{uf}.parte{pi_}.json.gz"
    (OUT / "modelo" / nome).write_bytes(gzip.compress(json.dumps(dados, separators=(",", ":")).encode(), 6, mtime=0))
    print(uf, len(res), "processos avaliados;", sum(1 for v in res.values() if v[1]), "com mineração provável", flush=True)


def juntar(uf):
    """Junta as partes de um estado grande (UF.parteN.json.gz) num só arquivo UF.json.gz."""
    partes = sorted((OUT / "modelo").glob(f"{uf}.parte*.json.gz"))
    if not partes:
        return
    ds = [json.loads(gzip.decompress(a.read_bytes())) for a in partes]
    proc, pontos, vistos = {}, [], set()
    for d in ds:
        for n, r in d["proc"].items():
            if n not in proc or r[2] > proc[n][2]:
                proc[n] = r
        for p_ in d["pontos"]:
            ch = (round(p_[0] / .004), round(p_[1] / .004))
            if ch not in vistos:
                vistos.add(ch)
                pontos.append(p_)
    base = dict(ds[0])
    base.update(proc=proc, pontos=pontos, area_ia_ha=round(sum(1 for p_ in pontos if p_[2] >= 90) * 23.04),
                area_mapbiomas_ha=next((d["area_mapbiomas_ha"] for d in ds if d.get("area_mapbiomas_ha")), None), partes=len(ds))
    (OUT / "modelo" / f"{uf}.json.gz").write_bytes(gzip.compress(json.dumps(base, separators=(",", ":")).encode(), 6, mtime=0))
    for a in partes:
        a.unlink()
    print(uf, "juntado de", len(ds), "partes:", len(proc), "processos", flush=True)


def validar():
    """Só publica o detector na ficha se, estado a estado, a área que ele aponta (≥90%) ficar perto da mineração mapeada pelo MapBiomas."""
    pub_p = OUT / "modelo.json"
    pub = json.loads(pub_p.read_text())
    razoes, por_uf = [], {}
    for arq in sorted((OUT / "modelo").glob("??.json.gz")):
        d = json.loads(gzip.decompress(arq.read_bytes()))
        if d.get("versao") != pub.get("versao"):
            continue
        a, b = d.get("area_ia_ha"), d.get("area_mapbiomas_ha")
        if a is None or not b or b < 200:
            continue
        r = a / b
        razoes.append(r)
        por_uf[d["uf"]] = {"area_ia_ha": a, "area_mapbiomas_ha": b, "razao": round(r, 2)}
    med = float(np.median(razoes)) if razoes else None
    ok = bool(razoes) and len(razoes) >= 8 and med <= 3 and max(razoes) <= 10
    pub["checagem"] = {"data": dt.date.today().isoformat(), "estados": por_uf, "razao_mediana": round(med, 2) if med else None,
                       "regra": "publica se a mediana (área ≥90% pelo detector ÷ mineração do MapBiomas) ≤ 3 e nenhum estado > 10", "aprovado": ok}
    pub["publicar"] = ok
    pub_p.write_text(json.dumps(pub, ensure_ascii=False, indent=1))
    print("checagem:", pub["checagem"])


if __name__ == "__main__":
    if sys.argv[1] == "validar":
        for u in sorted({a.name[:2] for a in (OUT / "modelo").glob("*.parte*.json.gz")}):
            juntar(u)
        validar()
    elif sys.argv[1] == "treinar":
        treinar(int(sys.argv[2]) if len(sys.argv) > 2 else 10)
    else:
        u, _, parte = sys.argv[2].partition(":")
        inferir(u, parte or "1/1")
