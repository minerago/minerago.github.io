"""Dados econômicos complementares. Fontes independentes e arquivo atômico por fonte."""
import csv, datetime as dt, json, os, re, tempfile, unicodedata, time
from collections import defaultdict
from pathlib import Path
from urllib.parse import urljoin
import requests
from openpyxl import load_workbook

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'brasil'/'economia'
COMEX='https://www.gov.br/mdic/pt-br/assuntos/comercio-exterior/estatisticas/base-de-dados-bruta'
BASE='https://balanca.economia.gov.br/balanca/bd/comexstat-bd/ncm/'
RAIS='https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/acoes-e-programas/programas-projetos-acoes-obras-e-atividades/estatisticas-trabalho/rais/'
IBGE='https://servicodados.ibge.gov.br/api/v3/agregados/'
UFS=dict(zip('11 12 13 14 15 16 17 21 22 23 24 25 26 27 28 29 31 32 33 35 41 42 43 50 51 52 53'.split(),'RO AC AM RR PA AP TO MA PI CE RN PB PE AL SE BA MG ES RJ SP PR SC RS MS MT GO DF'.split()))
UF_NAMES=dict(zip('rondonia|acre|amazonas|roraima|para|amapa|tocantins|maranhao|piaui|ceara|rio grande do norte|paraiba|pernambuco|alagoas|sergipe|bahia|minas gerais|espirito santo|rio de janeiro|sao paulo|parana|santa catarina|rio grande do sul|mato grosso do sul|mato grosso|goias|distrito federal'.split('|'), UFS.values()))
GROUPS={'25':'Cap. 25 — sal, enxofre, terras e pedras; cal e cimento','26':'Cap. 26 — minérios, escórias e cinzas','7108':'SH 7108 — ouro (inclui formas processadas)'}
def today():return dt.date.today().isoformat()
def norm(s):return unicodedata.normalize('NFKD',str(s or '')).encode('ascii','ignore').decode().lower().strip()
def group(n):return '7108' if n.startswith('7108') else n[:2] if n[:2] in ('25','26') else None
def get(url,**kw):
    r=requests.get(url,timeout=(20,150),headers={'User-Agent':'MineraGO/1.0'},**kw);r.raise_for_status();return r
def download(url,path):
    with get(url,stream=True) as r:
        size=0
        with path.open('wb') as f:
            for b in r.iter_content(1024*1024):
                size+=len(b)
                if size>900*1024**2:raise ValueError('Arquivo excessivo')
                f.write(b)
        expected=r.headers.get('Content-Length')
        if expected and not r.headers.get('Content-Encoding') and int(expected)!=size:raise ValueError('Download incompleto')
        return r.headers.get('Last-Modified')
def publish(path,obj):
    tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':')),encoding='utf-8');os.replace(tmp,path)
def read_comex(path,year):
    sums=defaultdict(lambda:[0,0]);months=set();ufs=set();n=0
    with path.open(encoding='utf-8-sig',newline='') as f:
        reader=csv.DictReader(f,delimiter=';')
        if not {'CO_ANO','CO_MES','CO_NCM','SG_UF_NCM','KG_LIQUIDO','VL_FOB'}<=set(reader.fieldnames or []):raise ValueError('Cabeçalho Comex inesperado')
        for r in reader:
            if None in r or any(v is None for v in r.values()):raise ValueError('Linha truncada')
            if int(r['CO_ANO'])!=year:raise ValueError('Ano inesperado')
            month=int(r['CO_MES']);months.add(month)
            if not 1<=month<=12:raise ValueError('Mês inválido')
            ncm=r['CO_NCM'];uf=r['SG_UF_NCM'];ufs.add(uf);n+=1
            if not re.fullmatch(r'\d{8}',ncm):raise ValueError('NCM inválida')
            g=group(ncm)
            if not g:continue
            v=int(r['VL_FOB']);kg=int(r['KG_LIQUIDO'])
            if v<0 or kg<0:raise ValueError('Valores negativos')
            k=(uf if uf in UFS.values() else 'NI',g,ncm[:4])
            sums[k][0]+=v;sums[k][1]+=kg
    if n<100000 or len(ufs.intersection(UFS.values()))!=27 or months!=set(range(1,max(months)+1)) or (year<dt.date.today().year and len(months)!=12) or not sums:raise ValueError('Cobertura Comex incompleta')
    return {'ano':year,'meses':max(months),'linhas':n,'data':[[*k,*v] for k,v in sorted(sums.items())]}
