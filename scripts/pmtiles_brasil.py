"""IntegraGeo Brasil · mapa nacional em blocos vetoriais (PMTiles).

Junta as poligonais de todos os estados (brasil/dados/UF.json.gz) num único arquivo
PMTiles para o mapa mostrar o Brasil inteiro sem precisar escolher estado.
Requer tippecanoe (2.17+). Saída: brasil/dados/brasil.pmtiles e brasil/dados/nacional.json
"""
import gzip, json, os, re, subprocess, sys, tempfile

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'brasil', 'dados')
LIMITE = 95 * 1024 * 1024  # GitHub não aceita arquivo acima de 100 MB


def main():
    fases = []; vistos = set()
    tmp = tempfile.mkdtemp()
    seq = os.path.join(tmp, 'p.geojsonl')
    n = 0
    with open(seq, 'w') as out:
        for arq in sorted(os.listdir(RAIZ)):
            if not re.fullmatch(r'[A-Z]{2}\.json\.gz', arq):
                continue
            for f in json.load(gzip.open(os.path.join(RAIZ, arq)))['features']:
                p = f['properties']
                if p['p'] in vistos or not f.get('geometry'):
                    continue
                vistos.add(p['p'])
                fase = (p.get('fase') or '').upper()
                if fase not in fases:
                    fases.append(fase)
                out.write(json.dumps({'type': 'Feature', 'geometry': f['geometry'],
                                      'properties': {'p': p['p'], 'f': fases.index(fase)}}, separators=(',', ':')) + '\n')
                n += 1
    print('processos', n)
    destino = os.path.join(RAIZ, 'brasil.pmtiles')
    for maxz in (11, 10, 9):
        tmpout = os.path.join(tmp, 'b.pmtiles')
        cmd = ['tippecanoe', '-o', tmpout, '--force', '-l', 'p', '-Z3', '-z%d' % maxz, '--read-parallel',
               '--simplification=4', '--drop-densest-as-needed', '--extend-zooms-if-still-dropping',
               '--no-tile-size-limit' if False else '--maximum-tile-bytes=600000', seq]
        print(' '.join(cmd), flush=True)
        subprocess.run(cmd, check=True)
        tam = os.path.getsize(tmpout)
        print('zoom máximo', maxz, 'tamanho', round(tam / 1048576, 1), 'MB')
        if tam <= LIMITE:
            os.replace(tmpout, destino)
            json.dump({'fases': fases, 'processos': n, 'zoom_max': maxz, 'arquivo': 'brasil.pmtiles'},
                      open(os.path.join(RAIZ, 'nacional.json'), 'w'), ensure_ascii=False)
            return
    sys.exit('PMTiles grande demais mesmo no zoom 9')


if __name__ == '__main__':
    main()
