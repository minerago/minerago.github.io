"""Explora eventos do SCM: frequência dos eventos recentes e vencimentos de alvará."""
import io, zipfile, urllib.request, csv, collections, datetime as dt
URL='https://dadosabertos.anm.gov.br/SCM/microdados/microdados-scm.zip'
b=urllib.request.urlopen(urllib.request.Request(URL,headers={'User-Agent':'Mozilla/5.0'}),timeout=600).read()
z=zipfile.ZipFile(io.BytesIO(b))
def rows(n):
    with z.open(n) as f:
        t=io.TextIOWrapper(f,encoding='utf-8-sig',errors='replace',newline='')
        r=csv.reader(t,delimiter=';');h=next(r)
        for x in r: yield dict(zip(h,x))
ev={r['IDEvento']:r['DSEvento'] for r in rows('Evento.txt')}
ativos=set();fase=collections.Counter()
for r in rows('Processo.txt'):
    if r['BTAtivo']=='S': ativos.add(r['DSProcesso']);fase[r['IDFaseProcesso']]+=1
print('ativos',len(ativos),fase.most_common())
hoje=dt.date.today();lim=str(hoje-dt.timedelta(days=730))
c=collections.Counter();ult=collections.Counter();n=0;ex={}
last={}
for r in rows('ProcessoEvento.txt'):
    n+=1
    if r['DTEvento']>=lim: c[r['IDEvento']]+=1
    if r['DSProcesso'] in ativos:
        d=r['DTEvento']
        if d>last.get(r['DSProcesso'],('',''))[0]: last[r['DSProcesso']]=(d,r['IDEvento'])
    if r['IDEvento'] not in ex and r['OBEvento']: ex[r['IDEvento']]=r['OBEvento'][:120]
print('linhas eventos',n)
print('\nEVENTOS MAIS FREQUENTES (2 anos)')
for k,v in c.most_common(400): print(v,k,ev.get(k),'|',ex.get(k,''))
for k in ['último evento dos ativos']: pass
uc=collections.Counter(e for d,e in last.values())
print('\nULTIMO EVENTO DOS ATIVOS');[print(v,k,ev.get(k)) for k,v in uc.most_common(80)]
venc=collections.Counter();tot=0
for r in rows('ProcessoTitulo.txt'):
    if r['IDTipoDocumentoLegal']=='1' and r['DSProcesso'] in ativos:
        tot+=1
        v=r['DTVencimento'][:7]
        if v>=str(hoje)[:7]: venc[v]+=1
        elif not v: venc['vazio']+=1
        else: venc['passado']+=1
print('\nALVARAS ativos',tot,sorted(venc.items())[:40])
