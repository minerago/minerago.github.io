#!/usr/bin/env python3
"""Liga ou desliga a indexação do IntegraGeo Brasil pelos buscadores.

Enquanto o site não é lançado, todas as páginas têm <meta name="robots" content="noindex, nofollow">.
No dia do lançamento:
    python scripts/publicar_brasil.py --lancar      # tira o noindex de todas as páginas
    # depois: enviar https://SEU-DOMINIO/brasil/sitemap.xml no Google Search Console
Para voltar atrás:
    python scripts/publicar_brasil.py --esconder

Páginas internas de teste (teste-camadas, auditoria) continuam sempre fora dos buscadores.
"""
import re, sys
from pathlib import Path

PASTA = Path(__file__).resolve().parents[1] / "brasil"
SEMPRE_FORA = {"teste-camadas.html", "auditoria.html"}
NOINDEX = '<meta name="robots" content="noindex, nofollow">'
INDEX = '<meta name="robots" content="index, follow, max-image-preview:large">'


def main(modo):
    mudou = 0
    for p in sorted(PASTA.glob("*.html")):
        s = p.read_text(encoding="utf-8")
        alvo = NOINDEX if (modo == "--esconder" or p.name in SEMPRE_FORA) else INDEX
        novo = re.sub(r'<meta name="robots" content="[^"]*">', alvo, s, count=1)
        if novo != s:
            p.write_text(novo, encoding="utf-8")
            mudou += 1
            print(("indexável  " if alvo == INDEX else "escondida  ") + p.name)
    print(mudou, "página(s) alterada(s)")


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in ("--lancar", "--esconder"):
        sys.exit(__doc__)
    main(sys.argv[1])
