import urllib.request
for u in ['DIPEM/InvestimentoPesquisaMineralUf.csv','DIPEM/InvestimentoPesquisaMineralMunicipio.csv','SCM/Relatorio_de_Pesquisa_Aprovado.csv','SDA/Procuradoria_DividaAtiva.csv']:
    b=urllib.request.urlopen(urllib.request.Request('https://dadosabertos.anm.gov.br/'+u,headers={'User-Agent':'Mozilla/5.0'}),timeout=300).read()
    try: t=b.decode('utf-8-sig')
    except: t=b.decode('cp1252')
    L=t.splitlines();print('\n====',u,len(L))
    for l in L[:5]: print('  ',l[:500])
