"""CFEM arrecadada e AMB (dados agregados do RAL), Brasil. Não agrega unidades incompatíveis."""
import csv, datetime as dt, json, os, re, unicodedata, tempfile, math, argparse
from pathlib import Path
from collections import defaultdict
from decimal import Decimal, InvalidOperation
from email.utils import parsedate_to_datetime
import requests
from atualizar_brasil import UFS, dump
from seguranca import BaseInsegura, verificar_quantidade, numero_canonico

ROOT=Path(__file__).resolve().parents[1]
BASE='https://dadosabertos.anm.gov.br/'
csv.field_size_limit(10_000_000)

def norm(s):return re.sub(r'[^a-z0-9]+',' ',unicodedata.normalize('NFKD',str(s or '')).encode('ascii','ignore').decode().lower()).strip()
def number(s):
    s=str(s or '').strip()
    if not s or s in ('-','—','*','...','N/D','ND'):return None
    if ',' in s:s=s.replace('.','').replace(',','.')
    try:
        x=Decimal(s)
        if not x.is_finite():raise InvalidOperation()
        return x
    except InvalidOperation:raise BaseInsegura('Valor numérico não reconhecido: '+s[:30])
def download_csv(url,path):
    for attempt in range(2):
        try:
            with requests.get(url,stream=True,timeout=(30,180),headers={'User-Agent':'MineraGO/1.0'}) as r:
                r.raise_for_status();total=0
                with path.open('wb') as f:
                    for b in r.iter_content(2**20):
                        total+=len(b)
                        if total>700*1024**2:raise BaseInsegura('Download excessivo')
                        f.write(b)
                cl=r.headers.get('Content-Length')
                if cl and not r.headers.get('Content-Encoding') and int(cl)!=total:raise BaseInsegura('CSV truncado')
                lm=r.headers.get('Last-Modified')
                date=parsedate_to_datetime(lm).date().isoformat() if lm else None
                print(url,total,date,flush=True);return date
        except Exception as exc:
            print('Tentativa',attempt+1,exc,flush=True)
            if attempt:raise
def schema(path,required):
    # A ANM usa CSV com decimais entre aspas; alguns ficheiros vêm com BOM.
    raw=path.open('rb');header=raw.readline(65536);raw.close()
    enc='utf-8-sig' if header.startswith(b'\xef\xbb\xbf') else 'latin1'
    try:header.decode('utf-8');enc='utf-8-sig'
    except UnicodeError:pass
    delim=',' if header.count(b',')>=header.count(b';') else ';'
    f=path.open(encoding=enc,newline='')
    rdr=csv.DictReader(f,delimiter=delim)
    keys={norm(k):k for k in (rdr.fieldnames or [])}
    if not required<=keys.keys():f.close();raise BaseInsegura('Cabeçalho ausente: '+str(required-keys.keys())+'; campos: '+str(list(keys)))
    return f,rdr,keys

def cell(row,keys,k):return (row.get(keys.get(k,'')) or '').strip()
def add(d,key,value):d[key]+=value

def read_cfem(path,lo,hi):
    req={'uf','ano','mes','valorrecolhido','codigomunicipio','substancia','processo','anoprocesso'}
    # Campos de processo podem ter grafia diferente, não inferir sem validação.
    f,r,keys=schema(path,req-{'processo','anoprocesso'})
    print('CFEM campos:',list(keys),flush=True)
    proc_key=next((k for k in ('processo','numeroprocesso','numero processo','n processo') if k in keys),None)
    year_key=next((k for k in ('anoprocesso','ano processo','anodoprocesso','ano do processo') if k in keys),None)
    if hi>=2017 and (not proc_key or not year_key):f.close();raise BaseInsegura('Campos de número/ano do processo ausentes')
    state=defaultdict(int);national=defaultdict(int);mun=defaultdict(int);sub=defaultdict(int);proc=defaultdict(int);months=defaultdict(int);munmes=defaultdict(int);procmes=defaultdict(int);recente=dt.date.today().year-3;count=0;unknown=0;without_pid=0
    with f:
        for row in r:
            if None in row or any(v is None for v in row.values()):raise BaseInsegura('Linha CFEM truncada')
            ano=int(cell(row,keys,'ano'));mes=int(cell(row,keys,'mes'));uf=cell(row,keys,'uf').upper()
            if not lo<=ano<=hi or not 1<=mes<=12:raise BaseInsegura('Ano/mês CFEM fora do período')
            v=number(cell(row,keys,'valorrecolhido'))
            if v is None:raise BaseInsegura('Valor CFEM ausente')
            cents=int((v*100).quantize(Decimal('1')));count+=1
            if uf not in UFS:unknown+=1;uf='NI'
            a=str(ano);m=cell(row,keys,'codigomunicipio');name=cell(row,keys,'municipio') or cell(row,keys,'nomemunicipio') or m
            substance=cell(row,keys,'substancia').upper() or 'NÃO INFORMADA'
            state[uf,a]+=cents;national[a]+=cents;months[uf,a,mes]+=cents
            if m:mun[uf,a,m,name]+=cents
            if m and ano>=recente:munmes[uf,a,mes,m]+=cents
            sub[uf,a,substance]+=cents
            if ano>=2017:
                n=cell(row,keys,proc_key);y=cell(row,keys,year_key)
                try:pid=numero_canonico(n+'/'+y)
                except BaseInsegura:without_pid+=1;continue
                proc[pid,a]+=cents
                if ano>=recente:procmes[pid,f'{ano}-{mes:02d}']+=cents
    if count<1000 or len({u for u,a in state if u in UFS})<20:raise BaseInsegura('CFEM nacional insuficiente')
    if unknown>count*.05:raise BaseInsegura('Muitos registros de UF não identificada')
    def rows(d):return [list(k)+[v] for k,v in sorted(d.items())]
    print('CFEM',lo,hi,count,'linhas, sem UF',unknown,'sem processo',without_pid,flush=True)
    return {'linhas':count,'sem_uf':unknown,'sem_processo':without_pid,'est':rows(state),'nac':[[k,v] for k,v in sorted(national.items())],'mun':rows(mun),'sub':rows(sub),'proc':rows(proc),'mes':rows(months),'munmes':rows(munmes),'procmes':rows(procmes)}

