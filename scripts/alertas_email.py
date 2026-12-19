#!/usr/bin/env python3
"""
IntegraGeo Brasil - alertas por e-mail.

Quem quer receber alertas cria, pelo site (aba Alertas), uma issue neste repositório com o que acompanha
(processos, empresas, estados, commodities). O GitHub manda e-mail para o autor da issue a cada
comentário novo. Este robô:
  - responde "alerta ativado" quando a issue é criada ou editada (modo --issue N);
  - todo dia, depois da atualização do SIGMINE, comenta em cada issue aberta as mudanças do dia
    que batem com o que a pessoa acompanha (só comenta se houver alguma).
Para parar de receber, basta fechar a issue.

O texto da issue é tratado só como dados: o robô lê um bloco JSON e ignora todo o resto.
"""
import argparse, gzip, json, os, re, sys
from pathlib import Path

import requests

RAIZ = Path(__file__).resolve().parent.parent
DADOS = RAIZ / "brasil" / "dados"
MARCA = "<!-- integrageo-alerta v1 -->"
SITE = "https://minerago.github.io/brasil/"
API = "https://api.github.com/repos/" + os.environ.get("GITHUB_REPOSITORY", "minerago/minerago.github.io")
H = {"Authorization": "Bearer " + os.environ.get("GITHUB_TOKEN", ""), "Accept": "application/vnd.github+json",
     "X-GitHub-Api-Version": "2022-11-28"}
TIPOS = {"novo": "Novo processo", "fase": "Mudou de fase", "titular": "Mudou de titular", "evento": "Novo evento", "saiu": "Saiu da base"}
MAX_ITENS = 60


def api(method, path, **kw):
    r = requests.request(method, API + path, headers=H, timeout=60, **kw)
    if r.status_code >= 400:
        print("GitHub", method, path, r.status_code, r.text[:200], flush=True)
        r.raise_for_status()
    return r.json() if r.text else None


def config(body):
    if MARCA not in (body or ""):
        return None
    m = re.search(r"```json\s*(\{.*?\})\s*```", body, re.S)
    if not m:
        return None
    try:
        c = json.loads(m.group(1))
    except Exception:
        return None
    lim = lambda v, n: [str(x)[:160] for x in (v if isinstance(v, list) else [])][:n]
    out = {"processos": lim(c.get("processos"), 300), "empresas": lim(c.get("empresas"), 50), "ufs": [u for u in lim(c.get("ufs"), 27) if re.fullmatch(r"[A-Z]{2}", u)],
           "commodities": lim(c.get("commodities"), 40), "tipos": [t for t in lim(c.get("tipos"), 5) if t in TIPOS] or ["novo", "fase", "titular", "saiu"]}
    if not any(out[k] for k in ("processos", "empresas", "ufs", "commodities")):
        return None
    return out


def resumo(c):
    partes = []
    if c["processos"]: partes.append(f"{len(c['processos'])} processo(s)")
    if c["empresas"]: partes.append("empresas: " + ", ".join(c["empresas"][:5]) + ("…" if len(c["empresas"]) > 5 else ""))
    if c["ufs"]: partes.append("estados: " + ", ".join(c["ufs"]))
    if c["commodities"]: partes.append("commodities: " + ", ".join(c["commodities"][:8]))
    return "; ".join(partes)


def link(p):
    return f"[{p}]({SITE}processo.html?n={requests.utils.quote(p, safe='')})"


def boas_vindas(num, issue):
    c = config(issue.get("body"))
    if c is None:
        api("POST", f"/issues/{num}/comments", json={"body": "Não encontrei a lista do que acompanhar nesta issue. Crie o alerta pela aba **Alertas** do site: " + SITE + "?view=alertas"})
        return
    coms = api("GET", f"/issues/{num}/comments", params={"per_page": 100})
    if any("<!-- integrageo-ok -->" in (x.get("body") or "") for x in coms):
        txt = "Alerta atualizado. Agora acompanhando: " + resumo(c) + ".\n\n<!-- integrageo-ok -->"
    else:
        txt = ("**Alerta ativado.** Todo dia, depois da atualização da base SIGMINE da ANM, vou comentar aqui as mudanças em: "
               + resumo(c) + ". O GitHub manda cada comentário para o seu e-mail.\n\n"
               "Dias sem mudança não geram mensagem. Para parar, é só fechar esta issue.\n\n<!-- integrageo-ok -->")
    api("POST", f"/issues/{num}/comments", json={"body": txt})


