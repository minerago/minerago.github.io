"""Aplica apenas a diferença de uma base reprocessada e verifica hashes completos."""
from pathlib import Path
import base64, gzip, hashlib, json

raiz = Path(__file__).resolve().parents[1]
def sha(data):
    return hashlib.sha256(data).hexdigest()
manifesto = json.loads(gzip.decompress(base64.b64decode((raiz / ".manual-reprocessamento/dados.txt").read_bytes())))
p = raiz / "data/processos.json"
orig = p.read_bytes()
assert sha(orig) == manifesto["sha256_base"], "base em produção mudou; não aplicar"
d = json.loads(orig)
idx = {f["properties"]["p"]: f for f in d["features"]}
# Preserve values; align property order with the new importer for byte-for-byte verification.
ordem = ["p", "ano", "fase", "tit", "subs", "uso", "ev", "area", "mun", "c", "n"]
for f in idx.values():
    props = f["properties"]
    f["properties"] = {k: props[k] for k in ordem if k in props}
    f["properties"].update({k:v for k,v in props.items() if k not in ordem})
for ident in manifesto["removidos"]:
    del idx[ident]
for f in manifesto["substituicoes"]:
    idx[f["properties"]["p"]] = f
d["meta"] = manifesto["meta"]
d["features"] = [idx[k] for k in sorted(idx)]
novo = json.dumps(d, ensure_ascii=False, separators=(",", ":")).encode()
assert sha(novo) == manifesto["sha256_resultado"], "resultado não coincide com reprocessamento local"
p.write_bytes(novo)
for nome, info in manifesto["arquivos"].items():
    assert nome in ["data/auditoria_processos.json", "data/restricoes.json", "data/historico.json", "data/status.json"]
    b = info["conteudo"].encode()
    assert sha(b) == info["sha256"]
    (raiz / nome).write_bytes(b)
assert len(idx) == 17139
alvo = idx["861.336/2004"]["properties"]
assert alvo["fase"] == "REQUERIMENTO DE LAVRA"
assert alvo["area"] == 298.17 and alvo["disponibilidade"]["area"] == 677.81
assert sum(f["properties"]["area"] is None for f in idx.values()) == 27
print("Base reconstruída e validada: 17139 processos, 27 áreas indeterminadas, 298,17 ha + 677,81 ha associados.")
