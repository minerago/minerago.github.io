"""Auditoria dos números do IntegraGeo Brasil contra as fontes oficiais (só leitura; imprime um relatório).
Roda no GitHub Actions, que tem acesso à internet. Não altera dados publicados."""
import gzip, json, random, re, sys, collections, time
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parents[1] / 'brasil'
ANM = 'https://geo.anm.gov.br/arcgis/rest/services/'
S = requests.Session(); S.headers['User-Agent'] = 'IntegraGeo-auditoria/1.0'
random.seed(42)
out = {}

def L(p):
    b = (ROOT / p).read_bytes()
    return json.loads(gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b)

def q(url, **params):
    params.setdefault('f', 'json')
    for i in range(3):
        try:
            r = S.post(url, data=params, timeout=120); j = r.json()
            if 'error' in j: raise RuntimeError(j['error'])
            return j
        except Exception as e:
            err = e; time.sleep(3)
    raise err

dig = lambda s: re.sub(r'\D', '', str(s or ''))
def canon(p):
    d = dig(p)
    return d[:-4].zfill(6)[:3] + '.' + d[:-4].zfill(6)[3:] + '/' + d[-4:] if len(d) >= 5 else str(p)

man = L('dados/manifest.json')
ufs = sorted(man['ufs'])

# ---------- A. SIGMINE: serviço da ANM × nossos arquivos ----------
info = q(ANM + 'SIGMINE/dados_anm/MapServer')
lay = next((l for l in info['layers'] if re.search(r'processo', l['name'], re.I)), info['layers'][0])
LURL = ANM + 'SIGMINE/dados_anm/MapServer/' + str(lay['id'])
meta = q(LURL); campos = [f['name'] for f in meta['fields']]
print('Camada de processos da ANM:', lay['name'], campos, flush=True)
fUF = next(c for c in campos if c.upper() == 'UF'); fA = next(c for c in campos if 'AREA' in c.upper())
fP = next(c for c in campos if c.upper() == 'PROCESSO'); fF = next(c for c in campos if c.upper() == 'FASE')
fN = next(c for c in campos if c.upper() == 'NOME'); fS = next(c for c in campos if c.upper() == 'SUBS')
st = q(LURL + '/query', where='1=1', groupByFieldsForStatistics=fUF,
       outStatistics=json.dumps([{'statisticType': 'count', 'onStatisticField': fP, 'outStatisticFieldName': 'n'},
                                 {'statisticType': 'sum', 'onStatisticField': fA, 'outStatisticFieldName': 'a'}]))
srv = {f['attributes'][fUF]: (f['attributes']['n'], f['attributes']['a'] or 0) for f in st['features']}
idx = L('dados/indice.json.gz')
nos = collections.Counter(); area = collections.Counter(); props = {}
for uf in ufs:
    for f in L('dados/' + uf + '.json.gz')['features']:
        p = f['properties']
        if p['p'] in props: continue
        props[p['p']] = p
        u0 = (p.get('uf') or [uf])[0]
        nos[u0] += 1; area[u0] += p.get('area') or 0
linhas = []
for uf in sorted(set(srv) | set(nos)):
    n1, a1 = srv.get(uf, (0, 0)); n2, a2 = nos.get(uf, 0), area.get(uf, 0)
    linhas.append([uf, n1, n2, n2 - n1, round(a1), round(a2), round((a2 - a1) / a1 * 100, 2) if a1 else None])
out['sigmine_por_uf'] = linhas
print('\nUF | ANM processos | IntegraGeo | dif | ANM ha | IntegraGeo ha | dif %')
for l in linhas: print(' | '.join(map(str, l)))
print('Totais ANM', sum(v[0] for v in srv.values()), 'IntegraGeo', len(props), flush=True)

# amostra de processos: fase, titular, substância e área
amostra = random.sample(sorted(props), 600); dif = collections.Counter(); exemplos = collections.defaultdict(list)
for i in range(0, len(amostra), 60):
    bloco = amostra[i:i + 60]
    nums = [dig(p) for p in bloco]
    # o campo PROCESSO da ANM é texto "NNNNNN/AAAA" (sem ponto)
    alvo = ["'" + n[:-4].zfill(6) + '/' + n[-4:] + "'" for n in nums]
    j = q(LURL + '/query', where=fP + ' IN (' + ','.join(alvo) + ')', outFields=','.join([fP, fF, fN, fS, fA, fUF]), returnGeometry='false')
    vis = {}
    for f in j['features']:
        a = f['attributes']; vis.setdefault(canon(a[fP]), []).append(a)
    for p in bloco:
        o = props[p]; r = vis.get(p)
        if not r: dif['nao_achado_no_servico'] += 1; exemplos['nao_achado'].append(p); continue
        a = r[0]; ar = sum((x[fA] or 0) for x in r)
        if str(a[fF]).strip().upper() != str(o['fase']).strip().upper(): dif['fase'] += 1; exemplos['fase'].append([p, a[fF], o['fase']])
        if str(a[fN]).strip().upper() != re.sub(r'\s+', ' ', str(o['tit'])).strip().upper(): dif['titular'] += 1; exemplos['titular'].append([p, a[fN], o['tit']])
        if str(a[fS]).strip().upper() != str(o['subs']).strip().upper(): dif['substancia'] += 1; exemplos['substancia'].append([p, a[fS], o['subs']])
        if ar and abs((o.get('area') or 0) - ar) / ar > .01: dif['area>1%'] += 1; exemplos['area'].append([p, ar, o.get('area')])
