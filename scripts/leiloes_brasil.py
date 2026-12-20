"""IntegraGeo Brasil · robô dos leilões de áreas da ANM (disponibilidade, SOPLE).

Fontes (dados abertos da ANM, atualizados todo dia):
  https://dadosabertos.anm.gov.br/SOPLE/ResultadoRodadaDisponibilidade.csv
  https://dadosabertos.anm.gov.br/SOPLE/ResultadoAvaliacaoSocial.csv
  https://dadosabertos.anm.gov.br/SOPLE/EstoqueAreas.csv

Gera brasil/leiloes/leiloes.json.gz com as rodadas, cada área ofertada e o estoque
de áreas aptas para disponibilidade, por estado.

Privacidade: o vencedor pessoa física aparece como "Pessoa física"; CPF e CNPJ
(que a ANM já publica mascarados) não são guardados.
"""
import csv, datetime as dt, gzip, io, json, os, re, statistics, sys, time, urllib.request, collections

BASE = 'https://dadosabertos.anm.gov.br/SOPLE/'
RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'brasil')
SAIDA = os.path.join(RAIZ, 'leiloes')
UFS = {'Acre': 'AC', 'Alagoas': 'AL', 'Amapá': 'AP', 'Amazonas': 'AM', 'Bahia': 'BA', 'Ceará': 'CE', 'Distrito Federal': 'DF',
       'Espírito Santo': 'ES', 'Goiás': 'GO', 'Maranhão': 'MA', 'Mato Grosso': 'MT', 'Mato Grosso do Sul': 'MS', 'Minas Gerais': 'MG',
       'Pará': 'PA', 'Paraíba': 'PB', 'Paraná': 'PR', 'Pernambuco': 'PE', 'Piauí': 'PI', 'Rio de Janeiro': 'RJ',
       'Rio Grande do Norte': 'RN', 'Rio Grande do Sul': 'RS', 'Rondônia': 'RO', 'Roraima': 'RR', 'Santa Catarina': 'SC',
       'São Paulo': 'SP', 'Sergipe': 'SE', 'Tocantins': 'TO'}


def baixar(nome):
    for t in range(4):
        try:
            req = urllib.request.Request(BASE + nome, headers={'User-Agent': 'Mozilla/5.0 IntegraGeo'})
            b = urllib.request.urlopen(req, timeout=300).read()
            try:
                txt = b.decode('utf-8-sig')
            except UnicodeDecodeError:
                txt = b.decode('cp1252')
            return list(csv.DictReader(io.StringIO(txt), delimiter=';'))
        except Exception as e:
            print('falha', nome, e, file=sys.stderr); time.sleep(20 * (t + 1))
    raise SystemExit('SOPLE indisponível: ' + nome)


def num(s):
    try:
        return float(str(s).replace('.', '').replace(',', '.')) if s not in (None, '') else 0.0
    except ValueError:
        return 0.0


def canon(p):
    m = re.match(r'^\s*(\d{1,6})/(\d{4})\s*$', p or '')
    return m.group(1).zfill(6)[:3] + '.' + m.group(1).zfill(6)[3:] + '/' + m.group(2) if m else (p or '').strip()


def vencedor(nome, doc):
    nome = (nome or '').strip()
    if not nome:
        return ''
    if re.match(r'^\d{2}\.?\d{3}\.?\d{3}', nome):  # MEI: nome da pessoa precedido da raiz do CNPJ
        return 'Pessoa física (MEI)'
    return nome if '/' in (doc or '') else 'Pessoa física'


def area_sigmine():
    out = {}
    d = os.path.join(RAIZ, 'dados')
    for arq in os.listdir(d):
        if re.fullmatch(r'[A-Z]{2}\.json\.gz', arq):
            for f in json.load(gzip.open(os.path.join(d, arq)))['features']:
                out.setdefault(f['properties']['p'], f['properties'].get('area') or 0)
    return out


def escala(linhas, chave_area, sig):
    """A ANM publica AreaPoligonal às vezes em centésimos de hectare. Descobre pelo SIGMINE."""
    r = [num(x[chave_area]) / sig[canon(x['ProcessoMinerario'])] for x in linhas
         if sig.get(canon(x['ProcessoMinerario'])) and num(x[chave_area])]
    if len(r) < 20:
        return 1.0
    m = statistics.median(r)
    return 100.0 if 50 < m < 200 else 1.0


def main():
    os.makedirs(SAIDA, exist_ok=True)
    sig = area_sigmine()
    rod = baixar('ResultadoRodadaDisponibilidade.csv')
    soc = baixar('ResultadoAvaliacaoSocial.csv')
    est = baixar('EstoqueAreas.csv')
    e1, e2 = escala(rod, 'AreaPoligonal', sig), escala(soc, 'AreaPoligonal', sig)
    print('escala de área: rodadas', e1, 'avaliação social', e2)

    areas = []
    for x, e, tipo in [(x, e1, 'r') for x in rod] + [(x, e2, 's') for x in soc]:
        areas.append([int(x['Rodada'] or 0), int(x['NumeroArea'] or 0), canon(x['ProcessoMinerario']), x['Situacao'].strip(),
                      ('Avaliação social · ' if tipo == 's' else '') + x['Modalidade'].strip(), x['RegimeDisponibilidade'].strip(),
                      x['Municipio'].strip().title(), UFS.get(x['UnidadeFederacao'].strip(), x['UnidadeFederacao'].strip()),
                      round(num(x['AreaPoligonal']) / e, 2), round(num(x.get('ValorLanceVencedorReais', '0')), 2),
                      vencedor(x['NomeVencedor'], x['CpfCnpjVencedor'])])

    rodadas = collections.OrderedDict()
    for a in sorted(areas):
        r = rodadas.setdefault(a[0], {'rodada': a[0], 'areas': set(), 'sit': collections.Counter(), 'lances': 0.0, 'maior': 0.0, 'ufs': collections.Counter()})
        r['areas'].add((a[1], a[2])); r['sit'][a[3]] += 1; r['lances'] += a[9]; r['maior'] = max(r['maior'], a[9]); r['ufs'][a[7]] += 1
    rlist = [{'rodada': k, 'areas': len(v['areas']), 'situacao': dict(v['sit']), 'lances': round(v['lances'], 2), 'maior': v['maior'],
              'ufs': dict(v['ufs'])} for k, v in rodadas.items()]

    estoque = collections.defaultdict(collections.Counter)
    edital = collections.defaultdict(collections.Counter)
    for x in est:
        uf = UFS.get(x['UnidadeFederacao'].strip(), x['UnidadeFederacao'].strip())
        estoque[uf][x['SituacaoEstoque'].strip()] += 1
        if x['UltimaSituacaoEdital'].strip():
            edital[uf][x['UltimaSituacaoEdital'].strip()] += 1

    out = {'gerado': dt.date.today().isoformat(), 'fonte': BASE,
           'campos': ['rodada', 'area', 'processo', 'situacao', 'modalidade', 'regime', 'municipio', 'uf', 'area_ha', 'lance', 'vencedor'],
           'rodadas': rlist, 'areas': areas, 'estoque': {k: dict(v) for k, v in estoque.items()},
           'edital': {k: dict(v) for k, v in edital.items()}}
    with gzip.open(os.path.join(SAIDA, 'leiloes.json.gz'), 'wt', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('rodadas', [(r['rodada'], r['areas'], r['situacao']) for r in rlist])
    print('areas', len(areas), 'estoque', sum(sum(v.values()) for v in estoque.values()))


if __name__ == '__main__':
    main()
