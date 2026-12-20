"""IntegraGeo Brasil · sanções das empresas titulares de processos minerários.

Fontes oficiais, cruzadas pelo CNPJ das empresas que o robô de CNPJ ligou aos titulares
(brasil/empresas/cnpj-indice.json.gz):
  CEIS e CNEP (CGU, Portal da Transparência): empresas inidôneas, suspensas ou punidas
    https://portaldatransparencia.gov.br/download-de-dados/ceis/AAAAMMDD  (e /cnep/)
  Cadastro de Empregadores que submeteram trabalhadores a condições análogas à de escravo
  (MTE, "lista suja"), quando o arquivo oficial estiver acessível.

Só empresas (CNPJ). Pessoas físicas ficam fora.
Saída: brasil/empresas/sancoes.json.gz  {cnpj: [[fonte, categoria, órgão, início, fim], ...]}
"""
import csv, datetime as dt, gzip, io, json, os, re, subprocess, sys, tempfile, time, urllib.request, zipfile

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'brasil')
UA = {'User-Agent': 'Mozilla/5.0 (IntegraGeo; dados abertos)'}


def get(url, timeout=300):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read()


def portal(base):
    hoje = dt.date.today()
    for d in range(0, 15):
        dia = (hoje - dt.timedelta(days=d)).strftime('%Y%m%d')
        try:
            b = get('https://portaldatransparencia.gov.br/download-de-dados/%s/%s' % (base, dia))
            if b[:2] == b'PK':
                return dia, zipfile.ZipFile(io.BytesIO(b))
        except Exception as e:
            print(base, dia, e, file=sys.stderr)
    return None, None


def linhas_zip(z):
    for n in z.namelist():
        if n.lower().endswith('.csv'):
            raw = z.read(n)
            try:
                t = raw.decode('utf-8-sig')
            except UnicodeDecodeError:
                t = raw.decode('cp1252')
            yield from csv.DictReader(io.StringIO(t), delimiter=';')


def campo(r, *chaves):
    for k in r:
        ku = (k or '').upper()
        if all(c in ku for c in chaves):
            return (r[k] or '').strip()
    return ''


def main():
    alvo = set(json.load(gzip.open(os.path.join(RAIZ, 'empresas', 'cnpj-indice.json.gz'))))
    print('CNPJs de titulares', len(alvo))
    out = {}
    fontes = {}
    for base, nome in (('ceis', 'CEIS'), ('cnep', 'CNEP')):
        dia, z = portal(base)
        if not z:
            print('sem arquivo', base); continue
        fontes[nome] = dia; n = 0
        for r in linhas_zip(z):
            doc = re.sub(r'\D', '', campo(r, 'CPF', 'CNPJ') or campo(r, 'CNPJ'))
            if len(doc) != 14 or doc not in alvo:
                continue
            n += 1
            out.setdefault(doc, []).append([nome, campo(r, 'CATEGORIA') or campo(r, 'TIPO', 'SAN'), campo(r, 'RGÃO', 'SANCION') or campo(r, 'ORGAO'),
                                            campo(r, 'DATA', 'IN'), campo(r, 'DATA', 'FINAL') or campo(r, 'DATA', 'FIM')])
        print(nome, dia, 'sanções de titulares', n)

    # Lista suja (MTE): o endereço muda; procura o link na página oficial
    try:
        pag = get('https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/areas-de-atuacao/combate-ao-trabalho-escravo-e-analogo-ao-de-escravo', 120).decode('utf-8', 'replace')
        links = [l for l in re.findall(r'href="([^"]+)"', pag) if re.search(r'cadastro.*empregador|lista', l, re.I) and re.search(r'\.(pdf|xlsx?|csv)(/|$|\?)', l, re.I)]
        print('links lista suja', links[:5])
        if links:
            url = links[0] if links[0].startswith('http') else 'https://www.gov.br' + links[0]
            b = get(url)
            texto = ''
            if b[:4] == b'%PDF':
                with tempfile.NamedTemporaryFile(suffix='.pdf') as f:
                    f.write(b); f.flush()
                    texto = subprocess.run(['pdftotext', '-layout', f.name, '-'], capture_output=True, text=True).stdout
            else:
                texto = b.decode('utf-8', 'replace')
            n = 0
            for m in re.finditer(r'(\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2})', texto):
                doc = re.sub(r'\D', '', m.group(1))
                if doc in alvo and not any(x[0] == 'Lista suja (MTE)' for x in out.get(doc, [])):
                    out.setdefault(doc, []).append(['Lista suja (MTE)', 'Cadastro de empregadores (trabalho análogo ao de escravo)', 'Ministério do Trabalho e Emprego', '', '']); n += 1
            fontes['Lista suja (MTE)'] = url
            print('lista suja: titulares encontrados', n)
    except Exception as e:
        print('lista suja indisponível', e, file=sys.stderr)

    if not fontes:
        raise SystemExit('nenhuma fonte de sanções respondeu')
    with gzip.open(os.path.join(RAIZ, 'empresas', 'sancoes.json.gz'), 'wt', encoding='utf-8') as f:
        json.dump({'gerado': dt.date.today().isoformat(), 'fontes': fontes,
                   'campos': ['fonte', 'categoria', 'orgao', 'inicio', 'fim'], 'cnpj': out}, f, ensure_ascii=False, separators=(',', ':'))
    print('empresas com sanção', len(out))


if __name__ == '__main__':
    main()