def read_amb(path,kind):
    qty={'bruta':'quantidade producao minerio rom t','beneficiada':'quantidade producao','agua':None}[kind]
    required={'ano base','uf','substancia mineral'}
    if qty:required.add(qty)
    if kind=='beneficiada':required.add('unidade de medida producao')
    f,r,keys=schema(path,required);rows=[];missing=0;unknown=0;count=0
    with f:
        for row in r:
            if None in row or any(v is None for v in row.values()):raise BaseInsegura('Linha AMB truncada')
            year=int(cell(row,keys,'ano base'));uf=cell(row,keys,'uf').upper();sub=cell(row,keys,'substancia mineral').upper()
            if not 2010<=year<=dt.date.today().year or not sub:raise BaseInsegura('Registro AMB inválido')
            count+=1
            if uf not in UFS:unknown+=1;continue # evita somar possíveis linhas Brasil junto com as UFs
            if kind=='agua':
                cols=[k for k in keys if k.startswith('quantidade litros ')]
                if len(cols)<5:raise BaseInsegura('Campos de comercialização de água incompletos')
                nums=[number(cell(row,keys,k)) for k in cols];q=sum((x for x in nums if x is not None),Decimal(0)) if any(x is not None for x in nums) else None
                unit='L'
            else:
                unit='t' if kind=='bruta' else cell(row,keys,'unidade de medida producao')
                q=number(cell(row,keys,qty))
            if q is None or not unit:missing+=1;continue
            v=float(q)
            if not math.isfinite(v):raise BaseInsegura('Valor AMB inválido')
            rows.append([uf,year,sub,unit,v])
    if len(rows)<(100 if kind=='agua' else 1000) or len({x[0] for x in rows})<(10 if kind=='agua' else 20):raise BaseInsegura('AMB incompleto')
    print('AMB',kind,len(rows),'linhas, ausentes',missing,'UF não listada',unknown,flush=True)
    return {'linhas':count,'sem_quantidade':missing,'sem_uf_ou_total':unknown,'dados':rows}

