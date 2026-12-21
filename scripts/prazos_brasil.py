"""IntegraGeo Brasil · robô de prazos, linha do tempo e histórico de titulares.

Fonte: microdados do Cadastro Mineiro (SCM) da ANM, dados abertos.
  https://dadosabertos.anm.gov.br/SCM/microdados/microdados-scm.zip

Gera em brasil/prazos/:
  manifest.json          data da base e contagens
  eventos.json.gz        dicionário id -> descrição do evento
  UF.json.gz             por processo: vencimento do alvará, pendências, sinais,
                         últimos eventos e histórico de titulares
  resumo.json.gz         listas nacionais de prazos (próximos 90 dias) e de sinais
                         de que a área pode voltar à disponibilidade (leilão)

Privacidade: não guarda CPF, observações livres dos eventos (podem ter nomes de
pessoas) nem nomes de pessoas físicas; titular pessoa física aparece como
"Pessoa física".
"""
import csv, datetime as dt, gzip, io, json, os, re, sys, urllib.request, zipfile, collections, time

URL = 'https://dadosabertos.anm.gov.br/SCM/microdados/microdados-scm.zip'
RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'brasil')
DADOS = os.path.join(RAIZ, 'dados')
SAIDA = os.path.join(RAIZ, 'prazos')
HOJE = dt.date.today()
JANELA = 90           # dias à frente
ATRAS = 60            # dias vencidos ainda listados como prazo
N_EVENTOS = 15        # eventos guardados por processo


def baixar():
    for t in range(4):
        try:
            req = urllib.request.Request(URL, headers={'User-Agent': 'Mozilla/5.0 IntegraGeo'})
            with urllib.request.urlopen(req, timeout=900) as r:
                return r.read(), r.headers.get('Last-Modified', '')
        except Exception as e:
            print('falha ao baixar', e, file=sys.stderr); time.sleep(30 * (t + 1))
    raise SystemExit('microdados indisponíveis')


def abrir(z, nome):
    with z.open(nome) as f:
        amostra = f.read(2_000_000)
    try:
        amostra.decode('utf-8'); enc = 'utf-8-sig'
    except UnicodeDecodeError:
        enc = 'cp1252'
    f = z.open(nome)
    t = io.TextIOWrapper(f, encoding=enc, errors='replace', newline='')
    r = csv.reader(t, delimiter=';')
    h = next(r)
    return h, r


def linhas(z, nome):
    h, r = abrir(z, nome)
    for x in r:
        yield dict(zip(h, x))


def dnum(s):
    s = (s or '')[:10]
    if len(s) < 10 or not s[:4].isdigit():
        return 0
    return int(s[:4] + s[5:7] + s[8:10])


def dstr(n):
    n = str(n); return n[:4] + '-' + n[4:6] + '-' + n[6:8]


def ddate(n):
    n = str(n); return dt.date(int(n[:4]), int(n[4:6]), int(n[6:8]))


def mais(n, dias):
    return int((ddate(n) + dt.timedelta(days=dias)).strftime('%Y%m%d'))


def processos_sigmine():
    """processo -> (uf principal, fase)"""
    out = {}
    for arq in sorted(os.listdir(DADOS)):
        if not re.fullmatch(r'[A-Z]{2}\.json\.gz', arq):
            continue
        uf = arq[:2]
        d = json.load(gzip.open(os.path.join(DADOS, arq)))
        for f in d['features']:
            p = f['properties']
            if p['p'] not in out:
                out[p['p']] = ((p.get('uf') or [uf])[0], (p.get('fase') or '').upper(),
                               [p.get('subs') or '', p.get('tit') or '', round(p.get('area') or 0, 1), (p.get('mun') or [''])[0]])
    return out