def read_comex_api(year):
    endpoint='https://api-comexstat.mdic.gov.br/general'
    now=dt.date.today()
    last=12 if year<now.year else (now.month-1)
    result=defaultdict(lambda:[0,0]);months=set();count=0
    for fil,vals,g in [('chapter',[25,26],None),('heading',[7108],'7108')]:
        payload={'flow':'export','monthDetail':True,'period':{'from':f'{year}-01','to':f'{year}-{last:02d}'},'filters':[{'filter':fil,'values':vals}],'details':['state','heading'],'metrics':['metricFOB','metricKG']}
        r=requests.post(endpoint,params={'language':'pt'},json=payload,timeout=(20,120));r.raise_for_status()
        rows=r.json()['data']['list']
        if not rows:raise ValueError('API Comex vazia')
        print('API Comex campos',list(rows[0]),flush=True)
        seen=set();used=set()
        for row in rows:
            sh=str(row.get('coHeading') or row.get('headingCode') or row.get('heading','')).strip()
            sh=re.match(r'^([0-9]{4})',sh)
            if not sh:raise ValueError('Código SH4 da API ausente')
            sh=sh[1];gr=group(sh)
            if not gr or (g and gr!=g):raise ValueError('SH4 fora do recorte')
            state=str(row.get('coState') or row.get('stateCode') or row.get('state','')).strip()
            uf=UFS.get(state,UF_NAMES.get(norm(state),state))
            if uf not in UFS.values():
                if (len(state)==2 and state.isalpha()) or any(x in norm(state) for x in ('nao declarad','nao especificad','nao definida','exterior','desconhecid','reexport','consumo de bordo','sem informacao')):uf='NI'
                else:raise ValueError('UF API não mapeada: '+state)
            month=int(row.get('monthNumber') or row.get('month'))
            if not 1<=month<=last:raise ValueError('Mês API inválido')
            months.add(month);used.add(month);k=(uf,gr,sh,month)
            if k in seen:raise ValueError('Duplicidade API')
            seen.add(k)
            v=int(row['metricFOB']);kg=int(row['metricKG'])
            if min(v,kg)<0:raise ValueError('Valor negativo')
            result[k[:3]][0]+=v;result[k[:3]][1]+=kg;count+=1
        if used!=set(range(1,last+1)):raise ValueError('Meses incompletos API')
    if len({k[0] for k in result if k[0]!='NI'})<25:raise ValueError('Cobertura UF incompleta')
    return {'ano':year,'meses':last,'linhas':count,'data':[[*k,*v] for k,v in sorted(result.items())],'metodo':'API Comex Stat (agregados mensais)','origem':endpoint}
def comex():
    year=dt.date.today().year
    failures=[]
    for y in range(max(2024,year-2),year+1):
        p=OUT/f'comex-{y}.json'
        if p.exists() and y<year:continue
        try:
            with tempfile.TemporaryDirectory() as temp:
                f=Path(temp)/'base.csv'
                try:lm=download(BASE+f'EXP_{y}.csv',f);d=read_comex(f,y);d['origem']=BASE+f'EXP_{y}.csv';d['metodo']='CSV NCM'
                except requests.RequestException as e:
                    print('CSV indisponível; testando API oficial',e,flush=True);d=read_comex_api(y);lm=None
            if p.exists():
                old=json.loads(p.read_text())
                if d['meses']<old['meses'] or (d.get('metodo')==old.get('metodo') and d['linhas']<old['linhas']*.9):raise ValueError('Base inferior à última validada')
            d.update(fonte=COMEX,grupos=GROUPS,atualizado=today(),last_modified=lm)
            publish(p,d);print('COMEX OK',y,d['linhas'],d['meses'],flush=True)
        except Exception as e:
            failures.append(str(y));print('COMEX FALHA',y,e,flush=True)
    if failures:raise ValueError('Anos Comex não atualizados: '+', '.join(failures))