def run(out):
    out.mkdir(parents=True,exist_ok=True)
    manifest_path=out/'manifest.json';old=json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
    previous=old.get('fontes',{})
    with tempfile.TemporaryDirectory() as tmp:
        tmp=Path(tmp);staged=tmp/'output';staged.mkdir();results={};errors=[]
        # A primeira versão usa todos os períodos publicados; histórico é revalidado semanalmente.
        try:
            periods=[];today=dt.date.today()
            for lo in range(2002,today.year+1,5):
                hi=lo+4;name=f'cfem-{lo}-{hi}.json.gz';meta=previous.get('cfem',{}).get('periodos',{}).get(name)
                if meta and hi<today.year-1 and today.weekday()!=0 and (out/name).exists():
                    import gzip,hashlib
                    b=(out/name).read_bytes()
                    if hashlib.sha256(b).hexdigest()!=meta['sha256']:raise BaseInsegura('Histórico CFEM inválido')
                    d=json.loads(gzip.decompress(b));date=meta.get('base')
                else:
                    url=BASE+f'CFEM/CFEM_Arrecadacao_{lo}_{hi}.csv';file=tmp/'cfem.csv';date=download_csv(url,file);d=read_cfem(file,lo,hi)
                    if meta:
                        verificar_quantidade('linhas CFEM',d['linhas'],meta['linhas'])
                        if date and meta.get('base') and date<meta['base']:raise BaseInsegura('CFEM anterior à publicação')
                periods.append((name,d,date))
            annual=defaultdict(int);est=defaultdict(int);sub=defaultdict(int);mun=defaultdict(int);proc=defaultdict(int);months=defaultdict(int);munmes=defaultdict(int);procmes=defaultdict(int);periodmeta={}
            for name,d,date in periods:
                periodmeta[name]={'arquivo':name,'base':date,'linhas':d['linhas'],**dump(staged/name,d,True)}
                for a,v in d['nac']:annual[a]+=v
                for u,a,v in d['est']:est[u,a]+=v
                for u,a,s,v in d['sub']:sub[u,a,s]+=v
                for u,a,m,n,v in d['mun']:mun[u,a,m,n]+=v
                for p,a,v in d['proc']:proc[p,a]+=v
                for u,a,m,v in d['mes']:months[u,a,m]+=v
                for u,a,m,c,v in d.get('munmes',[]):munmes[u,a,m,c]+=v
                for pid,am,v in d.get('procmes',[]):procmes[pid,am]+=v
            if sum(annual.values())!=sum(est.values()):raise BaseInsegura('Total nacional CFEM divergente')
            nacmes=defaultdict(int)
            for (u,a,m),v in months.items():nacmes[a,m]+=v
            serie=sorted(nacmes.items());ultimo=None
            # último mês com arrecadação "cheia": a ANM publica com atraso e os meses finais chegam quase vazios
            for i,((a,m),v) in enumerate(serie):
                ant=[x[1] for x in serie[max(0,i-12):i]]
                if len(ant)>=6 and v>=0.5*sorted(ant)[len(ant)//2]:ultimo=[a,m]
            summary={'nac':[[a,v] for a,v in sorted(annual.items())],'est':[list(k)+[v] for k,v in sorted(est.items())],'nac_mes':[[a,m,v] for (a,m),v in serie],'est_mes':[[u,a,m,v] for (u,a,m),v in sorted(months.items()) if int(a)>=dt.date.today().year-2],'ultimo_mes_completo':ultimo}
            metas={}
            for uf in list(UFS)+['NI']:
                detail={'sub':[list(k[1:])+[v] for k,v in sorted(sub.items()) if k[0]==uf],'mun':[list(k[1:])+[v] for k,v in sorted(mun.items()) if k[0]==uf],'mes':[list(k[1:])+[v] for k,v in sorted(months.items()) if k[0]==uf],'munmes':[list(k[1:])+[v] for k,v in sorted(munmes.items()) if k[0]==uf]}
                name='cfem-'+uf+'.json.gz';metas[uf]={'arquivo':name,**dump(staged/name,detail,True)}
            # Prefixo por número, sem vincular o recolhimento à UF cartográfica atual.
            pfiles={}
            for k in range(10):
                name=f'cfem-proc-{k}.json.gz';pfiles[str(k)]={'arquivo':name,**dump(staged/name,[list(key)+[v] for key,v in sorted(proc.items()) if key[0][0]==str(k)],True)}
            for k in range(10):
                name=f'cfem-procmes-{k}.json.gz';pfiles['m'+str(k)]={'arquivo':name,**dump(staged/name,[list(key)+[v] for key,v in sorted(procmes.items()) if key[0][0]==str(k)],True)}
            results['cfem']={'base':max((x[2] or '' for x in periods),default=''),'linhas':sum(x[1]['linhas'] for x in periods),'sem_uf':sum(x[1]['sem_uf'] for x in periods),'sem_processo':sum(x[1]['sem_processo'] for x in periods),'periodos':periodmeta,'estados':metas,'processos':pfiles,'resumo':{'arquivo':'cfem-resumo.json.gz',**dump(staged/'cfem-resumo.json.gz',summary,True)}}
            print('CFEM OK',sum(annual.values())/100,flush=True)
        except Exception as e:errors.append(('cfem',str(e)));print('CFEM rejeitada:',e,flush=True)
        for kind,filename in [('bruta','Producao_Bruta.csv'),('beneficiada','Producao_Beneficiada.csv'),('agua','Agua_Mineral_Producao.csv')]:
            key='amb_'+kind
            try:
                file=tmp/filename;date=download_csv(BASE+'AMB/'+filename,file);d=read_amb(file,kind)
                prior=previous.get(key,{})
                verificar_quantidade(key,d['linhas'],prior.get('linhas'))
                if date and prior.get('base') and date<prior['base']:raise BaseInsegura('AMB anterior à publicação')
                name=key+'.json.gz';results[key]={'base':date,'linhas':d['linhas'],'sem_quantidade':d['sem_quantidade'],'sem_uf_ou_total':d['sem_uf_ou_total'],'arquivo':name,**dump(staged/name,d,True)}
            except Exception as e:errors.append((key,str(e)));print(key,'rejeitada:',e,flush=True)
        if not results:raise BaseInsegura('Nenhuma atualização válida: '+str(errors))
        # Não publica arquivos parciais de uma fonte que falhou.
        for f in staged.iterdir():
            if f.name.startswith('cfem-') and 'cfem' not in results:continue
            if f.name.startswith('amb_') and f.name.split('.')[0] not in results:continue
            os.replace(f,out/f.name)
        merged={**previous,**results}
        manifest={'schema':1,'fontes':merged,'execucao':dt.datetime.now(dt.timezone.utc).isoformat(),'falhas':errors}
        pending=out/'manifest.tmp';dump(pending,manifest);os.replace(pending,manifest_path)
        print('INDICADORES OK',list(results),'falhas',errors,flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=ROOT/'brasil/indicadores');run(p.parse_args().out)
