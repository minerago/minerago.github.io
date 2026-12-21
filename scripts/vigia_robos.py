#!/usr/bin/env python3
"""Vigia dos robôs: avisa por e-mail quando algo dá errado.

Abre (ou atualiza) uma issue no repositório quando:
  - um robô falhou nas duas últimas execuções, ou está sem rodar com sucesso além do prazo;
  - a conferência dos números (brasil/conferencia.json) encontrou divergência.
A issue é atribuída ao responsável, e o GitHub manda o e-mail. Quando o problema
some, o vigia comenta e fecha a issue. Não publica dados pessoais.
"""
import datetime as dt, json, os, sys
from pathlib import Path
import urllib.request

REPO = os.environ.get("GITHUB_REPOSITORY", "minerago/minerago.github.io")
TOKEN = os.environ["GITHUB_TOKEN"]
RESPONSAVEL = os.environ.get("RESPONSAVEL", "").strip()
RAIZ = Path(__file__).resolve().parents[1]
ROTULO = "vigia"

# arquivo do workflow → (nome amigável, dias sem sucesso tolerados)
ROBOS = {
    "atualizar-brasil.yml": ("Processos minerários (SIGMINE/ANM)", 3),
    "prazos-brasil.yml": ("Prazos, eventos e leilões (Cadastro Mineiro)", 3),
    "indicadores-brasil.yml": ("CFEM e Anuário Mineral", 3),
    "conferencia.yml": ("Conferência dos números", 3),
    "atualizar.yml": ("Minera GO (Goiás)", 3),
    "pmtiles-brasil.yml": ("Mapa nacional em blocos", 3),
    "ia-mineracao.yml": ("Mineração detectada por IA", 3),
    "ia-modelo.yml": ("Detector de mineração por IA (treino)", 10),
    "atualizar-ambiental.yml": ("Panorama ambiental e licenças", 10),
    "economia-brasil.yml": ("Comércio exterior e emprego", 10),
    "sancoes.yml": ("Sanções (CEIS, CNEP, lista suja)", 10),
    "copia-sgb.yml": ("Mapas geológicos (SGB)", 10),
    "copia-sgb-pontos.yml": ("Pontos do SGB (ocorrências, furos, datações)", 10),
    "favorabilidade.yml": ("Favorabilidade geológica", 10),
    "agua-brasil.yml": ("Outorgas de água (ANA)", 40),
    "cnpj.yml": ("Dados de CNPJ (Receita Federal)", 40),
    "dependencia-cfem.yml": ("Dependência municipal da CFEM", 40),
    "satelite.yml": ("Índices de satélite (Sentinel-2)", 40),
}


def api(path, metodo="GET", dados=None):
    url = path if path.startswith("http") else f"https://api.github.com/repos/{REPO}/{path}"
    req = urllib.request.Request(url, method=metodo, data=json.dumps(dados).encode() if dados is not None else None,
                                 headers={"Authorization": f"Bearer {TOKEN}", "Accept": "application/vnd.github+json",
                                          "User-Agent": "integrageo-vigia"})
    with urllib.request.urlopen(req, timeout=60) as r:
        corpo = r.read()
        return json.loads(corpo) if corpo else None


def problemas_robos():
    agora = dt.datetime.now(dt.timezone.utc)
    achados = {}
    for arq, (nome, dias) in ROBOS.items():
        try:
            runs = api(f"actions/workflows/{arq}/runs?per_page=15&exclude_pull_requests=true")["workflow_runs"]
        except Exception as e:
            print("sem acesso a", arq, e)
            continue
        fim = [r for r in runs if r["status"] == "completed" and r["conclusion"] in ("success", "failure", "timed_out")]
        if not fim:
            continue
        ult_ok = next((r for r in fim if r["conclusion"] == "success"), None)
        falhas_seguidas = 0
        for r in fim:
            if r["conclusion"] == "success":
                break
            falhas_seguidas += 1
        atraso = (agora - dt.datetime.fromisoformat(ult_ok["updated_at"].replace("Z", "+00:00"))).days if ult_ok else None
        motivo = []
        if falhas_seguidas >= 2:
            motivo.append(f"falhou nas {falhas_seguidas} últimas execuções")
        if atraso is None or atraso > dias:
            motivo.append("sem rodar com sucesso há mais de %d dias" % dias if atraso is not None else "nunca rodou com sucesso")
        if motivo:
            achados[f"robo:{arq}"] = (f"Robô com problema: {nome}",
                                      f"O robô **{nome}** ({arq}) {' e '.join(motivo)}.\n\n"
                                      f"Última execução: {fim[0]['html_url']}\n\n"
                                      "Enquanto isso o site continua mostrando a última versão boa dos dados.")
    return achados


def problemas_conferencia():
    p = RAIZ / "brasil" / "conferencia.json"
    if not p.exists():
        return {}
    c = json.loads(p.read_text(encoding="utf-8"))
    ruins = [x for x in c.get("checagens", []) if x.get("situacao") == "divergente"]
    if not ruins:
        return {}
    linhas = "\n".join(f"- **{x['nome']}**: site {x.get('site')} × referência {x.get('referencia')} "
                       f"({x.get('diferenca_pct')}% de diferença; tolerância {x.get('tolerancia_pct')}%). Fonte: {x.get('fonte')}"
                       for x in ruins)
    return {"conferencia": ("Conferência dos números: divergência encontrada",
                            f"A conferência de {c.get('gerado', '')[:10]} achou números que não batem com a referência:\n\n{linhas}\n\n"
                            "Veja a página https://minerago.github.io/brasil/status.html")}


def main():
    achados = {**problemas_robos(), **problemas_conferencia()}
    abertas = api(f"issues?state=open&labels={ROTULO}&per_page=100") or []
    por_chave = {}
    for i in abertas:
        for linha in (i.get("body") or "").splitlines():
            if linha.startswith("<!-- chave:"):
                por_chave[linha[11:].split("-->")[0].strip()] = i
    hoje = dt.date.today().strftime("%d/%m/%Y")
    for chave, (titulo, texto) in achados.items():
        corpo = f"<!-- chave:{chave} -->\n{texto}"
        if chave in por_chave:
            print("continua aberta:", titulo)  # sem comentário diário, para não encher a caixa de e-mail
        else:
            d = {"title": titulo, "body": corpo, "labels": [ROTULO]}
            if RESPONSAVEL:
                d["assignees"] = [RESPONSAVEL]
            try:
                api("issues", "POST", d)
            except Exception:
                d.pop("assignees", None)
                api("issues", "POST", d)
            print("aberta:", titulo)
    for chave, issue in por_chave.items():
        if chave not in achados:
            api(f"issues/{issue['number']}/comments", "POST", {"body": f"Resolvido em {hoje}: voltou ao normal."})
            api(f"issues/{issue['number']}", "PATCH", {"state": "closed"})
            print("fechada:", issue["title"])
    print(len(achados), "problema(s)")


if __name__ == "__main__":
    sys.exit(main())