def parse_rais(path):
    w=load_workbook(path,read_only=True,data_only=True)
    rows=list(w['TABELA 2'].values)
    header=next(r for r in rows if r[1]=='Indicadores')
    years=[(i,y) for i,y in enumerate(header) if isinstance(y,int) and 2000<=y<=2100]
    if len(years)<2:raise ValueError('Anos RAIS ausentes')
    subset=[r for r in rows if norm(r[2])=='industrias extrativas']
    if len(subset)!=1:raise ValueError('Linha de indústrias extrativas ambígua')
    result=[]
    for i,y in years:
        v=subset[0][i]
        if not isinstance(v,int) or v<10000:raise ValueError('Valor RAIS inválido')
        result.append([str(y),v])
    return result
def rais():
    y=dt.date.today().year-1
    page=RAIS+f'rais-{y}/'
    html=get(page).text
    urls=re.findall(r'href=["\']([^"\']+)["\']',html,re.I)
    candidates=[urljoin(page,u) for u in urls if 'tabela' in norm(u) and ('xlsx' in norm(u) or 'rais-2025-tabela' in norm(u))]
    candidates=[u.removesuffix('/view') for u in candidates];candidates=[u if '/@@download/' in u else u+'/@@download/file' for u in candidates]
    if not candidates:raise ValueError('Link XLSX não localizado na página RAIS')
    with tempfile.TemporaryDirectory() as temp:
        f=Path(temp)/'rais.xlsx';download(candidates[0],f);series=parse_rais(f)
    p=OUT/'rais.json'
    if p.exists() and series[-1][0]<json.loads(p.read_text())['data'][-1][0]:raise ValueError('RAIS regressiva')
    publish(p,{'fonte':page,'atualizado':today(),'data':series,'escopo':'Brasil – indústrias extrativas, inclusive petróleo e gás; estoque de vínculos formais.'});print('RAIS OK',series,flush=True)
def emprego_series(endpoint,cls,cat):
    for attempt in range(3):
        try:
            d=get(endpoint,params={'localidades':'N1[all]|N3[all]','classificacao':f"{cls['id']}[{cat['id']}]"}).json()
            break
        except (requests.RequestException, ValueError):
            if attempt==2:raise
            print('CEMPRE: nova tentativa',cat['id'],attempt+2,flush=True)
            time.sleep(5*(attempt+1))
    results=d[0]['resultados']
    if len(results)!=1:raise ValueError('Resultado CEMPRE inesperado')
    data=[]
    for s in results[0]['series']:
        id=str(s['localidade']['id']);uf='BR' if id=='1' else UFS.get(id)
        if not uf:continue
        for y,v in s['serie'].items():
            data.append([uf,y,int(v) if re.fullmatch(r'\d+',str(v)) else None])
    years=sorted({x[1] for x in data})
    if not years or any({r[0] for r in data if r[1]==y}!=set(UFS.values())|{'BR'} or len([r for r in data if r[1]==y])!=28 for y in years):raise ValueError('Cobertura territorial incompleta')
    return data

def emprego():
    # Metadados oficiais: selecionar variável por nome, classe CNAE e cobertura estadual.
    table='9528';meta=get(IBGE+table+'/metadados').json()
    var=next(v for v in meta['variaveis'] if norm(v['nome'])=='pessoal ocupado assalariado')
    cls=next(c for c in meta['classificacoes'] if any('industrias extrativas' in norm(x['nome']) for x in c['categorias']))
    cat=next(x for x in cls['categorias'] if re.search(r'\bindustrias extrativas\b',norm(x['nome'])) and not re.search(r'apoio|petroleo',norm(x['nome'])))
    endpoint=IBGE+table+'/periodos/-3/variaveis/'+str(var['id'])
    data=emprego_series(endpoint,cls,cat)
    years=sorted({x[1] for x in data})
    if not all(any(x[0]=='BR' and x[1]==y and isinstance(x[2],int) and x[2]>10000 for x in data) for y in years):raise ValueError('Brasil ausente')
    # Exact CNAE division prefixes exclude constituent groups/classes and prevent double counting.
    divisoes=[]
    for codigo in ('05','06','07','08','09'):
        categoria=next(x for x in cls['categorias'] if re.match(r'^'+codigo+r'\s',norm(x['nome'])))
        dados=emprego_series(endpoint,cls,categoria)
        if sorted({x[1] for x in dados})!=years:raise ValueError('Anos divergentes na divisão '+codigo)
        divisoes.append({'codigo':codigo,'nome':re.sub(r'^'+codigo+r'\s+','',categoria['nome']),'dados':dados})
    p=OUT/'emprego.json'
    if p.exists() and years[-1]<max(x[1] for x in json.loads(p.read_text())['data']):raise ValueError('Base regressiva')
    publish(p,{'fonte':'https://sidra.ibge.gov.br/tabela/'+table,'atualizado':today(),'data':data,'divisoes':divisoes,'escopo':'Pessoal ocupado assalariado em indústrias extrativas (inclui petróleo e gás), CEMPRE/IBGE. Não corresponde à RAIS.'});print('CEMPRE OK',years,flush=True)

