"""Explora os microdados do SCM (ANM): tabelas, colunas e amostras."""
import io, zipfile, urllib.request, csv, sys, collections
URL='https://dadosabertos.anm.gov.br/SCM/microdados/microdados-scm.zip'
b=urllib.request.urlopen(urllib.request.Request(URL,headers={'User-Agent':'Mozilla/5.0'}),timeout=600).read()
z=zipfile.ZipFile(io.BytesIO(b))
for i in z.infolist(): print('ARQ',i.filename,i.file_size)
for i in z.infolist():
    if not i.filename.lower().endswith(('.csv','.txt')): continue
    raw=z.read(i.filename)
    for enc in ('utf-8-sig','latin-1'):
        try: t=raw.decode(enc);break
        except: pass
    lines=t.splitlines()
    print('\n====',i.filename,'linhas',len(lines))
    for l in lines[:6]: print('  ',l[:400])
for nome in ['Alvara_de_Pesquisa.csv','Cessoes_de_Direitos.csv']:
    r=urllib.request.urlopen(urllib.request.Request('https://dadosabertos.anm.gov.br/SCM/'+nome,headers={'User-Agent':'Mozilla/5.0'}),timeout=300).read().decode('latin-1')
    print('\n====',nome);[print('  ',l[:500]) for l in r.splitlines()[:5]]