def diario():
    nov = json.loads(gzip.decompress((DADOS / "novidades.json.gz").read_bytes()))
    if not nov.get("dias"):
        print("Sem novidades.")
        return
    dia = nov["dias"][0]
    marca_dia = f"<!-- integrageo-dia {dia['data']} -->"
    com = json.loads((DADOS / "commodities.json").read_text())["commodities"]
    sub2com = {s: n for n, c in com.items() for s, _ in c["subs"]}
    issues, page = [], 1
    while page <= 5:
        lote = api("GET", "/issues", params={"state": "open", "per_page": 100, "page": page})
        issues += [i for i in lote if "pull_request" not in i and MARCA in (i.get("body") or "")]
        if len(lote) < 100:
            break
        page += 1
    print(len(issues), "alertas abertos; dia", dia["data"], flush=True)
    for iss in issues[:300]:
        c = config(iss.get("body"))
        if not c:
            continue
        procs, emps, ufs, coms = set(c["processos"]), set(c["empresas"]), set(c["ufs"]), set(c["commodities"])
        hits = []
        for i in dia["itens"]:
            if i["t"] not in c["tipos"]:
                continue
            motivo = ("processo acompanhado" if i["p"] in procs else
                      "empresa" if (i.get("ti") in emps or i.get("ta") in emps) else
                      sub2com.get(i.get("s")) if sub2com.get(i.get("s")) in coms else
                      next((u for u in i.get("uf") or [] if u in ufs), None))
            if motivo:
                hits.append((i, motivo))
        if not hits:
            continue
        coms_ = api("GET", f"/issues/{iss['number']}/comments", params={"per_page": 100, "sort": "created", "direction": "desc"})
        if any(marca_dia in (x.get("body") or "") for x in coms_):
            continue
        cont = {}
        for i, _ in hits:
            cont[i["t"]] = cont.get(i["t"], 0) + 1
        linhas = [f"**{len(hits)} mudança(s)** na base SIGMINE de {dia['data'][8:10]}/{dia['data'][5:7]}/{dia['data'][:4]}: "
                  + ", ".join(f"{TIPOS[t].lower()}: {n}" for t, n in cont.items()) + "\n",
                  "| Tipo | Processo | Titular | Substância | Onde | Por quê |", "|---|---|---|---|---|---|"]
        for i, m in hits[:MAX_ITENS]:
            extra = f" ({i.get('fa','')} → {i.get('f','')})" if i["t"] == "fase" else ""
            esc = lambda s: str(s or "—").replace("|", "/").replace("\n", " ")[:80]
            linhas.append(f"| {TIPOS[i['t']]}{esc(extra) if extra else ''} | {link(i['p'])} | {esc(i.get('ti'))} | {esc(i.get('s'))} | {esc(', '.join(i.get('m') or i.get('uf') or []))} | {esc(m)} |")
        if len(hits) > MAX_ITENS:
            linhas.append(f"\n…e mais {len(hits) - MAX_ITENS}. Veja todas na aba Alertas: {SITE}?view=alertas")
        linhas.append("\nDados públicos da ANM. Processo minerário não é necessariamente mina em operação. Para parar de receber, feche esta issue.\n" + marca_dia)
        api("POST", f"/issues/{iss['number']}/comments", json={"body": "\n".join(linhas)})
        print("  issue", iss["number"], len(hits), "mudanças", flush=True)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--issue", type=int)
    a = a.parse_args()
    if a.issue:
        iss = api("GET", f"/issues/{a.issue}")
        if MARCA in (iss.get("body") or "") and iss.get("state") == "open":
            boas_vindas(a.issue, iss)
    else:
        diario()


if __name__ == "__main__":
    main()