def classificar(desc):
    d = desc.upper()
    c = set()
    if 'EXIGÊNCIA' in d and 'PUBL' in d and not any(x in d for x in ('PRORROGAÇÃO', 'CUMPRIMENTO', 'INDEFERI', 'NEGADA', 'CONCEDIDA')):
        c.add('exig')
    if 'CUMPRIMENTO EXIGÊNCIA' in d and 'PROTOC' in d or ('PRORROGAÇÃO PRAZO EXIGÊNCIA' in d and 'PROTOC' in d):
        c.add('exig_resp')
    if ('ALVARÁ DE PESQUISA' in d or 'PRORROGAÇÃO PRAZO ALVARÁ-0' in d or 'ALVARÁ PESQUISA PROVENIENTE' in d) and 'PUBL' in d and 'NULO' not in d:
        c.add('alv')
    if 'RELATÓRIO FINAL PESQUISA' in d and 'PROTOC' in d or 'RELATÓRIO PESQU PROVENIENTE' in d:
        c.add('rfp')
    if 'PRORROGAÇÃO PRAZO ALVARÁ-SOLICITAÇÃO' in d:
        c.add('alv_prorrog')
    if 'RELATÓRIO PESQUISA APROVADO' in d and 'PUBL' in d:
        c.add('rfp_ok')
    if 'NÃO APROVADO' in d and 'RELATÓRIO PESQUISA' in d:
        c.add('rfp_nao')
    if ('REQUERIMENTO LAVRA PROTOC' in d) or ('PRORROGAÇÃO PRAZO REQUERIMENTO LAVRA' in d):
        c.add('req_lav')
    if 'TAH' in d and ('NOTIFICAÇÃO' in d or 'COBRANÇA' in d):
        c.add('tah_deb')
    if 'TAH' in d and ('PAGAMENTO EFETUADO' in d or 'QUITADO' in d) and 'MULTA' not in d:
        c.add('tah_ok')
    if 'APTA PARA DISPONIBILIDADE' in d or 'LIBERADA PARA EDITAL' in d:
        c.add('disp')
    if 'PORTARIA CONCESSÃO DE LAVRA' in d and 'PUBL' in d:
        c.add('portaria')
    if 'PUBL' in d:
        c.add('dou')
    return c


def prazo_exig(desc, obs):
    m = re.search(r'PRAZO\s*(?:DE\s*)?(\d{2,3})\s*DIAS', (desc + ' ' + (obs or '')).upper())
    if m and 10 <= int(m.group(1)) <= 365:
        return int(m.group(1)), True
    return 60, False


