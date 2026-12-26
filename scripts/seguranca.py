"""Barreiras de integridade do SIGMINE. Rejeições sempre antecedem a publicação."""
import datetime as dt
import json
import math
import re
import tempfile
from collections import defaultdict
from pathlib import Path

from shapely.geometry import shape

# Limites conservadores de variação diária. Uma mudança real excepcional
# deve ser conferida na fonte antes de substituir a última base publicada.
QUEDA_MAX = 0.05
AUMENTO_MAX = 0.20
MIN_GO_SEM_REFERENCIA = 5000
# Envelope deliberadamente maior que Goiás, para admitir poligonais na divisa.
LIMITES_GO = (-55.5, -21.5, -43.5, -10.5)


class BaseInsegura(ValueError):
    """O novo arquivo não pode substituir a última base confiável."""


def numero_canonico(valor):
    m = re.fullmatch(r"([0-9]{1,6}|[0-9]{1,3}\.[0-9]{3})/([0-9]{4})", str(valor or "").strip())
    if not m:
        raise BaseInsegura("Número de processo ausente ou fora do formato esperado.")
    n, ano = int(m[1].replace(".", "")), int(m[2])
    if n <= 0 or not 1800 <= ano <= 2100:
        raise BaseInsegura("Número/ano de processo inválido.")
    s = f"{n:06d}"
    return f"{s[:3]}.{s[3:]}/{ano}"


def ler_anterior(pasta):
    caminho = Path(pasta) / "processos.json"
    if not caminho.exists():
        return None
    with caminho.open(encoding="utf-8") as f:
        antigo = json.load(f)
    if antigo.get("meta", {}).get("exemplo"):
        return None
    fs = antigo.get("features")
    if not isinstance(fs, list) or not fs:
        raise BaseInsegura("Base anterior inválida; conferência manual necessária.")
    total = antigo.get("meta", {}).get("total")
    if total is not None and total != len(fs):
        raise BaseInsegura("Total da base anterior não confere com seus registros.")
    ids = [numero_canonico(f["properties"]["p"]) for f in fs]
    if len(set(ids)) != len(ids):
        raise BaseInsegura("Base anterior contém identificadores duplicados.")
    return antigo


def verificar_data(data, antigo):
    try:
        nova = dt.date.fromisoformat(data)
        anterior = (antigo or {}).get("meta", {}).get("atualizado")
        if anterior and nova < dt.date.fromisoformat(anterior):
            raise BaseInsegura(f"Arquivo de {data} anterior à base publicada de {anterior}.")
    except (TypeError, ValueError) as exc:
        if isinstance(exc, BaseInsegura):
            raise
        raise BaseInsegura("Data de origem do arquivo inválida.") from exc
    if nova > dt.date.today() + dt.timedelta(days=1):
        raise BaseInsegura(f"Data de origem no futuro: {data}.")


def verificar_quantidade(nome, novo, anterior):
    if not novo:
        raise BaseInsegura(f"Arquivo sem {nome}.")
    if anterior and (novo < anterior * (1 - QUEDA_MAX) or novo > anterior * (1 + AUMENTO_MAX)):
        raise BaseInsegura(
            f"Variação anormal de {nome}: {anterior} → {novo} "
            f"({(novo/anterior-1)*100:+.1f}%). Confira antes de publicar."
        )


def agrupar_validado(linhas, data, antigo):
    verificar_data(data, antigo)
    meta = (antigo or {}).get("meta", {})
    verificar_quantidade("registros espaciais", len(linhas), meta.get("poligonos"))
    grupos = defaultdict(list)
    for i, (props, geo) in enumerate(linhas, 1):
        # DSPROCESSO e PROCESSO são representações do mesmo identificador;
        # partes repetidas são legítimas e continuam sendo consolidadas.
        ids = [numero_canonico(props[k]) for k in ("DSPROCESSO", "PROCESSO") if props.get(k)]
        if not ids and props.get("NUMERO") and props.get("ANO"):
            ids = [numero_canonico(f"{int(props['NUMERO'])}/{int(props['ANO'])}")]
        if not ids or len(set(ids)) != 1:
            raise BaseInsegura(f"Identificadores ausentes ou conflitantes no registro {i}.")
        pid = ids[0]
        if props.get("ANO") and int(props["ANO"]) != int(pid[-4:]):
            raise BaseInsegura(f"Ano incompatível com o número do processo {pid}.")
        if not geo or geo.get("type") not in ("Polygon", "MultiPolygon") or not geo.get("coordinates"):
            raise BaseInsegura(f"Poligonal ausente ou incompatível no processo {pid}.")
        g = shape(geo)
        if g.is_empty:
            raise BaseInsegura(f"Poligonal vazia no processo {pid}.")
        x1, y1, x2, y2 = g.bounds
        a, b, c, d = LIMITES_GO
        if not all(map(math.isfinite, g.bounds)) or not (a <= x1 <= x2 <= c and b <= y1 <= y2 <= d):
            raise BaseInsegura(f"Poligonal fora do envelope geográfico esperado no processo {pid}.")
        grupos[pid].append((props, g))

    anteriores = {numero_canonico(f["properties"]["p"]) for f in (antigo or {}).get("features", [])}
    verificar_quantidade("processos únicos", len(grupos), len(anteriores))
    if not anteriores and len(grupos) < MIN_GO_SEM_REFERENCIA:
        raise BaseInsegura(f"Base de Goiás sem referência e com apenas {len(grupos)} processos.")
    if anteriores:
        removidos = len(anteriores - grupos.keys())
        if removidos > QUEDA_MAX * len(anteriores):
            raise BaseInsegura(
                f"Desaparecimento anormal de identificadores: {removidos} de {len(anteriores)} processos anteriores."
            )
    return grupos


