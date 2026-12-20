"""IntegraGeo Brasil · pesquisa mineral e dívida ativa na ANM.

Fontes (dados abertos da ANM):
  DIPEM/InvestimentoPesquisaMineralMunicipio.csv  investimento declarado nos relatórios de pesquisa
  SCM/Relatorio_de_Pesquisa_Aprovado.csv          relatórios finais de pesquisa aprovados
  SDA/Procuradoria_DividaAtiva.csv                dívida ativa (só empresas: CNPJ visível)

Saídas:
  brasil/indicadores/pesquisa.json.gz        séries de investimento por ano, UF, substância, etapa e município
  brasil/empresas/divida-ativa-anm.json.gz   por CNPJ de empresa: total em aberto e número de inscrições

A ANM não publica em dados abertos o volume das reservas declaradas (fica no Anuário
Mineral, em PDF); por isso o site mostra investimento em pesquisa e relatórios aprovados.
Privacidade: pessoas físicas (CPF mascarado) ficam fora da dívida ativa.
"""
import collections, csv, datetime as dt, gzip, io, json, os, re, sys, time, urllib.request

BASE = 'https://dadosabertos.anm.gov.br/'
RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'brasil')
ETAPAS = {'ValorAnaliseFisica': 'Análises físicas', 'ValorAnaliseQuimica': 'Análises químicas', 'ValorEnsaioBeneficiamento': 'Ensaios de beneficiamento',
          'ValorGaleriaShaft': 'Galerias e shafts', 'ValorGeologia': 'Geologia', 'ValorInfraestrutura': 'Infraestrutura', 'ValorOutro': 'Outros',
          'ValorProspeccaoGeofisica': 'Geofísica', 'ValorProspeccaoGeoquimica': 'Geoquímica', 'ValorSondagem': 'Sondagem',
          'ValorTopografiaCartografiaDesenho': 'Topografia e cartografia', 'ValorTrincheiraPoco': 'Trincheiras e poços'}


def baixar(nome, sep=';'):
    for t in range(4):
        try:
            b = urllib.request.urlopen(urllib.request.Request(BASE + nome, headers={'User-Agent': 'Mozilla/5.0 IntegraGeo'}), timeout=300).read()
            try:
                txt = b.decode('utf-8-sig')
            except UnicodeDecodeError:
                txt = b.decode('cp1252')
            return list(csv.DictReader(io.StringIO(txt), delimiter=sep))
        except Exception as e:
            print('falha', nome, e, file=sys.stderr); time.sleep(20 * (t + 1))
    raise SystemExit('indisponível: ' + nome)


def num(s):
    s = (s or '').strip()
    if not s:
        return 0.0
    try:
        return float(s.replace('.', '').replace(',', '.')) if ',' in s else float(s)
    except ValueError:
        return 0.0