def main():
    os.makedirs(SAIDA, exist_ok=True)
    proc = processos_sigmine()
    print('processos SIGMINE', len(proc))
    b, lm = baixar()
    z = zipfile.ZipFile(io.BytesIO(b))
    del b

    evdesc = {int(r['IDEvento']): r['DSEvento'].strip() for r in linhas(z, 'Evento.txt') if r['IDEvento'].isdigit()}
    classe = {k: classificar(v) for k, v in evdesc.items()}

    # alvará de pesquisa mais recente
    alv = {}
    for r in linhas(z, 'ProcessoTitulo.txt'):
        p = r['DSProcesso']
        if p in proc and r['IDTipoDocumentoLegal'] == '1':
            pub, ven = dnum(r['DTPublicacao']), dnum(r['DTVencimento'])
            if pub and (p not in alv or pub >= alv[p][0]):
                alv[p] = (pub, ven)
    print('alvarás', len(alv))

    # titulares (pessoa jurídica com nome; pessoa física sem nome)
    pessoas_pj = {}
    for r in linhas(z, 'Pessoa.txt'):
        if r['TPPessoa'] == 'J':
            nome = r['NMPessoa'].strip()
            # MEI: nome de pessoa física precedido da raiz do CNPJ
            pessoas_pj[r['IDPessoa']] = 'Pessoa física (MEI)' if re.match(r'^\d{2}\.?\d{3}\.?\d{3}', nome) else nome
    tit = collections.defaultdict(list)
    for r in linhas(z, 'ProcessoPessoa.txt'):
        p = r['DSProcesso']
        if p in proc and r['IDTipoRelacao'] in ('1', '2'):
            nome = pessoas_pj.get(r['IDPessoa']) or 'Pessoa física'
            tit[p].append([dnum(r['DTInicioVigencia']), dnum(r['DTFimVigencia']), nome, 'A' if r['IDTipoRelacao'] == '2' else 'T'])
    del pessoas_pj
    print('com titulares', len(tit))

    # eventos
    ev = collections.defaultdict(list)
    exig_prazo = {}  # (p, data, id) -> (dias, informado)
    n = 0
    h, rd = abrir(z, 'ProcessoEvento.txt')
    ip, ie, idt, iob = h.index('DSProcesso'), h.index('IDEvento'), h.index('DTEvento'), h.index('OBEvento')
    for x in rd:
        n += 1
        try:
            p = x[ip]
        except IndexError:
            continue
        if p not in proc:
            continue
        try:
            e = int(x[ie]); d = dnum(x[idt])
        except (ValueError, IndexError):
            continue
        if not d:
            continue
        ev[p].append((d, e))
        if 'exig' in classe.get(e, ()):
            exig_prazo[(p, d, e)] = prazo_exig(evdesc.get(e, ''), x[iob] if len(x) > iob else '')
    print('linhas de eventos', n, 'processos com eventos', len(ev))

    hoje = int(HOJE.strftime('%Y%m%d'))
    fim = mais(hoje, JANELA)
    inicio_venc = mais(hoje, -ATRAS)
    porUF = collections.defaultdict(dict)
    prazos, sinais = [], []
    usados = set()

    for p, (uf, fase, info) in proc.items():
        lst = sorted(ev.get(p, []))
        pend, sin = [], []
        a = alv.get(p)
        ult = {}
        for d, e in lst:
            for c in classe.get(e, ()):
                ult[c] = d
        # exigência aberta: última exigência sem resposta depois
        aberta = None
        for d, e in lst:
            cs = classe.get(e, ())
            if 'exig' in cs:
                aberta = (d, e)
            elif 'exig_resp' in cs and aberta and d >= aberta[0]:
                aberta = None
        if aberta and aberta[0] >= mais(hoje, -730):
            dias, inf = exig_prazo.get((p, aberta[0], aberta[1]), (60, False))
            v = mais(aberta[0], dias)
            pend.append(['exig', v, aberta[0], int(inf)])
        # alvará de pesquisa
        if a and a[1] and 'AUTORIZAÇÃO DE PESQUISA' in fase:
            pub, ven = a
            rfp = ult.get('rfp', 0) >= pub
            prorrog = ult.get('alv_prorrog', 0) >= pub
            if not rfp:
                st = 'prorrogacao' if prorrog else ''
                pend.append(['alv', ven, pub, st])
                if ven < hoje and not prorrog and ven >= mais(hoje, -3 * 365):
                    sin.append(['alv_vencido', ven])
        # prazo para requerer lavra (1 ano após aprovação do relatório)
        if ult.get('rfp_ok') and ult.get('req_lav', 0) < ult['rfp_ok'] and ('DIREITO DE REQUERER' in fase or 'AUTORIZAÇÃO' in fase):
            v = mais(ult['rfp_ok'], 365)
            pend.append(['lavra', v, ult['rfp_ok'], ''])
            if v < hoje:
                sin.append(['lavra_vencido', v])
        if ult.get('rfp_nao') and ult['rfp_nao'] >= ult.get('rfp_ok', 0) and 'AUTORIZAÇÃO' in fase:
            sin.append(['rfp_nao', ult['rfp_nao']])
        if ult.get('tah_deb', 0) > ult.get('tah_ok', 0) and ult['tah_deb'] >= mais(hoje, -3 * 365):
            sin.append(['tah', ult['tah_deb']])
        if 'DISPONIBILIDADE' in fase:
            sin.append(['disp', ult.get('disp', 0)])

        # multas e autos de infração publicados nos últimos 5 anos (fora os anulados, arquivados ou pagos)
        mult = [d for d, e in lst if d >= mais(hoje, -5 * 365) and re.search(r'MULTA APLICADA|AUTO (DE )?INFRA', evdesc.get(e, ''))
                and not re.search(r'TORNA S/EFEITO|ARQUIVAMENTO|PAGAMENTO|ENCAMINHA|DEFESA|RECURSO', evdesc.get(e, ''))]
        pagas = [d for d, e in lst if d >= mais(hoje, -5 * 365) and re.search(r'PAGAMENTO DA MULTA', evdesc.get(e, ''))]
        ultimos = lst[-N_EVENTOS:][::-1]
        for _, e in ultimos:
            usados.add(e)
        reg = {}
        if a: reg['a'] = [a[0], a[1]]
        if pend: reg['pz'] = pend
        if sin: reg['s'] = sin
        if mult: reg['m'] = [len(mult), max(mult), len(pagas)]
        if ultimos: reg['e'] = [[d, e] for d, e in ultimos]; reg['ne'] = len(lst)
        if tit.get(p):
            reg['t'] = sorted(tit[p], key=lambda x: x[0])[-12:]
        if reg:
            porUF[uf][p] = reg
        for k, v, *_ in pend:
            if inicio_venc <= v <= fim:
                prazos.append([p, uf, k, v] + info)
        for k, v in sin:
            if k == 'disp' and not v:
                v = 0
            sinais.append([p, uf, k, v] + info)

    tt = tempos(proc, ev, classe)
    for uf, d in porUF.items():
        for p, reg in d.items():
            if p in tt:
                reg['tt'] = tt[p]
    for uf, d in porUF.items():
        with gzip.open(os.path.join(SAIDA, uf + '.json.gz'), 'wt', encoding='utf-8') as f:
            json.dump({'uf': uf, 'gerado': HOJE.isoformat(), 'procs': d}, f, ensure_ascii=False, separators=(',', ':'))
    with gzip.open(os.path.join(SAIDA, 'eventos.json.gz'), 'wt', encoding='utf-8') as f:
        json.dump({str(k): evdesc[k] for k in sorted(usados) if k in evdesc} | {str(k): v for k, v in evdesc.items() if classe[k] & {'exig', 'alv', 'rfp', 'disp'}}, f, ensure_ascii=False, separators=(',', ':'))
    prazos.sort(key=lambda x: x[3])
    with gzip.open(os.path.join(SAIDA, 'resumo.json.gz'), 'wt', encoding='utf-8') as f:
        json.dump({'gerado': HOJE.isoformat(), 'janela': JANELA, 'atras': ATRAS, 'prazos': prazos, 'sinais': sinais}, f, ensure_ascii=False, separators=(',', ':'))
    cont = collections.Counter(x[2] for x in prazos)
    cs = collections.Counter(x[2] for x in sinais)
    man = {'gerado': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'), 'base_scm': lm,
           'fonte': URL, 'processos': sum(len(d) for d in porUF.values()), 'prazos': dict(cont), 'sinais': dict(cs),
           'ufs': sorted(porUF)}
    json.dump(man, open(os.path.join(SAIDA, 'manifest.json'), 'w'), ensure_ascii=False, indent=1)
    boletim(proc, ev, classe, tit, hoje)
    print(json.dumps(man, ensure_ascii=False))


