"""IntegraGeo Brasil · quanto cada município depende da CFEM.

Para cada município que arrecada CFEM (base de indicadores do site), lê no SICONFI
(Tesouro Nacional, Declaração de Contas Anuais, Anexo I-C) a receita corrente
realizada e a cota-parte da CFEM efetivamente recebida, e calcula a participação.

Fonte: https://apidatalake.tesouro.gov.br/ords/siconfi/tt/dca
Saída: brasil/indicadores/dependencia-cfem.json.gz
"""
import concurrent.futures as cf, datetime as dt, gzip, json, os, re, sys, time, urllib.parse, urllib.request

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'brasil')
IND = os.path.join(RAIZ, 'indicadores')
API = 'https://apidatalake.tesouro.gov.br/ords/siconfi/tt/dca'
COLUNA = 'Receitas Brutas Realizadas'


def municipios():
    """municípios com CFEM arrecadada nos últimos 3 anos: ibge -> (nome, uf)"""
    out = {}
    ano_min = str(dt.date.today().year - 3)
    for arq in sorted(os.listdir(IND)):
        m = re.fullmatch(r'cfem-([A-Z]{2})\.json\.gz', arq)
        if not m or m.group(1) == 'NI':
            continue
        d = json.load(gzip.open(os.path.join(IND, arq)))
        for ano, ibge, nome, v in d.get('mun', []):
            if ano >= ano_min and v and re.fullmatch(r'\d{7}', str(ibge)):
                if nome != '***' or ibge not in out:
                    out[ibge] = (nome if nome != '***' else '', m.group(1))
    return out


def dca(ibge, ano):
    q = urllib.parse.urlencode({'an_exercicio': ano, 'no_anexo': 'DCA-Anexo I-C', 'id_ente': ibge})
    for t in range(4):
        try:
            r = urllib.request.urlopen(urllib.request.Request(API + '?' + q, headers={'User-Agent': 'IntegraGeo'}), timeout=90)
            return json.load(r).get('items', [])
        except Exception as e:
            if t == 3:
                print('falhou', ibge, ano, e, file=sys.stderr)
                return None
            time.sleep(3 * (t + 1))


def ler(ibge):
    ano0 = dt.date.today().year - 1
    for ano in (ano0, ano0 - 1, ano0 - 2):
        it = dca(ibge, ano)
        if not it:
            continue
        rc = cfem = None; pop = 0; nome = ''
        for x in it:
            if x.get('coluna') != COLUNA:
                continue
            pop = x.get('populacao') or pop
            nome = x.get('instituicao') or nome
            c = x.get('cod_conta', '')
            if c == 'RO1.0.0.0.00.0.0':
                rc = x['valor']
            elif c == 'RO1.7.1.2.51.0.0':
                cfem = x['valor']
        if rc:
            return [ibge, ano, round(cfem or 0, 2), round(rc, 2), pop, nome]
    return None


def main():
    mun = municipios()
    print('municípios com CFEM', len(mun))
    linhas = []
    with cf.ThreadPoolExecutor(6) as ex:
        for i, r in enumerate(ex.map(ler, sorted(mun))):
            if r:
                ibge = r[0]; nome, uf = mun[ibge]
                inst = re.sub(r'^Prefeitura Municipal de\s+', '', r[5] or '', flags=re.I)
                inst = re.sub(r'\s+-\s+[A-Z]{2}$', '', inst)
                linhas.append([ibge, nome or inst.upper(), uf, r[1], r[2], r[3], round(100 * r[2] / r[3], 3) if r[3] else 0, r[4]])
            if i % 200 == 0:
                print(i, len(linhas), flush=True)
    linhas.sort(key=lambda x: -x[6])
    out = {'gerado': dt.date.today().isoformat(), 'fonte': API + ' (DCA Anexo I-C, receitas brutas realizadas)',
           'campos': ['ibge', 'municipio', 'uf', 'ano', 'cfem_recebida', 'receita_corrente', 'pct', 'populacao'], 'municipios': linhas}
    with gzip.open(os.path.join(IND, 'dependencia-cfem.json.gz'), 'wt', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('ok', len(linhas), linhas[:10])
    if len(linhas) < 300:
        raise SystemExit('poucos municípios: SICONFI fora do ar?')


if __name__ == '__main__':
    main()
