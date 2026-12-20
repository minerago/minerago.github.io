import urllib.request, collections, csv, io
for n in ['EstoqueAreas.csv','ResultadoRodadaDisponibilidade.csv','InteressadoParticipante.csv','ResultadoAvaliacaoSocial.csv']:
    b=urllib.request.urlopen(urllib.request.Request('https://dadosabertos.anm.gov.br/SOPLE/'+n,headers={'User-Agent':'Mozilla/5.0'}),timeout=300).read()
    for enc in ('utf-8-sig','cp1252'):
        try: t=b.decode(enc);break
        except: pass
    L=t.splitlines();print('\n====',n,len(L),'enc',enc)
    for l in L[:4]: print('  ',l[:700])
    r=list(csv.reader(io.StringIO(t),delimiter=t[:2000].count(';')>t[:2000].count(',') and ';' or ','))
    h=r[0]
    for i,c in enumerate(h):
        vals=collections.Counter(x[i] for x in r[1:] if len(x)>i)
        if len(vals)<40: print('   COL',c,vals.most_common(15))
        else: print('   COL',c,'distintos',len(vals),list(vals)[:4])
