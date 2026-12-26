"""Estatísticas por UF a partir dos vetores oficiais. Executar em ambiente com geopandas/pyogrio.
Não substitui a camada SGB. A saída só é escrita após validar todas as UFs e cobertura.
"""
import argparse, datetime, hashlib, json, os, pathlib, tempfile, unicodedata, zipfile
import requests
URL_PEDO='https://geoftp.ibge.gov.br/informacoes_ambientais/pedologia/vetores/escala_250_mil/versao_2025/pedo_area.zip'
URL_UF='https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_municipais/municipio_2025/Brasil/BR_UF_2025.zip'
ORDENS='Argissolos Cambissolos Chernossolos Espodossolos Gleissolos Latossolos Luvissolos Neossolos Nitossolos Organossolos Planossolos Plintossolos Vertissolos'.split()
UFS=set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split())
def normal(s):return ''.join(c for c in unicodedata.normalize('NFD',str(s)).lower() if not unicodedata.combining(c))
def classe(s):
    n=normal(s).strip()
    for x in ORDENS:
        if n.startswith(normal(x).rstrip('s')): return x
    for x in ['Área urbana','Afloramento de rocha','Dunas','Corpos d’água']:
        if normal(x).replace('’', '') in n.replace("'",'').replace('`','').replace('’',''):return x
    return 'Outras unidades / não identificadas'
def download(url,path):
    h=hashlib.sha256()
    with requests.get(url,stream=True,timeout=(30,120)) as r:
        r.raise_for_status()
        with open(path,'wb') as f:
            for b in r.iter_content(1024*1024):
                if b: f.write(b);h.update(b)
    with zipfile.ZipFile(path) as z:
        if z.testzip():raise ValueError('ZIP corrompido')
    return h.hexdigest()
def read_shp(path, required):
    import geopandas as gpd
    import pyogrio
    with zipfile.ZipFile(path) as z:
        candidates=[n for n in z.namelist() if n.lower().endswith('.shp')]
    # O arquivo oficial pode conter vários recortes. Exigir o nacional, não somar recortes.
    possible=[]
    for n in candidates:
        if not ('brasil' in n.lower() or 'br_uf' in n.lower()):continue
        p=f'/vsizip/{path.resolve()}/{n}'
        info=pyogrio.read_info(p);fields={str(x).lower():str(x) for x in info['fields']}
        if all(k in fields for k in required):possible.append((p,fields))
    if len(possible)!=1:raise ValueError(f'Shapefile nacional ambíguo/ausente: {candidates}')
    p,fields=possible[0];g=gpd.read_file(p,columns=[fields[k] for k in required]);return g.rename(columns={fields[k]:k for k in required})
def resumo(pedo,ufs):
    import geopandas as gpd
    if pedo.crs is None or ufs.crs is None:raise ValueError('SRC ausente')
    if set(ufs.sigla_uf)!=UFS or len(ufs)!=27:raise ValueError('Malha UF incompleta')
    # Albers de área equivalente para o Brasil, SIRGAS2000.
    crs='+proj=aea +lat_1=-2 +lat_2=-22 +lat_0=-12 +lon_0=-54 +ellps=GRS80 +units=m +no_defs'
    pedo=pedo.to_crs(crs);ufs=ufs.to_crs(crs)
    for g in (pedo,ufs):
        if g.geometry.isna().any() or g.geometry.is_empty.any():raise ValueError('Geometria ausente')
        if not g.is_valid.all():raise ValueError('Geometria inválida; auditar antes de publicar')
    pedo['classe']=pedo['legenda_or'].map(classe)
    if (pedo.classe=='Outras unidades / não identificadas').mean()>.15:raise ValueError('Classificação não reconhecida em excesso')
    result={};total_by={}
    for _,u in ufs.iterrows():
        geom=u.geometry;sub=pedo.iloc[pedo.sindex.query(geom,predicate='intersects')].copy()
        sub['ha']=sub.geometry.intersection(geom).area/10000
        classes={k:float(v) for k,v in sub.groupby('classe').ha.sum().items() if v>0}
        total=geom.area/10000;covered=sum(classes.values());rest=total-covered
        if covered<.90*total or covered>1.005*total:raise ValueError(f'Cobertura incompatível {u.sigla_uf}: {covered/total:.3f}')
        result[u.sigla_uf]={'total_ha':round(total,3),'restante_ha':round(rest,3),'classes':{k:round(v,3) for k,v in classes.items()}}
        for k,v in classes.items():total_by[k]=total_by.get(k,0)+v
    total=sum(r['total_ha'] for r in result.values());result['BR']={'total_ha':round(total,3),'restante_ha':round(total-sum(total_by.values()),3),'classes':{k:round(v,3) for k,v in total_by.items()}}
    return result
def main():
    parser=argparse.ArgumentParser();parser.add_argument('--out',default='brasil/solos/resumo.json');a=parser.parse_args()
    with tempfile.TemporaryDirectory() as d:
        p=pathlib.Path(d);h1=download(URL_PEDO,p/'pedo.zip');h2=download(URL_UF,p/'uf.zip');territorios=resumo(read_shp(p/'pedo.zip',['legenda_or']),read_shp(p/'uf.zip',['sigla_uf']))
    payload={'schema':1,'fonte_versao':'2025','gerado':datetime.date.today().isoformat(),'fontes':[{'url':URL_PEDO,'sha256':h1},{'url':URL_UF,'sha256':h2}],'metodo':'interseção por UF; área equivalente; classe dominante; diferença residual inclui diferenças cartográficas','territorios':territorios}
    out=pathlib.Path(a.out);out.parent.mkdir(parents=True,exist_ok=True);tmp=out.with_suffix('.tmp');tmp.write_text(json.dumps(payload,ensure_ascii=False,indent=2));os.replace(tmp,out)
if __name__=='__main__':main()