def validar_consolidada(itens, grupos, antigo):
    ids = [f["properties"]["p"] for f in itens]
    if len(ids) != len(set(ids)) or set(ids) != set(grupos):
        raise BaseInsegura("Consolidação perdeu ou duplicou identificadores.")
    # Áreas indeterminadas são válidas. Só interromper se houver colapso
    # expressivo na qualidade dos atributos, não pelos casos sinalizados.
    def faltantes(fs, chave):
        def ausente(v):
            return v is None or v == "" or (isinstance(v, str) and v.startswith("DADO NÃO CADASTRADO"))
        return sum(ausente(f["properties"].get(chave)) for f in fs)
    anteriores = (antigo or {}).get("features", [])
    if len(anteriores) >= 100:
        for chave in ("area", "fase", "tit", "subs", "uso", "ev"):
            n, n0 = faltantes(itens, chave), faltantes(anteriores, chave)
            if n/len(itens) - n0/len(anteriores) > 0.02 and n - n0 > 100:
                raise BaseInsegura(f"Perda anormal de informações no campo {chave}: {n0} → {n}.")
    for f in itens:
        p = f["properties"]
        if (not p.get("mun") and not (p.get("municipio_estimado") and p.get("municipio_proximo"))) or not p.get("fase") or not f.get("geometry"):
            raise BaseInsegura(f"Registro consolidado incompleto: {p['p']}.")
        for gj in (f["geometry"], (p.get("disponibilidade") or {}).get("geometry")):
            if gj is None:
                continue
            g = shape(gj)
            if not g.is_valid or g.is_empty or g.area <= 0 or g.geom_type not in ("Polygon","MultiPolygon"):
                raise BaseInsegura(f"Geometria serializada inválida: {p['p']}.")
        if p["area"] is not None and (not math.isfinite(p["area"]) or p["area"] <= 0):
            raise BaseInsegura(f"Área consolidada inválida: {p['p']}.")