def main():
    # investimento em pesquisa
    inv = baixar('DIPEM/InvestimentoPesquisaMineralMunicipio.csv')
    ano_uf = collections.Counter(); ano_sub = collections.Counter(); ano_et = collections.Counter(); mun = collections.Counter(); nac = collections.Counter()
    nomes = {}
    LIMITE = 1e9  # nenhuma linha (município × substância × ano) chega a R$ 1 bi: acima disso é erro de digitação
    descartadas = []
    for x in inv:
        a = (x.get('Ano') or '').strip()
        if not a.isdigit():
            continue
        vals = {k: num(x.get(k)) for k in ETAPAS}
        if sum(vals.values()) > LIMITE:
            descartadas.append([a, x.get('UF'), x.get('Municipio'), x.get('Substancia'), round(sum(vals.values()))]); continue
        tot = 0.0
        for k, et in ETAPAS.items():
            v = vals[k]; tot += v
            if v:
                ano_et[(a, et, x.get('UF', '-').strip())] += v
        uf = x.get('UF', '-').strip(); sub = x.get('Substancia', '-').strip()
        nac[a] += tot; ano_uf[(a, uf)] += tot; ano_sub[(a, sub, uf)] += tot
        cod = (x.get('CodigoMunicipio') or '').strip()
        if cod.isdigit():
            mun[(a, cod, uf)] += tot; nomes[cod] = x.get('Municipio', '').strip()
    r2 = lambda v: round(v, 2)
    rfp = baixar('SCM/Relatorio_de_Pesquisa_Aprovado.csv', ',')
    rfp_uf = collections.Counter(); rfp_sub = collections.Counter()
    for x in rfp:
        m = re.search(r'/\s*([A-Z]{2})\s*$', x.get('Superintendência', '') or '')
        uf = m.group(1) if m else (re.search(r'-\s*([A-Z]{2})\s*$', x.get('Municipio(s)', '') or '') or [None, '-'])[1]
        subs = (x.get('Substância(s)') or '').split(',')[0].strip() or '-'
        rfp_uf[uf] += 1; rfp_sub[(subs, uf)] += 1
    out = {'gerado': dt.date.today().isoformat(), 'fontes': [BASE + 'DIPEM/', BASE + 'SCM/Relatorio_de_Pesquisa_Aprovado.csv'],
           'nac': sorted([a, r2(v)] for a, v in nac.items()),
           'uf': sorted([a, u, r2(v)] for (a, u), v in ano_uf.items() if v),
           'sub': sorted([a, s, u, r2(v)] for (a, s, u), v in ano_sub.items() if v),
           'etapa': sorted([a, e, u, r2(v)] for (a, e, u), v in ano_et.items() if v),
           'mun': sorted([a, c, nomes.get(c, ''), u, r2(v)] for (a, c, u), v in mun.items() if v),
           'descartadas': descartadas,
           'rfp_aprovados': {'total': len(rfp), 'uf': dict(rfp_uf), 'sub': [[s, u, n] for (s, u), n in rfp_sub.most_common()]}}
    with gzip.open(os.path.join(RAIZ, 'indicadores', 'pesquisa.json.gz'), 'wt', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('investimento por ano', out['nac'][-8:], 'rfp', len(rfp), 'descartadas', descartadas)

    # dívida ativa: só CNPJ (empresas)
    da = baixar('SDA/Procuradoria_DividaAtiva.csv')
    emp = {}
    for x in da:
        doc = re.sub(r'\D', '', x.get('CPF_CNPJ', '') or '')
        if len(doc) != 14 or '*' in (x.get('CPF_CNPJ') or ''):
            continue
        aberto = 'aberto' in (x.get('StatusDivida') or '').lower()
        e = emp.setdefault(doc, {'n': (x.get('Interessado') or '').strip(), 't': 0.0, 'q': 0, 'qt': 0, 'r': collections.Counter()})
        e['qt'] += 1
        if aberto:
            e['t'] += num(x.get('ValorAtualizado')); e['q'] += 1; e['r'][(x.get('Receita') or '').strip()] += 1
    saida = {doc: [e['n'], round(e['t'], 2), e['q'], e['qt'], [k for k, _ in e['r'].most_common(3)]] for doc, e in emp.items()}
    os.makedirs(os.path.join(RAIZ, 'empresas'), exist_ok=True)
    with gzip.open(os.path.join(RAIZ, 'empresas', 'divida-ativa-anm.json.gz'), 'wt', encoding='utf-8') as f:
        json.dump({'gerado': dt.date.today().isoformat(), 'fonte': BASE + 'SDA/Procuradoria_DividaAtiva.csv',
                   'campos': ['nome', 'valor_em_aberto', 'inscricoes_em_aberto', 'inscricoes_total', 'receitas'], 'cnpj': saida},
                  f, ensure_ascii=False, separators=(',', ':'))
    print('empresas na dívida ativa', len(saida))


if __name__ == '__main__':
    main()
