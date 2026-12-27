"""Diagnóstico exclusivo do esquema público SCM; não publica registros nem dados pessoais."""
import csv, io, json, os, sys, urllib.request, zipfile
from pathlib import Path

URL = "https://dadosabertos.anm.gov.br/SCM/microdados/microdados-scm.zip"

def download(path):
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 UnificaGeo", "Accept-Encoding": "identity"})
    with urllib.request.urlopen(req, timeout=300) as r, open(path, "wb") as f:
        import shutil
        shutil.copyfileobj(r, f, 1024*1024)
        return r.headers.get("Last-Modified"), r.headers.get("Content-Length")

def main():
    path = Path(os.environ.get("RUNNER_TEMP", ".")) / "microdados-scm.zip"
    lm, size = download(path)
    print("SCM:",lm, size, path.stat().st_size, flush=True)
    with zipfile.ZipFile(path) as z:
        print("ARQUIVOS", [x.filename for x in z.infolist()], flush=True)
        for name in ["Processo.txt", "ProcessoPessoa.txt", "Pessoa.txt", "ProcessoSubstancia.txt",
                     "Substancia.txt", "Municipio.txt", "ProcessoMunicipio.txt", "FaseProcesso.txt", "TipoRelacao.txt",
                     "MotivoEncerramentoSubstancia.txt"]:
            with z.open(name) as f:
                vals = [f.readline() for _ in range(6)]
            raw = b"".join(vals)
            try: s=raw.decode("utf-8-sig")
            except UnicodeDecodeError: s=raw.decode("cp1252")
            rows=list(csv.reader(io.StringIO(s), delimiter=";"))
            print("SCHEMA",name,json.dumps(rows[0],ensure_ascii=False),flush=True)
            if name not in ("Pessoa.txt","ProcessoPessoa.txt"):
                print("AMOSTRA",name,json.dumps(rows[1:4],ensure_ascii=False),flush=True)
            if name in ("FaseProcesso.txt","TipoRelacao.txt","MotivoEncerramentoSubstancia.txt"):
                with z.open(name) as f:
                    raw=f.read()
                try: s=raw.decode("utf-8-sig")
                except UnicodeDecodeError: s=raw.decode("cp1252")
                print("DOMINIO",name,s[:12000],flush=True)

if __name__ == "__main__":
    main()