WB_PAGE='https://www.worldbank.org/en/research/commodity-markets'
WB_FALLBACK='https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Historical-Data-Monthly.xlsx'
WB_SERIES={'Ferro':'iron ore','Ouro':'gold','Prata':'silver','Platina':'platinum','Cobre':'copper','Níquel':'nickel','Alumínio':'aluminum','Zinco':'zinc','Chumbo':'lead','Estanho':'tin','Fosfato':'phosphate rock','Potássio':'potassium chloride','Carvão':'coal, australian'}
def precos():
    """Preços internacionais mensais (Banco Mundial, Pink Sheet) das principais commodities minerais."""
    url=WB_FALLBACK
    try:
        m=re.search(r'https://thedocs\.worldbank\.org/[^"\'\s<>]+CMO-Historical-Data-Monthly\.xlsx',get(WB_PAGE).text)
        if m:url=m.group(0)
    except Exception as e:print('precos: página do Banco Mundial indisponível, usando endereço conhecido',e,flush=True)
    with tempfile.TemporaryDirectory() as d:
        p=Path(d)/'cmo.xlsx';download(url,p)
        wb=load_workbook(p,read_only=True,data_only=True)
        ws=wb['Monthly Prices'] if 'Monthly Prices' in wb.sheetnames else wb[wb.sheetnames[1]]
        rows=list(ws.iter_rows(values_only=True))
    h=next(i for i,r in enumerate(rows[:30]) if any(norm(c)=='gold' or norm(c).startswith('gold') for c in r if c))
    nomes=[norm(c) for c in rows[h]];unid=rows[h+1] if h+1<len(rows) else []
    cols={}
    for pt,en in WB_SERIES.items():
        for i,n in enumerate(nomes):
            if n.startswith(en):cols[pt]=i;break
    if len(cols)<6:raise ValueError('Colunas do Banco Mundial não reconhecidas')
    series={pt:{'serie':str(rows[h][i]).strip(),'unid':str(unid[i] or '').strip() if i<len(unid) else '','dados':[]} for pt,i in cols.items()}
    for r in rows[h+2:]:
        k=str(r[0] or '').strip();mm=re.match(r'^(\d{4})M(\d{2})$',k)
        if not mm or int(mm.group(1))<2005:continue
        for pt,i in cols.items():
            v=r[i]
            if isinstance(v,(int,float)):series[pt]['dados'].append([mm.group(1)+'-'+mm.group(2),round(float(v),2)])
    if sum(len(x['dados']) for x in series.values())<500:raise ValueError('Série de preços curta demais')
    publish(OUT/'precos.json',{'fonte':url,'pagina':WB_PAGE,'origem':'Banco Mundial · Commodity Price Data (Pink Sheet)','atualizado':today(),'series':series})
def main():
    OUT.mkdir(parents=True,exist_ok=True)
    status={}
    for fn in (comex,rais,emprego,precos):
        try:fn();status[fn.__name__]='ok'
        except Exception as e:
            status[fn.__name__]='falha';print(fn.__name__,'FALHA',e,flush=True)
    publish(OUT/'status.json',{'atualizado':today(),'fontes':status})
if __name__=='__main__':main()