def tempos(proc, ev, classe):
    """Tempo de tramitação na ANM: protocolo -> alvará -> relatório aprovado -> portaria de lavra."""
    import statistics
    def dias(a, b):
        return (dt.date(b // 10000, b // 100 % 100, b % 100) - dt.date(a // 10000, a // 100 % 100, a % 100)).days
    grupos = collections.defaultdict(lambda: {'alv': [], 'rfp': [], 'lav': []})
    porproc = {}
    for p, (uf, fase, info) in proc.items():
        lst = sorted(ev.get(p) or [])
        if not lst:
            continue
        d0 = lst[0][0]
        if d0 < 20050101:
            continue
        marc = {}
        for d, e in lst:
            for c in classe.get(e, ()) & {'alv', 'rfp_ok', 'portaria'}:
                marc.setdefault(c, d)
        r = {}
        if 'alv' in marc and marc['alv'] >= d0:
            r['alv'] = dias(d0, marc['alv'])
        if 'rfp_ok' in marc and 'alv' in marc and marc['rfp_ok'] >= marc['alv']:
            r['rfp'] = dias(marc['alv'], marc['rfp_ok'])
        if 'portaria' in marc and 'rfp_ok' in marc and marc['portaria'] >= marc['rfp_ok']:
            r['lav'] = dias(marc['rfp_ok'], marc['portaria'])
        if not r:
            continue
        porproc[p] = r
        sub = (info[0] or '').upper()
        for chave in ('BR', uf, 'S:' + sub, uf + '|' + sub):
            for k, v in r.items():
                if 0 <= v <= 365 * 40:
                    grupos[chave][k].append(v)
    def resumo(lst):
        if len(lst) < 5:
            return None
        q = statistics.quantiles(lst, n=4)
        return [round(statistics.median(lst)), round(q[0]), round(q[2]), len(lst)]
    out = {}
    for chave, g in grupos.items():
        r = {k: resumo(v) for k, v in g.items()}
        r = {k: v for k, v in r.items() if v}
        if r:
            out[chave] = r
    with gzip.open(os.path.join(SAIDA, 'tempos.json.gz'), 'wt', encoding='utf-8') as f:
        json.dump({'gerado': HOJE.isoformat(), 'campos': ['mediana_dias', 'p25', 'p75', 'n'],
                   'etapas': {'alv': 'Protocolo até o alvará de pesquisa', 'rfp': 'Alvará até a aprovação do relatório final',
                              'lav': 'Relatório aprovado até a portaria de lavra'},
                   'nota': 'Processos protocolados desde 2005 e ainda ativos no SIGMINE.', 'grupos': out},
                  f, ensure_ascii=False, separators=(',', ':'))
    print('tempos', out.get('BR'))
    return porproc


def boletim(proc, ev, classe, tit, hoje):
    """Boletim mensal: o que aconteceu em cada um dos últimos 13 meses fechados ou em curso."""
    meses = []
    a, m = hoje // 10000, hoje // 100 % 100
    for _ in range(13):
        meses.append(a * 100 + m)
        m -= 1
        if m == 0:
            a, m = a - 1, 12
    alvo = set(meses)
    B = {k: {'novos': 0, 'uf': collections.Counter(), 'subs': collections.Counter(), 'req': collections.Counter(),
             'fase': collections.Counter(), 'area': 0.0, 'alv': 0, 'portaria': 0, 'rfp_ok': 0, 'rfp_nao': 0,
             'exig': 0, 'disp': 0, 'lavra_uf': collections.Counter(), 'portarias': []} for k in meses}
    for p, (uf, fase, info) in proc.items():
        lst = ev.get(p)
        if not lst:
            continue
        lst = sorted(lst)
        prim = lst[0][0] // 100
        if prim in alvo:
            b = B[prim]
            b['novos'] += 1; b['uf'][uf] += 1; b['subs'][info[0] or 'Não informada'] += 1; b['fase'][fase] += 1
            b['area'] += info[2] or 0
            t = [x for x in tit.get(p, []) if x[3] == 'T']
            nome = sorted(t, key=lambda x: x[0])[-1][2] if t else ''
            if nome and not nome.startswith('Pessoa física'):
                b['req'][nome] += 1
            elif nome:
                b['req']['Pessoas físicas'] += 1
        vistos = set()
        for d, e in lst:
            mm = d // 100
            if mm not in alvo:
                continue
            for c in classe.get(e, ()) & {'alv', 'portaria', 'rfp_ok', 'rfp_nao', 'exig', 'disp'}:
                if (c, mm) in vistos:
                    continue
                vistos.add((c, mm))
                B[mm][c] += 1
                if c == 'portaria':
                    B[mm]['lavra_uf'][uf] += 1
                    if len(B[mm]['portarias']) < 40:
                        B[mm]['portarias'].append([p, uf, info[0], info[1] if not info[1].startswith('Pessoa') else 'Pessoa física', info[3], d])
    out = []
    for k in meses:
        b = B[k]
        out.append({'mes': f'{k // 100}-{k % 100:02d}', 'novos': b['novos'], 'area_ha': round(b['area']),
                    'uf': b['uf'].most_common(), 'subs': b['subs'].most_common(15), 'requerentes': b['req'].most_common(15),
                    'fase': b['fase'].most_common(), 'alvaras': b['alv'], 'portarias': b['portaria'], 'rfp_aprovados': b['rfp_ok'],
                    'rfp_nao': b['rfp_nao'], 'exigencias': b['exig'], 'disponibilidade': b['disp'],
                    'lavra_uf': b['lavra_uf'].most_common(), 'lista_portarias': b['portarias']})
    with gzip.open(os.path.join(SAIDA, 'boletim.json.gz'), 'wt', encoding='utf-8') as f:
        json.dump({'gerado': HOJE.isoformat(), 'nota': 'Contagens sobre os processos que estão hoje no SIGMINE; processos já extintos não entram.',
                   'meses': out}, f, ensure_ascii=False, separators=(',', ':'))
    print('boletim', [(x['mes'], x['novos'], x['portarias']) for x in out[:3]])


if __name__ == '__main__':
    main()