def salvar_jsons(pasta, arquivos):
    """Serializa todos os resultados antes de substituir qualquer arquivo."""
    pasta = Path(pasta)
    with tempfile.TemporaryDirectory(prefix=".validacao-", dir=pasta) as tmp:
        for nome, dados in arquivos.items():
            p = Path(tmp) / nome
            with p.open("w", encoding="utf-8") as f:
                json.dump(dados, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        for nome in arquivos:
            (Path(tmp) / nome).replace(pasta / nome)

# Cada estágio possui um conjunto conhecido de saídas. Se falhar no meio da
# geração, restaura apenas essas saídas, não os demais dados atualizados.
SAIDAS = {
    "restricoes": ("restricoes.json",),
    "feeds": ("feeds", "historico.json"),
    "cfem": ("cfem.json",),
    "licencas": ("licencas.json",),
    "sgb": ("barragens.json", "grupamentos.json", "ocorrencias.json", "distritos_au.json"),
}


def arquivos_etapa(pasta, nome):
    saida = []
    for item in SAIDAS[nome]:
        p = Path(pasta, item)
        if p.is_dir():
            saida.extend(x for x in p.rglob("*") if x.is_file())
        elif p.is_file():
            saida.append(p)
    return saida


def proteger_etapa(pasta, nome, gerar):
    pasta = Path(pasta)
    antes = {p.relative_to(pasta): p.read_bytes() for p in arquivos_etapa(pasta, nome)}
    try:
        gerar()
        atuais = arquivos_etapa(pasta, nome)
        if not atuais:
            raise BaseInsegura(f"Etapa {nome} não produziu arquivos.")
        for p in atuais:
            if p.suffix == ".json":
                with p.open(encoding="utf-8") as f:
                    json.load(f, parse_constant=lambda x: (_ for _ in ()).throw(ValueError(f"JSON inválido: {x}")))
        for arq in SAIDAS[nome]:
            if not (pasta / arq).exists():
                raise BaseInsegura(f"Saída ausente: {arq}.")
        validar_etapa(pasta, nome, antes)
    except Exception:
        # Restaura arquivos modificados e remove exclusivamente novas saídas
        # do estágio malsucedido. O git push só ocorre após a execução.
        for p in arquivos_etapa(pasta, nome):
            if p.relative_to(pasta) not in antes:
                p.unlink()
        for p, dados in antes.items():
            dest = pasta / p
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(dados)
        raise


def validar_etapa(pasta, nome, antes):
    def obj(arq):
        return json.loads((pasta / arq).read_text(encoding="utf-8"))
    def velho(arq):
        return json.loads(antes.get(Path(arq), b"{}"))
    def queda(nome, novo, antigo, proporcao=.10):
        if antigo > 0 and novo < antigo * (1 - proporcao):
            raise BaseInsegura(f"{nome}: redução suspeita de {antigo} para {novo}.")
    if nome == "restricoes":
        dados = obj("restricoes.json")
        proc = obj("processos.json")
        if dados.get("assinatura") != proc["meta"].get("assinatura"):
            raise BaseInsegura("Cruzamento calculado para outra versão do SIGMINE.")
        if not isinstance(dados.get("r"), dict) or not isinstance(dados.get("n"), dict):
            raise BaseInsegura("Estrutura inválida do cruzamento.")
        if not set(velho("restricoes.json").get("n", {})) <= set(dados["n"]):
            raise BaseInsegura("Camada de restrição anteriormente disponível desapareceu.")
    elif nome == "cfem":
        dados, ant = obj("cfem.json"), velho("cfem.json")
        if not dados.get("est") or not all(isinstance(dados.get(k), dict) for k in ("estm", "mun", "sub", "ms", "proc")):
            raise BaseInsegura("CFEM sem dados ou campos essenciais.")
        if not set(ant.get("est", {})) <= set(dados["est"]):
            raise BaseInsegura("Anos anteriormente disponíveis desapareceram da CFEM.")
        data_ant = ant.get("meta", {}).get("base")
        data_nova = dados.get("meta", {}).get("base")
        if data_ant and data_nova and dt.datetime.strptime(data_nova, "%d/%m/%Y") < dt.datetime.strptime(data_ant, "%d/%m/%Y"):
            raise BaseInsegura("CFEM: arquivo de origem anterior ao publicado.")
        cobertura = ant.get("meta", {}).get("completo_ate", "")
        if cobertura and dados.get("meta", {}).get("completo_ate", "") < cobertura:
            raise BaseInsegura("CFEM: a cobertura de meses completos regrediu.")
        for ano, total in ant.get("est", {}).items():
            # Compara períodos já disponíveis; não exige crescimento da
            # arrecadação real, apenas bloqueia queda anormal para revisão.
            if ano < cobertura[:4]:
                queda(f"CFEM {ano}", dados["est"][ano], total)
        for ano, meses in ant.get("estm", {}).items():
            novos = dados["estm"].get(ano)
            if novos is None:
                continue  # janela móvel dos últimos 3 anos
            for i, total in enumerate(meses):
                if f"{ano}-{i+1:02d}" <= cobertura:
                    queda(f"CFEM {ano}-{i+1:02d}", novos[i], total)
    elif nome == "licencas":
        dados, ant = obj("licencas.json"), velho("licencas.json")
        if not dados.get("itens") or not dados.get("meta", {}).get("meses"):
            raise BaseInsegura("SEMAD sem licenças ou meses válidos.")
        if not set(ant.get("meta", {}).get("meses", [])) <= set(dados["meta"]["meses"]):
            raise BaseInsegura("SEMAD: meses anteriormente disponíveis desapareceram.")
        queda("Licenças ambientais", len(dados["itens"]), len(ant.get("itens", [])))
    elif nome == "sgb":
        for arq, chave in (("barragens.json", "itens"), ("grupamentos.json", "grp"),
                           ("ocorrencias.json", "itens"), ("distritos_au.json", "features")):
            dados, ant = obj(arq), velho(arq)
            if chave not in dados:
                raise BaseInsegura(f"SGB: campo ausente em {arq}.")
            queda(arq, len(dados[chave]), len(ant.get(chave, [])))
            if chave == "grp":
                queda("SGB minas ativas", dados.get("minas_ativas", 0), ant.get("minas_ativas", 0))

