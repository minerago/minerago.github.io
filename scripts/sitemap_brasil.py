#!/usr/bin/env python3
"""
IntegraGeo Brasil - mapa do site para buscadores (Google, Bing).

Gera brasil/sitemap.xml (índice) e brasil/sitemaps/processos-N.xml.gz com a página própria de cada
processo (brasil/processo.html?n=...), em blocos de até 45 mil endereços, mais as páginas principais.
"""
import gzip, json
from pathlib import Path
from urllib.parse import quote
from xml.sax.saxutils import escape

RAIZ = Path(__file__).resolve().parent.parent
BR = RAIZ / "brasil"
SITE = "https://minerago.github.io/brasil/"
BLOCO = 45000


def main():
    idx = json.loads(gzip.decompress((BR / "dados" / "indice.json.gz").read_bytes()))
    base = json.loads((BR / "dados" / "manifest.json").read_text())["base_anm"]
    pasta = BR / "sitemaps"
    pasta.mkdir(exist_ok=True)
    for f in pasta.glob("processos-*.xml.gz"):
        f.unlink()
    nums = sorted(r[0] for r in idx)
    arquivos = []
    for k in range(0, len(nums), BLOCO):
        nome = f"processos-{k // BLOCO + 1}.xml.gz"
        corpo = "".join(f"<url><loc>{escape(SITE + 'processo.html?n=' + quote(n, safe=''))}</loc></url>" for n in nums[k:k + BLOCO])
        xml = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + corpo + "</urlset>"
        (pasta / nome).write_bytes(gzip.compress(xml.encode(), 9, mtime=0))
        arquivos.append(nome)
    paginas = ["", "?view=profile", "?view=indicators", "?view=commodities", "?view=empresas", "?view=environment", "?view=alertas",
               "busca.html", "boletim.html", "barragens.html", "favorabilidade.html", "viabilidade.html", "guia.html", "dossie.html",
               "municipio.html", "substancia.html", "coordenadas.html", "termos.html", "privacidade.html"]
    try:  # uma página por substância e por município
        com = json.loads((BR / "dados" / "commodities.json").read_text())["commodities"]
        paginas += ["substancia.html?c=" + quote(c, safe="") for c in sorted(com)]
    except Exception as e:
        print("Sitemap sem substâncias:", e)
    muns = set()
    for h in sorted((BR / "historico").glob("??.json.gz")):
        try:
            meses = json.loads(gzip.decompress(h.read_bytes()))["meses"]
            muns.update(meses[max(meses)]["mun"])
        except Exception:
            pass
    paginas += ["municipio.html?m=" + quote(m, safe="") for m in sorted(muns)]
    corpo = "".join(f"<url><loc>{escape(SITE + p)}</loc><lastmod>{base}</lastmod></url>" for p in paginas)
    (pasta / "paginas.xml").write_text('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + corpo + "</urlset>")
    itens = ["paginas.xml"] + arquivos
    (BR / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
                                    + "".join(f"<sitemap><loc>{SITE}sitemaps/{a}</loc><lastmod>{base}</lastmod></sitemap>" for a in itens) + "</sitemapindex>")
    print("Sitemap:", len(nums), "processos em", len(arquivos), "arquivos", flush=True)


if __name__ == "__main__":
    main()