out['amostra'] = {'n': len(amostra), 'diferencas': dif, 'exemplos': {k: v[:8] for k, v in exemplos.items()}}
print('\nAmostra de 600 processos:', dict(dif)); [print(k, v[:8]) for k, v in exemplos.items()]

# ---------- B. CFEM: até quando vai o arquivo da ANM ----------
cf = 'https://dadosabertos.anm.gov.br/CFEM/CFEM_Arrecadacao_2022_2026.csv'
try:
    h = S.head(cf, timeout=60, allow_redirects=True); tam = int(h.headers.get('Content-Length') or 0)
    print('\nCFEM arquivo:', h.status_code, h.headers.get('Last-Modified'), tam)
    r = S.get(cf, headers={'Range': 'bytes=0-4000'}, timeout=60); cab = r.content.decode('latin1').splitlines()[0]
    r = S.get(cf, headers={'Range': f'bytes={max(0, tam - 3_000_000)}-'}, timeout=180); tail = r.content.decode('latin1', 'ignore').splitlines()[1:]
    delim = ';' if cab.count(';') > cab.count(',') else ','
    cols = [c.strip('"\ufeff ') for c in cab.split(delim)]
    ia = next(i for i, c in enumerate(cols) if c.lower() == 'ano'); im = next(i for i, c in enumerate(cols) if c.lower() in ('mês', 'mes'))
    meses = collections.Counter()
    for ln in tail:
        c = [x.strip('" ') for x in ln.split(delim)]
        if len(c) > max(ia, im): meses[(c[ia], c[im])] += 1
    print('Colunas:', cols); print('Ano/mês no fim do arquivo:', sorted(meses.items())[-10:])
    out['cfem_fim_arquivo'] = sorted(meses.items())[-10:]; out['cfem_last_modified'] = h.headers.get('Last-Modified')
except Exception as e:
    print('CFEM: falhou', e)
# nosso total mensal
tot = collections.Counter()
for uf in ufs:
    try:
        for a, m, v in L('indicadores/cfem-' + uf + '.json.gz')['mes']: tot[(a, m)] += v
    except Exception: pass
print('IntegraGeo CFEM mensal (R$ mi):', [(k, round(v / 1e8, 1)) for k, v in sorted(tot.items()) if k[0] >= '2025'])

# ---------- C. Sobreposição com terra indígena: conferência por geometria ----------
sob = L('ambiental/sobreposicoes.json.gz'); areas = sob['areas']
ti_ids = {i for i, a in enumerate(areas) if a[0] == 'ti'}
com_ti = [p for p, l in sob['proc'].items() if any(i in ti_ids for i, _ in l)]
sem = [p for p in props if p not in sob['proc']]
TI = ANM + 'SIGMINE/sociedade_cultura/MapServer/2/query'
geo = {}
def geom(p):
    o = props.get(p); uf = (o.get('uf') or [None])[0] if o else None
    if not uf: return None
    if uf not in geo: geo[uf] = {f['properties']['p']: f['geometry'] for f in L('dados/' + uf + '.json.gz')['features']}
    return geo[uf].get(p)
def toca_ti(p):
    g = geom(p)
    if not g: return None
    rings = g['coordinates'] if g['type'] == 'Polygon' else [r for pol in g['coordinates'] for r in pol]
    j = q(TI, geometry=json.dumps({'rings': rings, 'spatialReference': {'wkid': 4326}}), geometryType='esriGeometryPolygon',
          inSR='4326', spatialRel='esriSpatialRelIntersects', returnCountOnly='true')
    return j.get('count', 0) > 0
ok = collections.Counter(); ex = []
for p in random.sample(com_ti, min(40, len(com_ti))):
    r = toca_ti(p); ok['marcado_TI_e_ANM_confirma' if r else 'marcado_TI_mas_ANM_nao'] += 1
    if r is False: ex.append(p)
for p in random.sample(sem, 60):
    r = toca_ti(p); ok['sem_marca_e_ANM_confirma' if r is False else 'sem_marca_mas_ANM_acha_TI'] += 1
    if r: ex.append(p)
print('\nTerra indígena (amostra):', dict(ok), ex[:10]); out['ti'] = {'res': ok, 'exemplos': ex[:10]}

Path('auditoria.json').write_text(json.dumps(out, ensure_ascii=False, default=str, indent=1))
