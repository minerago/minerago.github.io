"""
Minera GO - aviso de problemas do robô.

Roda no fim do workflow (mesmo quando algo falhou). Se o robô não conseguiu
atualizar os processos, se alguma etapa extra (restrições, feeds, CFEM) deu erro
ou se a base da ANM está parada há muitos dias, abre uma issue no GitHub
("Robô com problema"). O GitHub manda e-mail da issue para quem acompanha o
repositório. Quando tudo volta ao normal, a issue é fechada sozinha.

Também termina com erro (exit 1) quando há problema, para o GitHub mandar o
e-mail padrão de "workflow falhou".
"""
import datetime as dt
import json
import os
import subprocess
import sys
from pathlib import Path

TITULO = "Robô com problema"
DIAS_BASE_PARADA = 10  # a ANM costuma publicar o SIGMINE em dias úteis
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def gh(*args):
    r = subprocess.run(["gh", *args], capture_output=True, text=True)
    if r.returncode != 0:
        print("gh:", r.stderr.strip())
    return r.stdout.strip()


def problemas():
    lista = []
    if os.environ.get("ROBO_RESULTADO", "success") != "success":
        lista.append("A atualização dos processos (SIGMINE) **falhou**: o site continua com a base anterior.")
        if os.environ.get("RUNNER_TEMP"):
            erro = Path(os.environ["RUNNER_TEMP"], "minerago_erro.txt")
            if erro.is_file():
                lista.append("Motivo da rejeição: " + erro.read_text(encoding="utf-8")[:1000])
    if os.environ.get("SALVAR_RESULTADO", "success") not in ("success", "skipped"):
        lista.append("O robô atualizou os dados mas **não conseguiu salvar** no repositório (git push).")
    try:
        st = json.load(open(os.path.join(RAIZ, "data", "status.json"), encoding="utf-8"))
    except Exception:
        st = None
    if st and os.environ.get("ROBO_RESULTADO", "success") == "success":
        for nome, valor in st.get("etapas", {}).items():
            if valor != "ok":
                lista.append(f"Etapa **{nome}**: {valor}")
        try:
            base = dt.date.fromisoformat(st["base_anm"])
            dias = (dt.date.today() - base).days
            if dias > DIAS_BASE_PARADA:
                lista.append(f"O arquivo do SIGMINE publicado pela ANM é de {base:%d/%m/%Y} ({dias} dias atrás): "
                             "a ANM pode ter parado de publicar ou mudado o endereço.")
        except Exception:
            pass
        # planilhas da SEMAD (licenças ambientais): avisa se o último mês ficou para trás
        try:
            lic = json.load(open(os.path.join(RAIZ, "data", "licencas.json"), encoding="utf-8"))
            ult = max(lic["meta"]["meses"])
            hoje = dt.date.today()
            atraso = (hoje.year * 12 + hoje.month) - (int(ult[:4]) * 12 + int(ult[5:7]))
            if atraso > 2:
                lista.append(f"As licenças ambientais da SEMAD vão só até {ult[5:7]}/{ult[:4]}. Baixe as planilhas novas em "
                             "https://dadosabertos.go.gov.br/dataset/licencas-ambientais-ipe e suba na pasta data/semad/ do repositório.")
        except Exception:
            pass
    return lista


def main():
    lista = problemas()
    execucao = os.environ.get("EXECUCAO_URL", "")
    abertas = gh("issue", "list", "--state", "open", "--search", f'"{TITULO}" in:title',
                 "--json", "number", "--jq", ".[].number").split()
    if lista:
        corpo = ("O robô de atualização do Minera GO encontrou problema hoje "
                 f"({dt.date.today():%d/%m/%Y}):\n\n" + "\n".join(f"- {p}" for p in lista) +
                 (f"\n\nDetalhes da execução: {execucao}" if execucao else "") +
                 "\n\nPara tentar de novo: Actions → Atualizar base SIGMINE → Run workflow."
                 "\nEsta issue fecha sozinha quando o robô voltar a rodar sem erro.")
        if abertas:
            gh("issue", "comment", abertas[0], "--body", corpo)
        else:
            gh("issue", "create", "--title", f"{TITULO} ({dt.date.today():%d/%m/%Y})", "--body", corpo)
        print("\n".join(lista))
        sys.exit(1)
    for n in abertas:
        gh("issue", "close", n, "--comment", "O robô rodou sem erro hoje. Fechando o aviso.")
    print("Robô OK")


if __name__ == "__main__":
    main()
